const asyncHandler = require('express-async-handler');
const QRCode = require('qrcode');
const User = require('../models/User');
const { httpError } = require('../services/httpError');
const { recordAudit } = require('../services/auditService');
const { runInTransaction } = require('../services/transaction');
const { revokeTokens } = require('../services/accountAccess');
const { signToken } = require('../services/session');
const { hasKey } = require('../services/integrations/secretBox');
const twoStep = require('../services/twoStep');

const readUser = (req) => User.findById(req.user._id).select('+twoStep');
const checkOwnPassword = async (user, password) => {
  if (typeof password !== 'string' || !user.password || !(await user.matchPassword(password))) throw httpError(403, 'Your password is not right');
};

/**
 * Uses up a code from the app, or a recovery code. The filter makes each work
 * once, also when it is sent twice at the same moment.
 */
const useCode = async (user, code) => {
  const { secret, recovery = [] } = user.twoStep || {};
  const step = secret && twoStep.findStep(twoStep.readSecret(user, secret), code);
  if (step) {
    const used = await User.updateOne({ _id: user._id, twoStepOn: true, $or: [{ 'twoStep.lastStep': { $lt: step } }, { 'twoStep.lastStep': null }] }, { $set: { 'twoStep.lastStep': step } });
    return used.modifiedCount === 1;
  }
  const hash = twoStep.hashRecovery(user, code);
  if (!recovery.includes(hash)) return false;
  return (await User.updateOne({ _id: user._id, 'twoStep.recovery': hash }, { $pull: { 'twoStep.recovery': hash } })).modifiedCount === 1;
};

// @route GET /api/auth/two-step
const getTwoStep = asyncHandler(async (req, res) => {
  const user = await readUser(req);
  res.json({
    on: Boolean(user.twoStepOn), since: user.twoStep?.since, recoveryLeft: user.twoStep?.recovery?.length || 0,
    required: twoStep.isRequired() && user.role === 'admin', available: hasKey() && twoStep.ROLES.includes(user.role),
  });
});

// @route POST /api/auth/two-step/start { password }
const startTwoStep = asyncHandler(async (req, res) => {
  const user = await readUser(req);
  if (!twoStep.ROLES.includes(user.role)) throw httpError(403, 'Two-step sign-in is for people who use the admin app');
  if (user.twoStepOn) throw httpError(409, 'Two-step sign-in is already on');
  await checkOwnPassword(user, req.body.password);
  const secret = twoStep.newSecret();
  await User.updateOne({ _id: user._id }, { $set: { 'twoStep.pending': twoStep.lockSecret(user, secret) } });
  const link = `otpauth://totp/DineXis:${encodeURIComponent(user.email)}?secret=${secret}&issuer=DineXis`;
  res.json({ secret, qr: await QRCode.toDataURL(link, { margin: 1, width: 220 }) });
});

// @route POST /api/auth/two-step/confirm { code }
const confirmTwoStep = asyncHandler(async (req, res) => {
  const user = await readUser(req);
  if (user.twoStepOn || !user.twoStep?.pending) throw httpError(409, 'Start again to get a new picture to scan');
  const step = twoStep.findStep(twoStep.readSecret(user, user.twoStep.pending), req.body.code);
  if (!step) throw httpError(400, 'This code is not right. Check that the clock of your phone is right, and enter the newest code.');
  const recoveryCodes = twoStep.newRecoveryCodes();
  await runInTransaction(async () => {
    const fresh = await readUser(req);
    if (fresh.twoStepOn || fresh.twoStep?.pending !== user.twoStep.pending) throw httpError(409, 'Start again to get a new picture to scan');
    fresh.twoStepOn = true;
    fresh.twoStep = { secret: fresh.twoStep.pending, since: new Date(), lastStep: step, recovery: recoveryCodes.map((code) => twoStep.hashRecovery(user, code)) };
    revokeTokens(fresh); // other sessions began without a second step
    await fresh.save();
    await recordAudit(req.user, 'account.two-step-on', 'Turned on two-step sign-in', { entity: 'User', entityId: user._id });
    user.tokenVersion = fresh.tokenVersion;
  });
  res.json({ recoveryCodes, token: signToken(user) });
});

// @route POST /api/auth/two-step/stop { password, code }
const stopTwoStep = asyncHandler(async (req, res) => {
  const user = await readUser(req);
  if (!user.twoStepOn) throw httpError(409, 'Two-step sign-in is already off');
  await checkOwnPassword(user, req.body.password);
  if (!(await useCode(user, req.body.code))) throw httpError(400, 'This code is not right or was already used');
  await runInTransaction(async () => {
    await User.updateOne({ _id: user._id }, { $set: { twoStepOn: false }, $unset: { twoStep: 1 } });
    await recordAudit(req.user, 'account.two-step-off', 'Turned off two-step sign-in', { entity: 'User', entityId: user._id });
  });
  res.json({ on: false });
});

module.exports = { getTwoStep, startTwoStep, confirmTwoStep, stopTwoStep, useCode };
