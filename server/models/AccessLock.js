const mongoose = require('mongoose');

// One record that every staff-access change writes to, so MongoDB runs those
// changes one after another. See changeStaffAccess in services/accountAccess.js.
const accessLockSchema = new mongoose.Schema({
    _id: { type: String },
    changes: { type: Number, default: 0 }
});

module.exports = mongoose.model('AccessLock', accessLockSchema);
