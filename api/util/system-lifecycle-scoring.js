const questionnaire = require('../data/system-lifecycle-questionnaire.json');

const QUESTIONS = questionnaire.sections.flatMap(section => section.questions);
const QUESTION_BY_KEY = new Map(QUESTIONS.map(question => [question.key, question]));
const GENERAL_KEYS = questionnaire.general.fields.map(field => field.key);
const ANSWER_KEYS = new Set([...GENERAL_KEYS, ...QUESTION_BY_KEY.keys()]);

const requiredKeys = sectionKey => QUESTIONS
  .filter(question => question.required && question.key.startsWith(`${sectionKey}_`))
  .map(question => question.key);

const BUSINESS_KEYS = requiredKeys('business');
const TECHNICAL_KEYS = requiredKeys('technical');
// The workbook folds the scored Architecture Profile questions into the technical score.
const ARCHITECTURE_KEYS = requiredKeys('architecture');
const TECHNICAL_COMBINED_KEYS = [...TECHNICAL_KEYS, ...ARCHITECTURE_KEYS];
const REQUIRED_COUNT = BUSINESS_KEYS.length + TECHNICAL_COMBINED_KEYS.length;

const lifecycleError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// Returns the choice score, null for unscored questions, or throws for an unknown choice.
const getScore = (key, response) => {
  const question = QUESTION_BY_KEY.get(key);
  if (!question || question.inputType !== 'select') {
    return null;
  }
  const choice = question.choices.find(item => item.label === response);
  if (!choice) {
    throw lifecycleError(`Invalid response for question ${key}.`);
  }
  return choice.score ?? null;
};

const averageOf = (keys, answerMap) => {
  let total = 0;
  const missing = [];
  for (const key of keys) {
    const response = answerMap.get(key)?.response;
    if (!response) {
      missing.push(key);
    } else {
      total += getScore(key, response);
    }
  }
  return {
    answered: keys.length - missing.length,
    missing,
    // Excel averages the raw totals; rounding only for storage/display.
    score: missing.length ? null : Number((total / keys.length).toFixed(2))
  };
};

const getQuadrant = (businessScore, technicalScore) => {
  if (businessScore === null || technicalScore === null) {
    return 'Questions Incomplete';
  }
  if (businessScore > 2.5 && technicalScore > 2.5) return 'Invest';
  if (businessScore > 2.5 && technicalScore < 2.5) return 'Migrate';
  if (businessScore < 2.5 && technicalScore > 2.5) return 'Tolerate';
  if (businessScore < 2.5 && technicalScore < 2.5) return 'Eliminate';
  return '??';
};

const scoreQuestionnaire = answers => {
  const answerMap = new Map(answers.map(answer => [answer.key, answer]));
  const business = averageOf(BUSINESS_KEYS, answerMap);
  const technical = averageOf(TECHNICAL_KEYS, answerMap);
  const architecture = averageOf(ARCHITECTURE_KEYS, answerMap);
  const technicalCombined = averageOf(TECHNICAL_COMBINED_KEYS, answerMap);

  return {
    businessScore: business.score,
    technicalScore: technicalCombined.score,
    timeQuadrant: getQuadrant(business.score, technicalCombined.score),
    businessAnswered: business.answered,
    businessRequired: BUSINESS_KEYS.length,
    technicalAnswered: technical.answered,
    technicalRequired: TECHNICAL_KEYS.length,
    architectureAnswered: architecture.answered,
    architectureRequired: ARCHITECTURE_KEYS.length,
    overallPercent: Math.round((business.answered + technicalCombined.answered) / REQUIRED_COUNT * 100),
    missingKeys: [...business.missing, ...technicalCombined.missing]
  };
};

module.exports = {
  ANSWER_KEYS,
  GENERAL_KEYS,
  QUESTION_BY_KEY,
  TEMPLATE_VERSION: questionnaire.templateVersion,
  getScore,
  lifecycleError,
  scoreQuestionnaire
};
