const mongoose = require('mongoose');

// A table guests sit at. Whether it is free follows from the open bills on it.
const diningTableSchema = new mongoose.Schema({
    number: { type: String, required: true, trim: true }, // "4" or "Garden 1"
    key: { type: String, required: true, unique: true }, // the number without capitals
    seats: { type: Number, required: true, min: 1 },
    area: { type: String, default: '' },
    inUse: { type: Boolean, default: true },
    // Raised by everything that changes what is on the table, so that two such
    // changes at once run one after the other.
    changes: { type: Number, default: 0 }
}, {
    timestamps: true
});

module.exports = mongoose.model('DiningTable', diningTableSchema);
