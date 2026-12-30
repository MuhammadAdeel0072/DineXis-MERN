// How many points, and which tier. No database here.
const TIERS = ['Platinum', 'Gold', 'Silver'];

const tierFor = (earned, program) => TIERS.find((name) => earned >= program.tiers[name].from) || 'Bronze';

/** The campaign that gives the most for this order on this business day, if any. */
const campaignFor = (program, amount, day, usual) => program.campaigns
  .filter((c) => c.active && c.from <= day && day <= c.to && amount >= c.minOrder)
  .map((c) => ({ campaign: c, points: Math.floor(usual * c.times) + c.bonus }))
  .sort((a, b) => b.points - a.points)[0] || null;

/** Points for an order: { points, campaign }. */
const pointsFor = (program, { amount, tier, day }) => {
  if (!program.earning || !(amount > 0)) return { points: 0 };
  const usual = Math.floor((amount / program.rupeesPerPoint) * (1 + (program.tiers[tier]?.extra || 0) / 100));
  const best = campaignFor(program, amount, day, usual);
  return best && best.points > usual ? { points: best.points, campaign: best.campaign.name } : { points: usual };
};

/** How many points of an order must be gone when only `kept` rupees of `base` are left. */
const reversedAt = ({ earned, base, kept }) => {
  if (kept <= 0) return earned;
  return Math.min(earned, Math.floor(earned * ((base - Math.min(kept, base)) / base)));
};

module.exports = { TIERS, tierFor, pointsFor, reversedAt };
