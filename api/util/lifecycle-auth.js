const jsonwebtoken = require('jsonwebtoken');
const { promisePool } = require('../db.js');

const LIFECYCLE_COOKIE = 'GSAGEARLifecycle';
const TOKEN_SCOPE = 'system_lifecycle';

// POC email columns in obj_fisma_archer that are allowed to answer a system's questionnaire.
const POC_EMAIL_COLUMNS = Object.freeze([
  ['ex:System_Owner_eMail', 'System Owner'],
  ['ex:ISSO_1_Email', 'ISSO'],
  ['ex:ISSO_2_Email', 'ISSO'],
  ['ex:ISSO_3_Email', 'ISSO'],
  ['ex:ISSO_4_Email', 'ISSO'],
  ['ex:ISSM_Email', 'ISSM'],
  ['ex:TPOC_1__Email', 'Technical POC'],
  ['ex:TPOC_2__Email', 'Technical POC'],
  ['ex:BPOC_1__Email', 'Business POC'],
  ['ex:BPOC_2__Email', 'Business POC'],
  ['ex:Authorizing_Official_Email', 'Authorizing Official'],
  ['ex:Data_Steward_Email', 'Data Steward']
]);

const normalizeEmail = value => String(value || '').trim().toLowerCase();

// Lifecycle admins can edit any system's questionnaire. Add an email to this list to grant access;
// LIFECYCLE_ADMIN_EMAILS (comma-separated) adds more per environment without a code change.
const LIFECYCLE_ADMIN_EMAILS = Object.freeze([
  'ea@gsa.gov',
  'jonah.hatfield@gsa.gov',
  'allen.samuel@gsa.gov',
  'krystle.escarfullet@gsa.gov',
  'jason.womack@gsa.gov'
]);

const getLifecycleAdmins = () => new Set(
  [...LIFECYCLE_ADMIN_EMAILS, ...String(process.env.LIFECYCLE_ADMIN_EMAILS || '').split(',')]
    .map(normalizeEmail)
    .filter(Boolean)
);

const isLifecycleAdmin = email => getLifecycleAdmins().has(normalizeEmail(email));

const getSamlEmail = profile => normalizeEmail(
  profile?.email
  || profile?.mail
  || profile?.['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress']
  || profile?.nameID
);

const pocColumnsSql = POC_EMAIL_COLUMNS
  .map(([column]) => `LOWER(TRIM(\`${column}\`)) = ?`)
  .join(' OR ');

const isPocOfAnySystem = async email => {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return false;
  }
  const [rows] = await promisePool.execute(
    `SELECT 1 FROM gear_schema.obj_fisma_archer WHERE ${pocColumnsSql} LIMIT 1`,
    POC_EMAIL_COLUMNS.map(() => normalized)
  );
  return rows.length > 0;
};

const canUseLifecycle = async email => isLifecycleAdmin(email) || isPocOfAnySystem(email);

// Returns null when the system does not exist, otherwise the caller's roles on it.
const getSystemAccess = async (systemId, email) => {
  const selected = POC_EMAIL_COLUMNS.map(([column], index) => `\`${column}\` AS poc_${index}`).join(', ');
  const [rows] = await promisePool.execute(
    `SELECT ${selected} FROM gear_schema.obj_fisma_archer WHERE \`ex:GEAR_ID\` = ? LIMIT 1`,
    [systemId]
  );
  if (!rows.length) {
    return null;
  }

  const normalized = normalizeEmail(email);
  const roles = normalized
    ? [...new Set(POC_EMAIL_COLUMNS
      .filter((_, index) => normalizeEmail(rows[0][`poc_${index}`]) === normalized)
      .map(([, role]) => role))]
    : [];
  const isAdmin = !!normalized && isLifecycleAdmin(normalized);

  return {
    signedIn: !!normalized,
    email: normalized || null,
    roles,
    isAdmin,
    canEdit: roles.length > 0 || isAdmin
  };
};

const parseCookies = header => String(header || '')
  .split(';')
  .reduce((cookies, pair) => {
    const index = pair.indexOf('=');
    if (index > 0) {
      const name = pair.slice(0, index).trim();
      try {
        cookies[name] = decodeURIComponent(pair.slice(index + 1).trim());
      } catch {
        cookies[name] = pair.slice(index + 1).trim();
      }
    }
    return cookies;
  }, {});

const getLifecycleUser = req => {
  const token = parseCookies(req.headers.cookie)[LIFECYCLE_COOKIE];
  if (!token || !process.env.SECRET) {
    return null;
  }
  try {
    const payload = jsonwebtoken.verify(token, process.env.SECRET);
    return payload.scope === TOKEN_SCOPE ? normalizeEmail(payload.sub) : null;
  } catch {
    return null;
  }
};

const setLifecycleCookie = (res, email, cookieOptions) => {
  const expiresInSeconds = Math.max(60, Math.floor(cookieOptions.maxAge / 1000));
  const token = jsonwebtoken.sign(
    { sub: normalizeEmail(email), scope: TOKEN_SCOPE },
    process.env.SECRET,
    { expiresIn: expiresInSeconds }
  );
  res.cookie(LIFECYCLE_COOKIE, token, { ...cookieOptions, sameSite: 'lax' });
};

module.exports = {
  LIFECYCLE_COOKIE,
  POC_EMAIL_COLUMNS,
  canUseLifecycle,
  getLifecycleUser,
  getSamlEmail,
  getSystemAccess,
  isLifecycleAdmin,
  setLifecycleCookie
};
