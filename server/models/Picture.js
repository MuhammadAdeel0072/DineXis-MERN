const mongoose = require('mongoose');

// A photo someone uploaded. Records keep only its address, /api/pictures/<id>,
// so a person or a dish can be read without reading the photo each time.
// Only services/pictureService.js writes this.
const pictureSchema = new mongoose.Schema({
    _id: { type: String }, // 32 random characters: it cannot be guessed
    type: { type: String, required: true, enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] },
    data: { type: Buffer, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

module.exports = mongoose.model('Picture', pictureSchema);
