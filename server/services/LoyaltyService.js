// Points: earned, spent, taken back and expired. The only code that changes
// them. Every change is one line in the customer's history, saved together with
// the new balance, and functions taking an `order` run inside its transaction.
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Entry = require('../models/Loyalty');
const Program = require('../models/LoyaltyProgram');
const { tierFor, pointsFor, reversedAt } = require('./loyaltyRules');
const { businessDate, dayStart } = require('./businessDay');
const { getSettings } = require('./settingsService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { round } = require('./money');

const getProgram = async () => (await Program.findById('program').lean()) || new Program().toObject();

/**
 * The customer's points, for one change at a time: a second change to the same
 * customer waits. The first time, the balance they had becomes the first line
 * of their history.
 */
const openAccount = async (userId) => {
  const user = await User.findOneAndUpdate({ _id: userId }, { $inc: { loyaltyChanges: 1 } }, { returnDocument: 'after' })
    .select('loyaltyPoints loyaltyTier loyaltyEarned loyaltySince referredBy').lean();
  if (!user || user.loyaltySince) return user;
  const points = user.loyaltyPoints || 0;
  if (points) await Entry.create([{ user: userId, type: 'opening', points, balance: points, left: Math.max(0, points), key: `opening:${userId}`, description: 'Points from before this history' }]);
  Object.assign(user, { loyaltyPoints: points, loyaltyEarned: Math.max(0, points), loyaltySince: new Date() });
  await User.updateOne({ _id: userId }, { $set: { loyaltyPoints: points, loyaltyEarned: user.loyaltyEarned, loyaltySince: user.loyaltySince } });
  return user;
};

/** Use up gains, the ones that expire first before others. */
const useUp = async (user, points, { first } = {}) => {
  const gains = await Entry.find({ user: user._id, left: { $gt: 0 } }).select('left expiresAt order').lean();
  const rank = (g) => (first && String(g.order) === String(first) ? -1 : g.expiresAt ? g.expiresAt.getTime() : Infinity);
  gains.sort((a, b) => (rank(a) === rank(b) ? (String(a._id) < String(b._id) ? -1 : 1) : rank(a) - rank(b)));
  let open = points;
  const ends = [];
  for (const gain of gains) {
    if (!open) break;
    const taken = Math.min(open, gain.left);
    await Entry.updateOne({ _id: gain._id }, { $inc: { left: -taken } });
    open -= taken;
    ends.push(gain.expiresAt);
  }
  // When the points it used would have expired; never, if one of them would not.
  return ends.length && ends.every(Boolean) ? new Date(Math.max(...ends)) : undefined;
};

/** Write one line and the new balance. `counts`: it changes what was ever earned. */
const move = async (user, program, { points, counts, first, ...fields }) => {
  if (!points) return;
  const before = user.loyaltyPoints;
  user.loyaltyPoints = before + points;
  if (counts) user.loyaltyEarned = Math.max(0, (user.loyaltyEarned || 0) + points);
  let { expiresAt } = fields;
  // After a refund a balance can be below zero; the next points fill that first.
  const left = points > 0 ? Math.max(0, Math.min(points, user.loyaltyPoints)) : undefined;
  if (points < 0) expiresAt = await useUp(user, Math.min(-points, Math.max(0, before)), { first });
  await Entry.create([{ ...fields, user: user._id, points, balance: user.loyaltyPoints, left, expiresAt }]);
  user.loyaltyTier = tierFor(user.loyaltyEarned || 0, program);
  await User.updateOne({ _id: user._id }, { $set: { loyaltyPoints: user.loyaltyPoints, loyaltyEarned: user.loyaltyEarned, loyaltyTier: user.loyaltyTier } });
};

const expiryFrom = (program, now = new Date()) => {
  if (!program.expiryMonths) return undefined;
  const at = new Date(now);
  at.setUTCMonth(at.getUTCMonth() + program.expiryMonths);
  return at;
};

/** A friend's first order was delivered: both get their points. */
const rewardReferral = async (order, friend, program, base) => {
  const { active, forFriend, forReferrer, minOrder } = program.referral;
  if (!active || !friend.referredBy || base < minOrder) return;
  if (await Entry.exists({ key: `referral:${friend._id}` })) return;
  const expiresAt = expiryFrom(program);
  // Without points for the friend, a line of the referrer marks it as done.
  await move(friend, program, { type: 'referral', points: forFriend, expiresAt, order: order._id, key: `referral:${friend._id}`, description: 'Welcome: a friend invited you' });
  const referrer = forReferrer && await openAccount(friend.referredBy);
  if (referrer) await move(referrer, program, { type: 'referral', points: forReferrer, expiresAt, order: order._id, key: forFriend ? `referral-from:${friend._id}` : `referral:${friend._id}`, description: 'A friend you invited ordered for the first time' });
};

/** Points for a delivered order, once. */
const awardPoints = async (order) => {
  if (!order.user || order.loyaltyPointsEarned || order.loyaltyBase) return;
  const base = round(order.totalPrice - (order.refundedAmount || 0));
  if (base <= 0) return;
  const program = await getProgram();
  const settings = await getSettings();
  const user = await openAccount(order.user._id || order.user);
  if (!user) return;
  const { points, campaign } = pointsFor(program, { amount: base, tier: user.loyaltyTier, day: businessDate(order.createdAt || new Date(), settings) });
  order.loyaltyPointsEarned = points;
  order.loyaltyBase = base;
  await move(user, program, { type: 'earned', points, counts: true, order: order._id, key: `earned:${order._id}`, expiresAt: expiryFrom(program), description: `Order ${order.orderNumber}${campaign ? `, ${campaign}` : ''}` });
  await rewardReferral(order, user, program, base);
};

/** Give the points of a reward back, once: the order was cancelled or fully refunded. */
const returnReward = async (order) => {
  if (!order.reward?.points || order.rewardReturned || !order.user) return;
  const user = await openAccount(order.user._id || order.user);
  if (!user) return;
  order.rewardReturned = true;
  const spent = await Entry.findOne({ key: `redeemed:${order._id}` }).lean();
  await move(user, await getProgram(), { type: 'returned', points: order.reward.points, order: order._id, key: `returned:${order._id}`, expiresAt: spent?.expiresAt, description: `${order.reward.name}: order ${order.orderNumber} was ${order.status === 'CANCELLED' ? 'cancelled' : 'refunded'}` });
};

/** After a refund: take back the points for what was refunded. */
const settlePoints = async (order) => {
  if (!order.user) return;
  const kept = round(order.totalPrice - (order.refundedAmount || 0));
  const earned = order.loyaltyPointsEarned || 0;
  if (earned) {
    const gone = reversedAt({ earned, base: order.loyaltyBase || order.totalPrice, kept });
    const more = gone - (order.loyaltyPointsReversed || 0);
    if (more > 0) {
      const user = await openAccount(order.user._id || order.user);
      if (user) {
        order.loyaltyPointsReversed = gone;
        await move(user, await getProgram(), { type: 'reversed', points: -more, counts: true, first: order._id, order: order._id, key: `reversed:${order._id}:${gone}`, description: `Refund of order ${order.orderNumber}` });
      }
    }
  }
  if (kept > 0) return;
  await returnReward(order);
  // The first order of an invited friend was given back in full.
  const program = await getProgram();
  for (const line of await Entry.find({ order: order._id, type: 'referral' }).lean()) {
    if (await Entry.exists({ key: `undone:${line._id}` })) continue;
    const user = await openAccount(line.user);
    if (user) await move(user, program, { type: 'reversed', points: -line.points, first: order._id, order: order._id, key: `undone:${line._id}`, description: 'The first order was refunded' });
  }
};

// --- Rewards ---

/** The reward a customer chose for a basket, if they may use it. */
const readReward = async (user, rewardId, itemsPrice) => {
  if (rewardId === undefined || rewardId === null || rewardId === '') return null;
  const program = await getProgram();
  const reward = typeof rewardId === 'string' && program.rewards.find((r) => String(r._id) === rewardId && r.active);
  if (!reward) throw httpError(400, 'This reward is no longer available');
  const { loyaltyPoints = 0 } = await User.findById(user._id).select('loyaltyPoints').lean();
  if (loyaltyPoints < reward.points) throw httpError(409, `You need ${reward.points} points for this reward. You have ${loyaltyPoints}.`);
  if (itemsPrice < reward.minOrder) throw httpError(400, `This reward is for food from Rs ${reward.minOrder}`);
  if (itemsPrice <= reward.value) throw httpError(400, `The food must cost more than the Rs ${reward.value} of this reward`);
  return { name: reward.name, points: reward.points, value: reward.value };
};

/** Pay for the reward of a new order. Inside its transaction. */
const spendOn = async (order) => {
  if (!order.reward?.points) return;
  const user = await openAccount(order.user);
  // Two orders at once may not spend the same points.
  if (!user || user.loyaltyPoints < order.reward.points) throw httpError(409, 'You no longer have enough points for this reward');
  await move(user, await getProgram(), { type: 'redeemed', points: -order.reward.points, order: order._id, key: `redeemed:${order._id}`, description: `${order.reward.name}, order ${order.orderNumber}` });
};

// --- Expiry ---

const expirePoints = async (now = new Date()) => {
  const program = await getProgram();
  const users = await Entry.distinct('user', { left: { $gt: 0 }, expiresAt: { $lte: now } });
  let expired = 0;
  for (const id of users) {
    expired += await runInTransaction(async () => {
      const user = await openAccount(id);
      if (!user) return 0;
      const old = await Entry.find({ user: id, left: { $gt: 0 }, expiresAt: { $lte: now } }).select('left').lean();
      const points = old.reduce((sum, e) => sum + e.left, 0);
      // The earliest to expire are used up first, so these are the ones.
      if (points) await move(user, program, { type: 'expired', points: -points, description: 'Points that were not used in time' });
      return points;
    });
  }
  return expired;
};

// --- For the customer ---

const codeOf = async (userId) => {
  for (;;) {
    const { referralCode } = await User.findById(userId).select('referralCode').lean();
    if (referralCode) return referralCode;
    // No letters or digits that look alike.
    const code = Array.from(crypto.randomBytes(7), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
    try { await User.updateOne({ _id: userId, referralCode: null }, { $set: { referralCode: code } }); } catch (error) { if (error.code !== 11000) throw error; }
  }
};

const HISTORY = 'type points balance description order transactionDate expiresAt';
const history = (userId, limit = 100) => Entry.find({ user: userId }).sort({ _id: -1 }).limit(limit).select(HISTORY).lean();

const statusFor = async (userId) => {
  const [program, user] = [await getProgram(), await User.findById(userId).select('loyaltyPoints loyaltyTier loyaltyEarned referredBy').lean()];
  const earned = user.loyaltyEarned ?? user.loyaltyPoints ?? 0;
  const next = ['Silver', 'Gold', 'Platinum'].map((name) => ({ name, from: program.tiers[name].from })).filter((t) => t.from > earned).sort((a, b) => a.from - b.from)[0];
  const soon = await Entry.find({ user: userId, left: { $gt: 0 }, expiresAt: { $gt: new Date() } }).sort({ expiresAt: 1 }).limit(1).select('left expiresAt').lean();
  const today = businessDate(new Date(), await getSettings());
  return {
    loyaltyPoints: user.loyaltyPoints || 0, loyaltyTier: user.loyaltyTier, earned, next: next ? { ...next, missing: next.from - earned } : null,
    tiers: Object.fromEntries(Object.entries(program.tiers).map(([name, t]) => [name, { from: t.from, extra: t.extra }])),
    earning: program.earning, rupeesPerPoint: program.rupeesPerPoint, expiresNext: soon[0] ? { points: soon[0].left, at: soon[0].expiresAt } : null,
    rewards: program.rewards.filter((r) => r.active).map(({ _id, name, points, value, minOrder }) => ({ _id, name, points, value, minOrder })).sort((a, b) => a.points - b.points),
    campaigns: program.earning ? program.campaigns.filter((c) => c.active && c.from <= today && today <= c.to).map(({ name, to, times, bonus, minOrder }) => ({ name, to, times, bonus, minOrder })) : [],
    referral: program.referral.active ? { code: await codeOf(userId), ...program.referral, joined: Boolean(user.referredBy) } : null,
    transactions: await history(userId),
  };
};

/** A new customer enters the code of the friend who invited them. */
const joinReferral = (userId, value) => runInTransaction(async () => {
  const program = await getProgram();
  if (!program.referral.active) throw httpError(409, 'Invitations are not available at the moment');
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  const friend = code && await User.findOne({ referralCode: code, role: 'customer' }).select('_id').lean();
  if (!friend) throw httpError(404, 'We do not know this code');
  if (String(friend._id) === String(userId)) throw httpError(400, 'This is your own code');
  const me = await openAccount(userId);
  if (me.referredBy) throw httpError(409, 'You have already used a code');
  if (await mongoose.model('Order').exists({ user: userId, status: 'DELIVERED' })) throw httpError(409, 'A code can only be used before your first order');
  const other = await User.findById(friend._id).select('referredBy').lean();
  if (String(other.referredBy) === String(userId)) throw httpError(409, 'You invited this friend yourself');
  await User.updateOne({ _id: userId }, { $set: { referredBy: friend._id } });
});

// --- For the owner ---

const whole = (value, min, max, name) => {
  if (!Number.isInteger(value) || value < min || value > max) throw httpError(400, `${name}: enter a whole number from ${min} to ${max}`);
  return value;
};
const yes = (value, name) => { if (typeof value !== 'boolean') throw httpError(400, `${name}: choose yes or no`); return value; };
const label = (value, name) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < 2 || text.length > 60) throw httpError(400, `${name}: enter a name of 2 to 60 letters`);
  return text;
};
const list = (value, name) => { if (!Array.isArray(value) || value.length > 50) throw httpError(400, `${name}: at most 50`); return value; };
const keepId = (item) => (mongoose.isValidObjectId(item?._id) ? { _id: item._id } : {});

const readProgram = (body, saved, settings) => {
  const next = { ...saved, ...body };
  const tiers = Object.fromEntries(['Silver', 'Gold', 'Platinum'].map((name) => [name, {
    from: whole(next.tiers?.[name]?.from, 1, 10000000, `${name} from`), extra: whole(next.tiers?.[name]?.extra, 0, 500, `${name} extra points`),
  }]));
  if (!(tiers.Silver.from < tiers.Gold.from && tiers.Gold.from < tiers.Platinum.from)) throw httpError(400, 'Each tier must need more points than the one before');
  return {
    earning: yes(next.earning, 'Customers earn points'),
    rupeesPerPoint: whole(next.rupeesPerPoint, 1, 100000, 'Rupees for one point'),
    expiryMonths: whole(next.expiryMonths, 0, 120, 'Months until points expire'),
    tiers,
    rewards: list(next.rewards, 'Rewards').map((r) => {
      const value = whole(r?.value, 1, 1000000, 'Rupees off');
      return { ...keepId(r), name: label(r?.name, 'Reward'), points: whole(r?.points, 1, 10000000, 'Points for a reward'), value, minOrder: whole(r?.minOrder ?? 0, 0, 10000000, 'Smallest order for a reward'), active: yes(r?.active ?? true, 'Reward in use') };
    }),
    referral: {
      active: yes(next.referral?.active, 'Invitations'), forFriend: whole(next.referral?.forFriend, 0, 1000000, 'Points for the new customer'),
      forReferrer: whole(next.referral?.forReferrer, 0, 1000000, 'Points for the customer who invited'), minOrder: whole(next.referral?.minOrder, 0, 10000000, 'Smallest first order'),
    },
    campaigns: list(next.campaigns, 'Campaigns').map((c) => {
      dayStart(String(c?.from), settings); dayStart(String(c?.to), settings);
      if (c.to < c.from) throw httpError(400, 'A campaign must not end before it starts');
      if (typeof c.times !== 'number' || !(c.times >= 1) || c.times > 10) throw httpError(400, 'Times the usual points: enter 1 to 10');
      return { ...keepId(c), name: label(c.name, 'Campaign'), from: c.from, to: c.to, times: c.times, bonus: whole(c.bonus ?? 0, 0, 1000000, 'Extra points'), minOrder: whole(c.minOrder ?? 0, 0, 10000000, 'Smallest order for a campaign'), active: yes(c.active ?? true, 'Campaign in use') };
    }),
  };
};

const saveProgram = async (body, actor) => {
  const settings = await getSettings();
  await runInTransaction(async () => {
    const saved = await getProgram();
    const next = readProgram(body || {}, saved, settings);
    const plain = (v) => JSON.stringify(v, (k, x) => (k === '_id' ? undefined : x));
    const names = { earning: 'earning points', rupeesPerPoint: 'rupees for a point', expiryMonths: 'expiry', tiers: 'tiers', rewards: 'rewards', referral: 'invitations', campaigns: 'campaigns' };
    const changed = Object.keys(names).filter((key) => plain(next[key]) !== plain(saved[key]));
    await Program.findOneAndUpdate({ _id: 'program' }, { $set: next }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
    if (changed.length) await recordAudit(actor, 'loyalty.program', `Changed the loyalty program: ${changed.map((key) => names[key]).join(', ')}`, { entity: 'settings', entityId: 'loyalty' });
  });
  return getProgram();
};

/** The owner corrects a balance by hand, with a reason. */
const adjustPoints = (userId, { points, reason, requestId }, actor) => runInTransaction(async () => {
  if (!Number.isInteger(points) || !points || Math.abs(points) > 1000000) throw httpError(400, 'Enter how many points, for example 50 or -50');
  const why = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
  if (why.length < 3) throw httpError(400, 'Please give a reason');
  const user = mongoose.isValidObjectId(userId) && await openAccount(userId);
  if (!user) throw httpError(404, 'Customer not found');
  if (String(user._id) === String(actor._id)) throw httpError(403, 'Someone else must change your own points');
  const key = typeof requestId === 'string' && requestId ? `adjusted:${actor._id}:${requestId.slice(0, 100)}` : undefined;
  if (key && await Entry.exists({ key })) return user.loyaltyPoints;
  if (points < 0 && user.loyaltyPoints + points < 0) throw httpError(409, `This customer has only ${user.loyaltyPoints} points`);
  const program = await getProgram();
  await move(user, program, { type: 'adjusted', points, key, by: actor._id, expiresAt: points > 0 ? expiryFrom(program) : undefined, description: why });
  await recordAudit(actor, 'loyalty.adjusted', `Changed a customer's points by ${points}: ${why}`, { entity: 'user', entityId: user._id });
  return user.loyaltyPoints;
});

/** Customers whose balance is not the sum of their history. None should ever be. */
const findDifferences = async () => {
  const sums = await Entry.aggregate([{ $group: { _id: '$user', points: { $sum: '$points' }, left: { $sum: { $ifNull: ['$left', 0] } } } }]);
  const byUser = new Map(sums.map((s) => [String(s._id), s]));
  const wrong = [];
  for await (const u of User.find({ $or: [{ loyaltySince: { $ne: null } }, { _id: { $in: sums.map((s) => s._id) } }] }).select('loyaltyPoints').lean().cursor()) {
    const { points = 0, left = 0 } = byUser.get(String(u._id)) || {};
    if (points !== (u.loyaltyPoints || 0) || left !== Math.max(0, points)) wrong.push({ user: u._id, balance: u.loyaltyPoints || 0, history: points, left });
  }
  return wrong;
};

const overview = async () => {
  const [totals] = await User.aggregate([{ $match: { loyaltyPoints: { $gt: 0 } } }, { $group: { _id: null, customers: { $sum: 1 }, points: { $sum: '$loyaltyPoints' } } }]);
  const month = await Entry.aggregate([{ $match: { createdAt: { $gt: new Date(Date.now() - 30 * 24 * 3600000) } } }, { $group: { _id: '$type', points: { $sum: '$points' }, count: { $sum: 1 } } }]);
  return { customers: totals?.customers || 0, points: totals?.points || 0, month: Object.fromEntries(month.map((m) => [m._id, { points: m.points, count: m.count }])) };
};

module.exports = {
  getProgram, saveProgram, awardPoints, returnReward, settlePoints, readReward, spendOn, expirePoints, statusFor, joinReferral, adjustPoints, history, findDifferences, overview, openAccount,
};
