const mongoose = require('mongoose');

// Running numbers, such as order numbers. See services/numberService.js.
const counterSchema = new mongoose.Schema({
    _id: { type: String },
    value: { type: Number, default: 0 }
});

module.exports = mongoose.model('Counter', counterSchema);
