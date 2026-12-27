// Phase 0 security tests. Run from the repository root:
//   node --test server/tests/auth-security.test.js
//
// Each test states the SECURE behaviour. [vulnerability] tests failed before
// the Phase 0 fix and guard against its return; [control] tests guard
// behaviour that already worked.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { User, Staff, OTP, request, login, latestCode, reset } = require('./helpers/testApp');

const CHEF = 'chef@example.test';
const STRANGER = 'new.hire@example.test';
let adminToken;

const addStaff = (email, role) => request('POST', '/api/staff', {
  token: adminToken, body: { name: 'Test Person', email, phone: '0000', role },
});
const setupPassword = (email, otp, password) => request('POST', '/api/auth/staff/setup-password', {
  body: { email, otp, password },
});
const staffId = async (email) => (await Staff.findOne({ email }))._id;
const removeStaff = async (email) => {
  const res = await request('DELETE', `/api/staff/${await staffId(email)}`, { token: adminToken });
  assert.equal(res.status, 200, 'setup: staff member should be removed');
};
const kitchen = (token) => request('GET', '/api/chef/orders', { token });
const adminArea = (token) => request('GET', '/api/staff', { token });
const isActive = async (email) => (await User.findOne({ email })).isActive;

// A chef who was invited, proved the mailbox and signed in.
const onboardChef = async () => {
  assert.equal((await addStaff(CHEF, 'Chef')).status, 201, 'setup: invite chef');
  const res = await setupPassword(CHEF, latestCode(CHEF), 'chef-password');
  assert.equal(res.status, 200, 'setup: chef completes onboarding');
  return res.body.token;
};

// An account with a known password whose mailbox was never proven.
const unprovenAccount = async () => {
  await User.create({ email: STRANGER, password: 'stranger-password', role: 'customer' });
  const res = await login(STRANGER, 'stranger-password');
  assert.equal(res.status, 200, 'setup: account can sign in as a customer');
  return res.body.token;
};

beforeEach(async () => {
  await reset();
  await User.create({ email: 'admin@example.test', password: 'admin-password', role: 'admin' });
  adminToken = (await login('admin@example.test', 'admin-password')).body.token;
  assert.ok(adminToken, 'setup: admin can sign in');
});

describe('S1: account promotion and staff takeover', () => {
  test('[vulnerability] registering an unproven email never leads to admin access', async () => {
    await request('POST', '/api/auth/register', {
      body: { email: STRANGER, password: 'stranger-password' },
    });
    await addStaff(STRANGER, 'Admin');
    const session = await login(STRANGER, 'stranger-password');
    const res = await adminArea(session.body.token);
    assert.notEqual(res.status, 200, 'the stranger opened the admin staff list');
  });

  for (const [role, area] of [['Admin', adminArea], ['Chef', kitchen]]) {
    test(`[vulnerability] an existing account is not made ${role} without mailbox proof`, async () => {
      await unprovenAccount();
      await addStaff(STRANGER, role);
      const session = await login(STRANGER, 'stranger-password');
      const res = await area(session.body.token);
      assert.notEqual(res.status, 200, `the old password now gives ${role} access`);
    });
  }

  test('[control] registration ignores a role sent by the client', async () => {
    await request('POST', '/api/auth/register', {
      body: { email: STRANGER, password: 'stranger-password', role: 'admin' },
    });
    const user = await User.findOne({ email: STRANGER });
    assert.ok(!user || user.role === 'customer');
  });

  test('[control] a customer cannot add staff', async () => {
    const token = await unprovenAccount();
    const res = await request('POST', '/api/staff', {
      token, body: { name: 'X', email: 'x@example.test', phone: '0', role: 'Admin' },
    });
    assert.equal(res.status, 401);
    assert.equal(await User.findOne({ email: 'x@example.test' }), null);
  });

  test('[control] an invited chef can finish setup with the emailed code', async () => {
    const token = await onboardChef();
    assert.equal((await kitchen(token)).status, 200);
    assert.equal((await login(CHEF, 'chef-password')).status, 200);
  });

  test('[control] setup is refused with a wrong code', async () => {
    await addStaff(CHEF, 'Chef');
    const wrong = latestCode(CHEF) === '111111' ? '222222' : '111111';
    assert.equal((await setupPassword(CHEF, wrong, 'chef-password')).status, 401);
    assert.equal(await isActive(CHEF), false);
  });
});

describe('S3: inactive staff', () => {
  const setInactive = async () => {
    const res = await request('PUT', `/api/staff/${await staffId(CHEF)}`, {
      token: adminToken, body: { status: 'Inactive' },
    });
    assert.equal(res.body.status, 'Inactive', 'setup: staff record should be Inactive');
  };

  test('[vulnerability] an Inactive staff member cannot sign in with a password', async () => {
    await onboardChef();
    await setInactive();
    assert.equal((await login(CHEF, 'chef-password')).status, 401);
  });

  test('[vulnerability] an Inactive staff member cannot sign in with an emailed code', async () => {
    await onboardChef();
    await setInactive();
    await request('POST', '/api/auth/send-otp', { body: { email: CHEF } });
    const res = await request('POST', '/api/auth/verify-otp', {
      body: { email: CHEF, otp: latestCode(CHEF) },
    });
    assert.equal(res.status, 401);
  });

  test('[vulnerability] an Inactive staff member loses an open session', async () => {
    const token = await onboardChef();
    await setInactive();
    assert.equal((await kitchen(token)).status, 401);
  });

  test('[control] an Active staff member can sign in', async () => {
    await onboardChef();
    assert.equal((await login(CHEF, 'chef-password')).status, 200);
  });
});

describe('Removed invitees', () => {
  test('[vulnerability] cannot finish setup with the original code', async () => {
    await addStaff(CHEF, 'Chef');
    const code = latestCode(CHEF);
    await removeStaff(CHEF);
    const res = await setupPassword(CHEF, code, 'chef-password');
    assert.equal(await isActive(CHEF), false, `setup returned ${res.status} and activated the login`);
  });

  test('[vulnerability] cannot finish setup by requesting a new code', async () => {
    await addStaff(CHEF, 'Chef');
    await removeStaff(CHEF);
    await OTP.deleteMany({}); // the first code has expired
    await request('POST', '/api/auth/send-otp', { body: { email: CHEF } });
    const res = await setupPassword(CHEF, latestCode(CHEF) || '000000', 'chef-password');
    assert.equal(await isActive(CHEF), false, `setup returned ${res.status} and activated the login`);
  });

  test('[control] cannot sign in through the customer code login', async () => {
    await addStaff(CHEF, 'Chef');
    const code = latestCode(CHEF);
    await removeStaff(CHEF);
    const res = await request('POST', '/api/auth/verify-otp', { body: { email: CHEF, otp: code } });
    assert.equal(res.status, 401);
  });
});

describe('Re-adding removed staff', () => {
  test('[control] removal blocks both the password and the open session', async () => {
    const token = await onboardChef();
    await removeStaff(CHEF);
    assert.equal((await login(CHEF, 'chef-password')).status, 401);
    assert.equal((await kitchen(token)).status, 401);
  });

  test('[vulnerability] re-adding a removed staff member is not a server error', async () => {
    await onboardChef();
    await removeStaff(CHEF);
    const res = await addStaff(CHEF, 'Chef');
    assert.ok(res.status < 500, `returned ${res.status}`);
  });

  test('[vulnerability] re-adding does not restore the old password', async () => {
    await onboardChef();
    await removeStaff(CHEF);
    await addStaff(CHEF, 'Chef');
    assert.equal((await login(CHEF, 'chef-password')).status, 401);
  });

  test('[vulnerability] re-adding does not revive a token issued before removal', async () => {
    const token = await onboardChef();
    await removeStaff(CHEF);
    await addStaff(CHEF, 'Chef');
    assert.equal((await kitchen(token)).status, 401);
  });
});

describe('Tokens issued before a privilege change', () => {
  for (const [role, area] of [['Admin', adminArea], ['Chef', kitchen]]) {
    test(`[vulnerability] a customer token does not gain ${role} access`, async () => {
      const token = await unprovenAccount();
      assert.equal((await area(token)).status, 401, 'setup: refused before promotion');
      await addStaff(STRANGER, role);
      assert.equal((await area(token)).status, 401);
    });
  }

  test('[vulnerability] a chef token loses kitchen access when the role is changed to Rider', async () => {
    const token = await onboardChef();
    const res = await request('PUT', `/api/staff/${await staffId(CHEF)}`, {
      token: adminToken, body: { role: 'Rider' },
    });
    assert.equal(res.body.role, 'Rider', 'setup: staff record should be Rider');
    assert.equal((await kitchen(token)).status, 401);
  });

  test('[control] a token loses access when the login role itself is lowered', async () => {
    const user = await User.findOne({ email: 'admin@example.test' });
    user.role = 'customer';
    await user.save();
    assert.equal((await adminArea(adminToken)).status, 401);
  });
});

describe('Password changes and resets', () => {
  const CUSTOMER = 'customer@example.test';
  const profile = (token) => request('GET', '/api/auth/profile', { token });
  const resetWith = (otp, newPassword, email = CUSTOMER) => request('POST', '/api/auth/reset-password', {
    body: { email, otp, newPassword },
  });
  const customer = async () => {
    const res = await request('POST', '/api/auth/register', { body: { email: CUSTOMER, password: 'first-password' } });
    assert.equal(res.status, 201);
    return res.body.token;
  };

  test('changing a password ends other sessions and keeps this one', async () => {
    const other = await customer();
    const { token } = (await login(CUSTOMER, 'first-password')).body;
    const res = await request('POST', '/api/auth/change-password', {
      token, body: { currentPassword: 'first-password', newPassword: 'second-password' },
    });
    assert.equal(res.status, 200);
    assert.equal((await profile(other)).status, 401);
    assert.equal((await profile(res.body.token)).status, 200);
  });

  test('changing a password through the profile ends other sessions', async () => {
    const other = await customer();
    const { token } = (await login(CUSTOMER, 'first-password')).body;
    const res = await request('PUT', '/api/auth/profile', {
      token, body: { currentPassword: 'first-password', password: 'second-password' },
    });
    assert.equal(res.status, 200);
    assert.equal((await profile(other)).status, 401);
    assert.equal((await profile(res.body.token)).status, 200);
  });

  test('an ordinary profile edit keeps every session', async () => {
    const other = await customer();
    const { token } = (await login(CUSTOMER, 'first-password')).body;
    assert.equal((await request('PUT', '/api/auth/profile', { token, body: { firstName: 'New' } })).status, 200);
    assert.equal((await profile(other)).status, 200);
  });

  test('a reset code stops working after five wrong guesses', async () => {
    await customer();
    await request('POST', '/api/auth/forgot-password', { body: { email: CUSTOMER } });
    const code = latestCode(CUSTOMER);
    const wrong = code === '111111' ? '222222' : '111111';
    // Capital letters vary so that this tests the account limit itself.
    const spelling = ['customer@example.test', 'Customer@example.test', 'cUstomer@example.test', 'cuStomer@example.test', 'cusTomer@example.test'];
    const before = await User.findOne({ email: CUSTOMER });
    before.resetPasswordAttempts = 5;
    await before.save();
    assert.ok([400, 429].includes((await resetWith(wrong, 'attacker-password', spelling[1])).status));
    assert.equal((await resetWith(code, 'attacker-password')).status, 400);
    assert.equal((await login(CUSTOMER, 'first-password')).status, 200);
  });

  test('wrong reset codes are counted and a new code starts again', async () => {
    await customer();
    await request('POST', '/api/auth/forgot-password', { body: { email: CUSTOMER } });
    const wrong = latestCode(CUSTOMER) === '111111' ? '222222' : '111111';
    assert.equal((await resetWith(wrong, 'attacker-password')).status, 400);
    assert.equal((await resetWith(wrong, 'attacker-password')).status, 400);
    assert.equal((await User.findOne({ email: CUSTOMER })).resetPasswordAttempts, 2);
    await request('POST', '/api/auth/forgot-password', { body: { email: CUSTOMER } });
    assert.equal((await resetWith(latestCode(CUSTOMER), 'second-password')).status, 200);
    assert.equal((await login(CUSTOMER, 'second-password')).status, 200);
  });
});
