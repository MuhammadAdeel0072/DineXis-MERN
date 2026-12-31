const mongoose = require('mongoose');
const { byBranch } = require('../services/branchScope');

const reservationSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // none: the main branch
    user: {
        type: mongoose.Schema.Types.ObjectId,
        required: function () { return this.source !== 'staff'; }, // booked by phone: no account
        ref: 'User'
    },
    source: { type: String, enum: ['online', 'staff'], default: 'online' },
    guestName: { type: String }, // when staff took the booking
    reservationDate: {
        type: Date,
        required: true
    },
    reservationTime: {
        type: String, // e.g., "19:00"
        required: true
    },
    numberOfGuests: {
        type: Number,
        required: true,
        min: 1
    },
    phone: {
        type: String,
        required: [true, 'Phone number is required']
    },
    // The table kept for them, and its number as it was then. From startsAt to
    // endsAt nobody else can book it. Older bookings have none of these.
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'DiningTable' },
    tableNumber: { type: String },
    startsAt: { type: Date },
    endsAt: { type: Date },
    status: {
        type: String,
        enum: ['Pending', 'Confirmed', 'Seated', 'Completed', 'Cancelled', 'No-show'],
        default: 'Pending'
    },
    paymentStatus: {
        type: String,
        enum: ['Pending', 'Paid'],
        default: 'Pending'
    },
    paymentMethod: {
        type: String,
        // How the advance is paid; none without an advance. 'At restaurant' is
        // the server's own choice, while there is no account to send it to.
        enum: ['EasyPaisa', 'JazzCash', 'Bank Transfer', 'At restaurant']
    },
    paymentReference: { type: String },
    paymentScreenshot: { type: String },
    advanceAmount: {
        type: Number,
        default: 1000
    },
    specialRequests: {
        type: String
    },
    occasion: {
        type: String // e.g., "Birthday", "Anniversary"
    },
    cancelReason: { type: String },
    history: [{
        _id: false,
        status: String,
        at: Date,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        byName: String,
        note: String
    }],
    // One per attempt, so a double tap books once.
    requestKey: { type: String, unique: true, sparse: true },
    // Put away by an admin: out of the working list, but kept.
    archivedAt: { type: Date },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: true
});

reservationSchema.index({ archivedAt: 1, reservationDate: -1 });
reservationSchema.index({ table: 1, endsAt: 1 });

// Reservations hold advance payments, so they are archived, never deleted.
const refuse = async () => { throw new Error('Reservations cannot be deleted. Archive them instead.'); };
reservationSchema.pre(/^(delete|replace|findOneAndDelete|findOneAndReplace)/, refuse);
reservationSchema.pre('deleteOne', { document: true, query: false }, refuse);
reservationSchema.pre('bulkWrite', async (operations) => {
    if (operations.some((op) => op.deleteOne || op.deleteMany || op.replaceOne)) await refuse();
});

byBranch(reservationSchema);

module.exports = mongoose.model('Reservation', reservationSchema);
