const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

const reviewSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order'
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5
    },
    comment: { type: String, default: '' },
    // The order's id, so an order has one review. Missing on older reviews.
    onceKey: { type: String, unique: true, sparse: true },
    status: {
        type: String,
        enum: ['new', 'published', 'flagged', 'archived'],
        default: 'new'
    },
    // The guest agreed that others may read it.
    isPublic: { type: Boolean, default: false },
    reply: { type: String },
    repliedAt: { type: Date },
    repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true
});

byBranch(reviewSchema);

module.exports = mongoose.model('Review', reviewSchema);
