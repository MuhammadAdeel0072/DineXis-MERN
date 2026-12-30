const mongoose = require('mongoose');

// The history of a customer's points. Their balance is the sum of it. Entries
// are never changed, except `left`: how many points of a gain are not used up
// yet, which decides what expires. Only services/LoyaltyService.js writes this.
const loyaltyTransactionSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'User'
    },
    // opening: points from before this history. reversed: taken back after a refund.
    // returned: spent points given back. referral, bonus, adjusted: see description.
    type: {
        type: String,
        enum: ['opening', 'earned', 'bonus', 'referral', 'redeemed', 'returned', 'reversed', 'expired', 'adjusted'],
        required: true
    },
    points: { type: Number, required: true }, // minus: points that went
    balance: { type: Number }, // after this entry
    left: { type: Number },
    expiresAt: { type: Date },
    key: { type: String, unique: true, sparse: true }, // so nothing counts twice
    description: { type: String, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    transactionDate: { type: Date, default: Date.now }
}, {
    timestamps: true
});

loyaltyTransactionSchema.index({ user: 1, _id: -1 });
loyaltyTransactionSchema.index({ order: 1 }, { sparse: true });
loyaltyTransactionSchema.index({ expiresAt: 1 }, { partialFilterExpression: { left: { $gt: 0 } } });

module.exports = mongoose.model('LoyaltyTransaction', loyaltyTransactionSchema);
