const mongoose = require('mongoose');

// Attempts counted by middleware/limits.js. The database removes old ones.
const rateCountSchema = new mongoose.Schema({
  _id: { type: String },
  hits: { type: Number },
  until: { type: Date },
}, { versionKey: false });
rateCountSchema.index({ until: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RateCount', rateCountSchema);
