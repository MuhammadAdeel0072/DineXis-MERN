const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema({
    firstName: { type: String },
    lastName: { type: String },
    // Email — primary identifier for client OTP auth
    email: { type: String, unique: true, required: true },
    // Phone number — optional for delivery contact
    phoneNumber: { type: String, unique: true, sparse: true },
    // Password — optional for OTP users, required for admin/chef/rider
    password: { type: String },
    avatar: { type: String },
    role: {
        type: String,
        enum: ['customer', 'admin', 'manager', 'cashier', 'waiter', 'chef', 'rider'],
        default: 'customer'
    },
    // Rider specific fields
    phone: { type: String },
    vehicleType: {
        type: String,
        enum: ['bike', 'car', 'van'],
        default: 'bike'
    },
    status: {
        type: String,
        enum: ['online', 'offline'],
        default: 'offline'
    },
    location: {
        lat: { type: Number },
        lng: { type: Number },
        updatedAt: { type: Date }
    },
    addresses: [
        {
            label: String, // "Home"
            street: String,
            area: String,
            landmark: String,
            city: String,
            state: String,
            zipCode: String,
            isDefault: { type: Boolean, default: false }
        }
    ],
    emailUpdates: { type: Boolean, default: true }, // emails about their orders
    favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    walletBalance: { type: Number, default: 0 },
    loyaltyPoints: { type: Number, default: 0 },
    loyaltyTier: {
        type: String,
        enum: ['Bronze', 'Silver', 'Gold', 'Platinum'],
        default: 'Bronze'
    },
    // Kept in step with LoyaltyTransaction by LoyaltyService, which alone writes these.
    loyaltyEarned: { type: Number }, // all points ever earned: decides the tier
    loyaltySince: { type: Date }, // when the points history began
    loyaltyChanges: { type: Number },
    referralCode: { type: String, unique: true, sparse: true },
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isOnboarded: {
        type: Boolean,
        default: true // Existing users are onboarded by default
    },
    isActive: {
        type: Boolean,
        default: true
    },
    // What the owner changed for this person, on top of their role.
    permissionChanges: { added: { type: [String], default: undefined }, removed: { type: [String], default: undefined } },
    // True while a staff invitation waits for the mailbox owner to accept it.
    staffInvitePending: { type: Boolean, default: false },
    // Embedded in every JWT; raising it invalidates all earlier tokens.
    tokenVersion: { type: Number, default: 0 },
    // Registered with an address nobody has proven yet (see verifyOTP).
    emailUnproven: { type: Boolean },
    // Two-step sign-in (services/twoStep.js). Read only where it is asked for.
    twoStepOn: { type: Boolean, default: false },
    twoStep: {
        type: new mongoose.Schema({
            secret: String, pending: String, since: Date, lastStep: Number, recovery: { type: [String], default: undefined }
        }, { _id: false }),
        select: false
    },
    resetPasswordOTP: { type: String },
    resetPasswordExpires: { type: Date },
    resetPasswordAttempts: { type: Number, default: 0 }
}, {
    timestamps: true
});

// Hash password before saving (only if password exists and is modified)
userSchema.pre('save', async function () {
    if (!this.isModified('password') || !this.password) {
        return;
    }

    // Validate password exists and is a string
    if (typeof this.password !== 'string' || this.password.length === 0) {
        const error = new Error('Password must be a non-empty string');
        throw error;
    }

    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    } catch (error) {
        throw error;
    }
});

// Method to compare passwords
userSchema.methods.matchPassword = async function (enteredPassword) {
    try {
        // Validate entered password
        if (!enteredPassword || typeof enteredPassword !== 'string' || enteredPassword.length === 0) {
            return false;
        }

        // Validate stored password
        if (!this.password || typeof this.password !== 'string') {
            throw new Error('Server error: User password data is corrupted');
        }

        // Compare passwords using bcrypt
        const isMatch = await bcrypt.compare(enteredPassword, this.password);
        return isMatch;
    } catch (error) {
        throw error;
    }
};

module.exports = mongoose.model('User', userSchema);
