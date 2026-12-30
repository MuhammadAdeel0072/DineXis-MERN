const mongoose = require('mongoose');

// When the worker last looked for work, and housekeeping that runs once a day.
module.exports = mongoose.model('WorkerBeat', new mongoose.Schema({
    _id: { type: String },
    at: { type: Date },
    mode: { type: String },
    day: { type: String }
}));
