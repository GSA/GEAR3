const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

process.env.SECRET = 'test-secret';
process.env.LIFECYCLE_ADMIN_EMAILS = ' extra.admin@gsa.gov , ';

// Stub the database pool so access checks can run without a connection.
const dbPath = path.join(__dirname, '../db.js');
let systemRow = null;
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    promisePool: {
      execute: async (sql, params) => {
        if (sql.includes('`ex:GEAR_ID` = ?')) {
          return [systemRow ? [systemRow] : []];
        }
        const match = systemRow && Object.values(systemRow).some(value =>
          String(value || '').toLowerCase() === params[0]);
        return [match ? [{ 1: 1 }] : []];
      }
    }
  }
};

const auth = require('../util/lifecycle-auth');

const rowFor = (overrides) => {
  const row = {};
  auth.POC_EMAIL_COLUMNS.forEach(([column], index) => {
    row[`poc_${index}`] = overrides[column] ?? null;
  });
  return row;
};

test('a listed POC can edit and gets their role, matching email case-insensitively', async () => {
  systemRow = rowFor({ 'ex:ISSO_2_Email': 'Jane.Doe@GSA.gov', 'ex:BPOC_1__Email': 'jane.doe@gsa.gov' });
  const access = await auth.getSystemAccess(1, 'jane.doe@gsa.gov');

  assert.equal(access.canEdit, true);
  assert.deepEqual(access.roles.sort(), ['Business POC', 'ISSO']);
});

test('a signed-in user who is not a POC cannot edit', async () => {
  systemRow = rowFor({ 'ex:System_Owner_eMail': 'owner@gsa.gov' });
  const access = await auth.getSystemAccess(1, 'someone.else@gsa.gov');

  assert.equal(access.signedIn, true);
  assert.equal(access.canEdit, false);
});

test('the EA mailbox can edit any system without being a POC', async () => {
  systemRow = rowFor({});
  const access = await auth.getSystemAccess(1, 'EA@gsa.gov');

  assert.equal(access.isAdmin, true);
  assert.equal(access.canEdit, true);
});

test('built-in admins and LIFECYCLE_ADMIN_EMAILS additions are both admins', () => {
  assert.equal(auth.isLifecycleAdmin('Jonah.Hatfield@gsa.gov'), true);
  assert.equal(auth.isLifecycleAdmin('extra.admin@gsa.gov'), true);
  assert.equal(auth.isLifecycleAdmin('someone.else@gsa.gov'), false);
  assert.equal(auth.isLifecycleAdmin(''), false);
});

test('signed-out visitors can view but not edit, and unknown systems return null', async () => {
  systemRow = rowFor({ 'ex:System_Owner_eMail': 'owner@gsa.gov' });
  const anonymous = await auth.getSystemAccess(1, null);
  assert.equal(anonymous.signedIn, false);
  assert.equal(anonymous.canEdit, false);

  systemRow = null;
  assert.equal(await auth.getSystemAccess(999, 'owner@gsa.gov'), null);
});

test('only a valid lifecycle cookie identifies the user', () => {
  const cookies = {};
  const res = { cookie: (name, value) => { cookies[name] = value; } };
  auth.setLifecycleCookie(res, 'Owner@GSA.gov', { httpOnly: true, maxAge: 60 * 60 * 1000 });
  const token = cookies[auth.LIFECYCLE_COOKIE];

  assert.equal(auth.getLifecycleUser({ headers: { cookie: `${auth.LIFECYCLE_COOKIE}=${token}` } }), 'owner@gsa.gov');
  assert.equal(auth.getLifecycleUser({ headers: { cookie: `${auth.LIFECYCLE_COOKIE}=${token}x` } }), null);
  assert.equal(auth.getLifecycleUser({ headers: {} }), null);
});
