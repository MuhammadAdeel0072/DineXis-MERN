const express = require('express');
const router = express.Router();
const { 
  sendOTP,
  verifyOTP,
  registerUser, 
  authUser, 
  getUserProfile, 
  updateUserProfile, 
  getLoyaltyStatus, 
  deleteUserAccount,
  forgotPassword,
  resetPassword,
  changePassword,
  verifyStaffOTP,
  setupStaffPassword,
  getAddresses, createAddress, updateAddress, deleteAddress
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { otpSendLimiter, otpVerifyLimiter, loginLimiter } = require('../middleware/otpMiddleware');

// Phone OTP routes (Client app)
router.post('/send-otp', otpSendLimiter, sendOTP);
router.post('/verify-otp', otpVerifyLimiter, verifyOTP);

// Email-based auth (Admin/Chef/Rider backward compat)
// Rate-limited like login: account creation was previously unthrottled.
router.post('/register', loginLimiter, registerUser);
router.post('/login', loginLimiter, authUser);
router.post('/forgot-password', otpSendLimiter, forgotPassword);
router.post('/reset-password', otpVerifyLimiter, resetPassword);

// Staff Onboarding
router.post('/staff/verify-otp', otpVerifyLimiter, verifyStaffOTP);
router.post('/staff/setup-password', otpVerifyLimiter, setupStaffPassword);

// Protected routes
router.use(protect);

router.get('/profile', getUserProfile);
router.put('/profile', updateUserProfile);
router.route('/addresses').get(getAddresses).post(createAddress);
router.route('/addresses/:id').put(updateAddress).delete(deleteAddress);

router.get('/loyalty', getLoyaltyStatus);
router.post('/change-password', changePassword);
router.delete('/delete', deleteUserAccount);

module.exports = router;
