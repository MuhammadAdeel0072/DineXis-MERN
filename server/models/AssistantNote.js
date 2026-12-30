const mongoose = require('mongoose');

// What the assistant wrote about some figures, and what a person decided about
// each suggestion. Accepting one changes nothing by itself: it is a to-do.
const assistantNoteSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // only they can read it
    branchKey: { type: String }, // whose figures: all, main, or a branch id
    topic: { type: String, required: true },
    period: { type: mongoose.Schema.Types.Mixed },
    // writing: asked, no answer yet. It counts towards the monthly limit too.
    state: { type: String, enum: ['writing', 'done', 'failed'], default: 'writing' },
    problem: { type: String },
    summary: { type: String },
    points: [{ _id: false, text: String }],
    unknown: [String],
    suggestions: [{
        title: { type: String, required: true }, why: { type: String }, page: { type: String },
        state: { type: String, enum: ['open', 'accepted', 'dismissed'], default: 'open' }, decidedAt: { type: Date }
    }],
    writtenBy: { type: String }, // the model that answered
    tokens: { in: Number, out: Number }
}, {
    timestamps: true
});

assistantNoteSchema.index({ user: 1, _id: -1 });
assistantNoteSchema.index({ createdAt: 1 });

module.exports = mongoose.model('AssistantNote', assistantNoteSchema);
