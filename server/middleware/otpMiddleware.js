const rateLimit = require('express-rate-limit');

// Emails are matched without regard to capitals, so limits must be too.
const emailKey = (req) => String(req.body?.email || 'unknown').trim().toLowerCase();

// Rate limiter for OTP send requests
// Max 3 OTP requests per IP per minute
const otpSendLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 3,
    message: {
        status: 429,
        message: 'Too many OTP requests. Please wait 1 minute before trying again.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        // Rate limit by IP + email combination
        return `${req.ip}-${emailKey(req)}`;
    }
});

// Rate limiter for OTP verification attempts
// Max 5 verify attempts per IP per 5 minutes
const otpVerifyLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 5,
    message: {
        status: 429,
        message: 'Too many verification attempts. Please request a new OTP.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        return `${req.ip}-${emailKey(req)}`;
    }
});

// Login attempts: generous per IP+email cap against credential stuffing.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: {
        status: 429,
        message: 'Too many login attempts. Please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${req.ip}-${emailKey(req)}`
});

module.exports = { otpSendLimiter, otpVerifyLimiter, loginLimiter };
