const mongoose = require('mongoose');

// Things to do every day, such as before opening. The same for every branch.
const checklistSchema = new mongoose.Schema({
    name: { type: String, required: true },
    when: { type: String, enum: ['opening', 'during', 'closing'], required: true },
    items: [{ text: { type: String, required: true } }],
    isActive: { type: Boolean, default: true }
}, {
    timestamps: true
});

module.exports = mongoose.model('Checklist', checklistSchema);
