const fs = require('fs');
const path = require('path');
const { promisePool } = require('../db.js');
const lifecycleAuth = require('../util/lifecycle-auth');
const {
  ANSWER_KEYS,
  GENERAL_KEYS,
  QUESTION_BY_KEY,
  TEMPLATE_VERSION,
  getScore,
  lifecycleError,
  scoreQuestionnaire
} = require('../util/system-lifecycle-scoring');

const MAX_TEXT_LENGTH = 20000;
const YEAR_PATTERN = /^\d{4}$/;
const GENERAL_SOURCE_FIELDS = Object.freeze({
  general_application_name: 'Name',
  general_application_description: 'Description',
  general_owning_organization: 'BusOrg',
  general_business_poc: 'BusPOC',
  general_technical_poc: 'TechPOC',
  general_system_owner: 'SO',
  general_system_id: 'ID'
});
const systemQuery = fs.readFileSync(path.join(__dirname, '../queries/GET/get_systems.sql')).toString()
  + ' WHERE systems.`ex:GEAR_ID` = ? GROUP BY systems.`ex:GEAR_ID`';

const parseRouteNumber = (value, label, min, max) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw lifecycleError(`Invalid ${label}.`);
  }
  return number;
};

const parseRoute = params => ({
  systemId: parseRouteNumber(params.systemId, 'system ID', 1, Number.MAX_SAFE_INTEGER),
  fiscalYear: parseRouteNumber(params.fiscalYear, 'fiscal year', 2000, 2200)
});

const normalizeText = (value, fieldName) => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw lifecycleError(`Invalid ${fieldName}.`);
  }
  const normalized = value.trim();
  if (normalized.length > MAX_TEXT_LENGTH) {
    throw lifecycleError(`${fieldName} is too long.`);
  }
  return normalized || null;
};

const normalizeAnswers = answers => {
  if (!Array.isArray(answers) || answers.length > ANSWER_KEYS.size) {
    throw lifecycleError('Questionnaire answers must be a valid list.');
  }

  const seen = new Set();
  return answers.map(answer => {
    if (!answer || typeof answer.key !== 'string' || !ANSWER_KEYS.has(answer.key)) {
      throw lifecycleError('Questionnaire contains an unknown question.');
    }
    if (seen.has(answer.key)) {
      throw lifecycleError('Questionnaire contains a duplicate question.');
    }
    seen.add(answer.key);

    const response = normalizeText(answer.response, 'Response');
    const question = QUESTION_BY_KEY.get(answer.key);
    if (response && question?.inputType === 'select') {
      getScore(answer.key, response);
    }
    if (response && question?.inputType === 'year' && !YEAR_PATTERN.test(response)) {
      throw lifecycleError(`Question ${question.number} in ${question.key.split('_')[0]} needs a 4-digit year.`);
    }

    return {
      key: answer.key,
      response,
      additionalComments: normalizeText(answer.additionalComments, 'Additional comments')
    };
  });
};

const toNumberOrNull = value => (value === null || value === undefined ? null : Number(value));

const loadQuestionnaire = async (db, systemId, fiscalYear, forUpdate = false) => {
  const [submissions] = await db.execute(
    `SELECT lifecycle.Id, lifecycle.Fiscal_Year, lifecycle.Template_Version, lifecycle.Status,
            lifecycle.Business_Score, lifecycle.Technical_Score, lifecycle.TIME_Quadrant,
            lifecycle.Revision, lifecycle.Created_By, lifecycle.Created_DTG,
            lifecycle.Updated_By, lifecycle.Updated_DTG, lifecycle.Submitted_By, lifecycle.Submitted_DTG
     FROM gear_schema.obj_system_lifecycle AS lifecycle
     INNER JOIN gear_schema.zk_system_lifecycle_system AS mapping
       ON mapping.obj_system_lifecycle_Id = lifecycle.Id
     WHERE mapping.obj_systems_subsystems_Id = ? AND mapping.Fiscal_Year = ?
     LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`,
    [systemId, fiscalYear]
  );
  if (!submissions.length) {
    return null;
  }

  const submission = submissions[0];
  const [answers] = await db.execute(
    `SELECT Question_Key AS \`key\`, Response AS response, Additional_Comments AS additionalComments,
            Source_Value AS sourceValue
     FROM gear_schema.obj_system_lifecycle_answer
     WHERE obj_system_lifecycle_Id = ?`,
    [submission.Id]
  );

  return {
    id: submission.Id,
    fiscalYear: submission.Fiscal_Year,
    templateVersion: submission.Template_Version,
    status: submission.Status,
    businessScore: toNumberOrNull(submission.Business_Score),
    technicalScore: toNumberOrNull(submission.Technical_Score),
    timeQuadrant: submission.TIME_Quadrant,
    revision: submission.Revision,
    createdBy: submission.Created_By,
    createdDate: submission.Created_DTG,
    updatedBy: submission.Updated_By,
    updatedDate: submission.Updated_DTG,
    submittedBy: submission.Submitted_By,
    submittedDate: submission.Submitted_DTG,
    answers
  };
};

const sendError = (res, error, fallbackMessage) => {
  if (!error.statusCode) {
    console.error(fallbackMessage, error);
  }
  return res.status(error.statusCode || 500).json({
    message: error.statusCode ? error.message : fallbackMessage
  });
};

exports.getForSystemYear = async (req, res) => {
  try {
    const { systemId, fiscalYear } = parseRoute(req.params);
    const access = await lifecycleAuth.getSystemAccess(systemId, lifecycleAuth.getLifecycleUser(req));
    if (!access) {
      throw lifecycleError('Business system not found.', 404);
    }
    const questionnaire = await loadQuestionnaire(promisePool, systemId, fiscalYear);
    return res.status(200).json({ access, questionnaire });
  } catch (error) {
    return sendError(res, error, 'Failed to load questionnaire.');
  }
};

exports.saveForSystemYear = async (req, res) => {
  let connection;
  try {
    const { systemId, fiscalYear } = parseRoute(req.params);
    const body = req.body || {};
    if (typeof body.submit !== 'boolean') {
      throw lifecycleError('Questionnaire submission status is required.');
    }
    if (body.revision !== null && !Number.isSafeInteger(body.revision)) {
      throw lifecycleError('Questionnaire revision is required.');
    }

    const access = await lifecycleAuth.getSystemAccess(systemId, lifecycleAuth.getLifecycleUser(req));
    if (!access) {
      throw lifecycleError('Business system not found.', 404);
    }
    if (!access.signedIn) {
      throw lifecycleError('Sign in to save this questionnaire.', 401);
    }
    if (!access.canEdit) {
      throw lifecycleError('Only this system\'s points of contact can answer its lifecycle questionnaire.', 403);
    }

    const answers = normalizeAnswers(body.answers);
    const score = scoreQuestionnaire(answers);

    const [systemRows] = await promisePool.query(systemQuery, [systemId]);
    const system = systemRows[0] || {};

    connection = await promisePool.getConnection();
    await connection.beginTransaction();

    const existing = await loadQuestionnaire(connection, systemId, fiscalYear, true);
    const currentRevision = existing ? existing.revision : null;
    if (currentRevision !== body.revision) {
      throw lifecycleError(
        `This questionnaire was changed by ${existing?.updatedBy || 'another user'} since you opened it. Reload to see their changes before saving.`,
        409
      );
    }

    // Once submitted, a questionnaire stays submitted and must remain complete.
    const staysSubmitted = body.submit || existing?.status === 'Submitted';
    if (staysSubmitted && score.missingKeys.length) {
      throw lifecycleError('Answer all required scoring questions before submitting.');
    }
    const status = staysSubmitted ? 'Submitted' : 'Draft';
    const email = access.email;
    let submissionId;

    if (existing) {
      submissionId = existing.id;
      await connection.execute(
        `UPDATE gear_schema.obj_system_lifecycle
         SET Template_Version = ?, Status = ?, Business_Score = ?, Technical_Score = ?, TIME_Quadrant = ?,
             Revision = Revision + 1, Updated_By = ?,
             Submitted_By = IF(?, ?, Submitted_By), Submitted_DTG = IF(?, CURRENT_TIMESTAMP, Submitted_DTG)
         WHERE Id = ?`,
        [TEMPLATE_VERSION, status, score.businessScore, score.technicalScore, score.timeQuadrant,
          email, body.submit, email, body.submit, submissionId]
      );
    } else {
      const [inserted] = await connection.execute(
        `INSERT INTO gear_schema.obj_system_lifecycle
           (Fiscal_Year, Template_Version, Status, Business_Score, Technical_Score, TIME_Quadrant,
            Created_By, Updated_By, Submitted_By, Submitted_DTG)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, IF(?, CURRENT_TIMESTAMP, NULL))`,
        [fiscalYear, TEMPLATE_VERSION, status, score.businessScore, score.technicalScore, score.timeQuadrant,
          email, email, body.submit ? email : null, body.submit]
      );
      submissionId = inserted.insertId;
      await connection.execute(
        `INSERT INTO gear_schema.zk_system_lifecycle_system
           (obj_system_lifecycle_Id, obj_systems_subsystems_Id, Fiscal_Year)
         VALUES (?, ?, ?)`,
        [submissionId, systemId, fiscalYear]
      );
    }

    await connection.execute(
      'DELETE FROM gear_schema.obj_system_lifecycle_answer WHERE obj_system_lifecycle_Id = ?',
      [submissionId]
    );

    const storedAnswers = answers.filter(answer => answer.response || answer.additionalComments);
    if (storedAnswers.length) {
      const values = storedAnswers.flatMap(answer => {
        const question = QUESTION_BY_KEY.get(answer.key);
        const isGeneral = GENERAL_KEYS.includes(answer.key);
        const sourceValue = isGeneral ? system[GENERAL_SOURCE_FIELDS[answer.key]] : null;
        return [
          submissionId,
          answer.key,
          isGeneral ? 'general' : answer.key.split('_')[0],
          question ? question.number : null,
          answer.response,
          answer.response && question ? getScore(answer.key, answer.response) : null,
          answer.additionalComments,
          sourceValue === undefined || sourceValue === null ? null : String(sourceValue)
        ];
      });
      await connection.execute(
        `INSERT INTO gear_schema.obj_system_lifecycle_answer
           (obj_system_lifecycle_Id, Question_Key, Section, Question_Number,
            Response, Score, Additional_Comments, Source_Value)
         VALUES ${storedAnswers.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
        values
      );
    }

    const saved = await loadQuestionnaire(connection, systemId, fiscalYear);
    await connection.commit();
    return res.status(existing ? 200 : 201).json({ access, questionnaire: saved });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back lifecycle questionnaire save:', rollbackError);
      }
    }
    if (error.code === 'ER_DUP_ENTRY') {
      return sendError(res, lifecycleError('Another user started this questionnaire at the same time. Reload and try again.', 409));
    }
    return sendError(res, error, 'Failed to save questionnaire.');
  } finally {
    if (connection) {
      connection.release();
    }
  }
};
