const mongoose = require('mongoose');

// The rules for points, one record. The defaults repeat how points worked
// before there was anything to set: 1 for every Rs 10, and nothing to spend
// them on. Changed only through services/LoyaltyService.js.
const loyaltyProgramSchema = new mongoose.Schema({
    _id: { type: String, default: 'program' },
    earning: { type: Boolean, default: true },
    rupeesPerPoint: { type: Number, default: 10 },
    expiryMonths: { type: Number, default: 0 }, // 0: points never expire
    // From how many points ever earned, and how many percent extra points it gives.
    tiers: {
        Silver: { from: { type: Number, default: 500 }, extra: { type: Number, default: 0 } },
        Gold: { from: { type: Number, default: 1500 }, extra: { type: Number, default: 0 } },
        Platinum: { from: { type: Number, default: 5000 }, extra: { type: Number, default: 0 } }
    },
    // What points buy: rupees off the dishes of one online order.
    rewards: [{ name: { type: String, required: true }, points: { type: Number, required: true }, value: { type: Number, required: true }, minOrder: { type: Number, default: 0 }, active: { type: Boolean, default: true } }],
    referral: { active: { type: Boolean, default: false }, forFriend: { type: Number, default: 0 }, forReferrer: { type: Number, default: 0 }, minOrder: { type: Number, default: 0 } },
    // Extra points between two business days: times the usual points, plus a bonus.
    campaigns: [{ name: { type: String, required: true }, from: { type: String, required: true }, to: { type: String, required: true }, times: { type: Number, default: 1 }, bonus: { type: Number, default: 0 }, minOrder: { type: Number, default: 0 }, active: { type: Boolean, default: true } }]
}, {
    timestamps: true
});

module.exports = mongoose.model('LoyaltyProgram', loyaltyProgramSchema);
