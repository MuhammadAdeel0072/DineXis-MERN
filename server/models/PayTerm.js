const mongoose = require('mongoose');

// What a person is paid from a month on. Kept apart from the staff record, so
// that it can never be sent along with it.
const payTermSchema = new mongoose.Schema({
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true },
    from: { type: String, required: true }, // "2026-12"
    type: { type: String, enum: ['monthly', 'daily', 'hourly'], required: true },
    rate: { type: Number, required: true, min: 0 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true
});
payTermSchema.index({ staff: 1, from: 1 }, { unique: true });

module.exports = mongoose.model('PayTerm', payTermSchema);
