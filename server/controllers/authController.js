const asyncHandler = require('express-async-handler');
const { permissionsOf } = require('../services/permissions');
const crypto = require('crypto');

// Cryptographically secure 6-digit OTP (Math.random is predictable).
const generateOTP = () => crypto.randomInt(100000, 1000000).toString();
const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const OTP = require('../models/OTP');
const Cart = require('../models/Cart');
const LoyaltyTransaction = require('../models/Loyalty');
const Staff = require('../models/Staff');
const {
  changeStaffAccess, loginRoleFor, resolveAccess, revokeTokens, hasAnotherAdmin,
} = require('../services/accountAccess');
const { sendOTPEmail } = require('../services/emailService');
const { readProfile, addAddress, changeAddress, removeAddress } = require('../services/profileService');
const { forgetCustomer } = require('../services/forgetService');
const { runInTransaction } = require('../services/transaction');

// Generate JWT
const generateToken = (user) => {
  return jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

// ============================
// 📱 PHONE OTP AUTHENTICATION
// ============================

// @desc    Send OTP to email
// @route   POST /api/auth/send-otp
// @access  Public
const sendOTP = asyncHandler(async (req, res) => {
  const { email } = req.body;

  // Validate email (strict type: objects would enable NoSQL injection)
  if (!isNonEmptyString(email)) {
    res.status(400);
    throw new Error('Email is required');
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    res.status(400);
    throw new Error('Invalid email format. Please enter a valid email.');
  }

  // Check if there's already a recent OTP for this email (prevent spam)
  const recentOTP = await OTP.findOne({
    email: email.toLowerCase(),
    createdAt: { $gt: new Date(Date.now() - 30 * 1000) } // within last 30 seconds
  });

  if (recentOTP) {
    res.status(429);
    throw new Error('OTP already sent. Please wait 30 seconds before requesting a new one.');
  }

  // Delete any existing OTPs for this email
  await OTP.deleteMany({ email: email.toLowerCase() });

  // Generate 6-digit OTP
  const otpCode = generateOTP();

  // Store in DB with 5-minute TTL (Plain text for 6-digit OTP reliability)
  await OTP.create({
    email: email.toLowerCase(),
    otp: otpCode,
    attempts: 0
  });

  // Send OTP via email
  const emailSent = await sendOTPEmail(email.toLowerCase(), otpCode);

  if (!emailSent) {

    // If in production and email fails, we must return an error so the user doesn't get stuck on the OTP screen
    if (process.env.NODE_ENV !== 'development') {
      res.status(500);
      throw new Error('Failed to send email. Your SMTP provider might be restricting emails to unverified addresses (Sandbox mode) or it was blocked by spam filters.');
    }
  }

  res.status(200).json({
    success: true,
    message: emailSent ? 'OTP sent to your email successfully' : 'OTP generated (Email failed, check server console)',
    // Only include OTP in development for testing
    ...(process.env.NODE_ENV === 'development' && { devOTP: otpCode })
  });
});

// Both are single database steps, so simultaneous requests can neither use one
// code twice nor make several wrong guesses count as one.
const countWrongCode = async (record) => {
  const updated = await OTP.findOneAndUpdate(
    { _id: record._id }, { $inc: { attempts: 1 } }, { returnDocument: 'after' }
  );
  return updated ? updated.attempts : 5;
};
const claimCode = (record) => OTP.findOneAndDelete({
  _id: record._id, otp: record.otp, attempts: { $lt: 5 }
});

// @desc    Verify OTP and authenticate
// @route   POST /api/auth/verify-otp
// @access  Public
const verifyOTP = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  if (!isNonEmptyString(email) || !isNonEmptyString(otp)) {
    res.status(400);
    throw new Error('Email and OTP are required');
  }

  const cleanEmail = email.toLowerCase();

  // Find the OTP record
  const otpRecord = await OTP.findOne({ email: cleanEmail });

  if (!otpRecord) {
    res.status(401);
    throw new Error('OTP expired or not found. Please request a new OTP.');
  }

  // Check brute force attempts
  if (otpRecord.attempts >= 5) {
    await OTP.deleteOne({ _id: otpRecord._id });
    res.status(429);
    throw new Error('Too many failed attempts. Please request a new OTP.');
  }

  // Compare OTP (Direct string match)
  const isMatch = (otp === otpRecord.otp);

  if (!isMatch) {
    // Increment attempt counter
    const remaining = Math.max(0, 5 - (await countWrongCode(otpRecord)));
    res.status(401);
    throw new Error(`Invalid OTP. ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.`);
  }

  // OTP verified! Whoever deletes the record is the one who used it.
  if (!(await claimCode(otpRecord))) {
    res.status(401);
    throw new Error('OTP expired or not found. Please request a new OTP.');
  }

  // Find or create user by email
  let user = await User.findOne({ email: cleanEmail });

  if (!user) {
    // Auto-register new user
    user = await User.create({
      email: cleanEmail,
      firstName: 'User',
      lastName: '',
      role: 'customer'
    });
    console.log(`✅ New user auto-registered via OTP: ${cleanEmail}`);
  } else if (!(await resolveAccess(user)).allowed) {
    // Same gate as password login: pending, inactive and removed staff.
    res.status(401);
    throw new Error('Your account is not fully setup or is inactive. Please complete onboarding or contact admin.');
  }

  const token = generateToken(user);

  res.status(200).json({
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    phoneNumber: user.phoneNumber,
    phone: user.phone,
    email: user.email,
    role: user.role,

    permissions: permissionsOf(user),
    avatar: user.avatar,
    favorites: user.favorites,
    addresses: user.addresses,
    loyaltyPoints: user.loyaltyPoints,
    loyaltyTier: user.loyaltyTier,
    token
  });
});

// ============================
// 📧 EMAIL AUTH (Admin/Chef/Rider backward compat)
// ============================

// @desc    Register a new customer. Staff accounts are created only by an
//          admin's invitation (see staffController).
// @route   POST /api/auth/register
// @access  Public
const registerUser = asyncHandler(async (req, res, next) => {
  const { firstName, lastName, email, password, role } = req.body;

  if (role !== undefined && role !== 'customer') {
    res.status(403);
    throw new Error('Staff accounts are created by invitation only');
  }

  // Validate required fields
  if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
    console.error('❌ Registration Error: Missing required fields', { email: !!email, password: !!password });
    res.status(400);
    throw new Error('Email and password are required');
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    console.error(`❌ Registration Error: Invalid email format: ${email}`);
    res.status(400);
    throw new Error('Invalid email format');
  }

  // Validate password length
  if (password.length < 6) {
    console.error('❌ Registration Error: Password too short');
    res.status(400);
    throw new Error('Password must be at least 6 characters long');
  }

  const cleanEmail = email.toLowerCase();
  const userExists = await User.findOne({ email: cleanEmail });

  if (userExists) {
    console.error(`❌ Registration Error: User already exists: ${email}`);
    res.status(400);
    throw new Error('User already exists');
  }

  try {
    console.log(`📝 Creating new user: ${email}`);
    const user = await User.create({
      firstName: firstName || 'User',
      lastName: lastName || '',
      email: cleanEmail,
      password,
      role: 'customer',
    });

    console.log(`✅ User created successfully: ${email}`);

    if (user) {
      const token = generateToken(user);
      res.status(201).json({
        _id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        role: user.role,

        permissions: permissionsOf(user),
        favorites: user.favorites,
        addresses: user.addresses,
        loyaltyPoints: user.loyaltyPoints,
        loyaltyTier: user.loyaltyTier,
        token: token,
      });
    } else {
      console.error('❌ Registration Error: Failed to create user');
      res.status(400);
      throw new Error('Invalid user data');
    }
  } catch (error) {
    console.error('❌ Registration Error:', error.message);
    throw error;
  }
});

// @desc    Authenticate user & get token (email-based — admin/chef/rider)
// @route   POST /api/auth/login
// @access  Public
const authUser = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;

  // Validate input
  if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
    console.error('❌ Login Error: Missing email or password', { email: !!email, password: !!password });
    res.status(400);
    throw new Error('Email and password are required');
  }

  // Find user
  const user = await User.findOne({ email: email.toLowerCase() });
  console.log(`🔍 User lookup for ${email}:`, user ? 'Found' : 'Not found');

  // Check if user exists
  if (!user) {
    console.error(`❌ Login Error: User not found for email: ${email}`);
    res.status(401);
    throw new Error('Invalid email or password');
  }

  // Check if account is active and onboarded (for staff)
  if (!(await resolveAccess(user)).allowed) {
    res.status(401);
    throw new Error('Your account is not fully setup or is inactive. Please complete onboarding or contact admin.');
  }

  // Verify password field exists and is valid
  if (!user.password || typeof user.password !== 'string') {
    console.error(`❌ Login Error: User found but password field is corrupted for ${email}`);
    res.status(500);
    throw new Error('Server error: User account data is corrupted. Please contact support.');
  }

  // Compare passwords safely
  let isPasswordValid = false;
  try {
isPasswordValid = await bcrypt.compare(password, user.password);
  } catch (bcryptError) {
    console.error(`❌ Bcrypt Error during password comparison for ${email}:`, bcryptError.message);
    res.status(500);
    throw new Error('Server error: Password verification failed. Account data might be inconsistent.');
  }

  if (isPasswordValid) {
    const token = generateToken(user);
    console.log(`✅ Login successful for ${email}`);
    res.json({
      _id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      phoneNumber: user.phoneNumber,
      role: user.role,

      permissions: permissionsOf(user),
      avatar: user.avatar,
      favorites: user.favorites,
      addresses: user.addresses,
      loyaltyPoints: user.loyaltyPoints,
      loyaltyTier: user.loyaltyTier,
      token: token,
    });
  } else {
    console.error(`❌ Login Error: Invalid password for ${email}`);
    res.status(401);
    throw new Error('Invalid email or password');
  }
});

// @desc    Get user profile (Self)
// @route   GET /api/auth/profile
// @access  Private
const getUserProfile = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id).select('-password -resetPasswordOTP -resetPasswordExpires -resetPasswordAttempts').lean();

  if (user) {
    res.json({ ...user, permissions: permissionsOf(user) });
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const updateUserProfile = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  const { password, currentPassword } = req.body;
  Object.assign(user, readProfile(req.body));

  if (password) {
    if (!isNonEmptyString(password) || password.length < 6) {
      res.status(400);
      throw new Error('Password must be at least 6 characters long');
    }
    // Changing an existing password through the profile endpoint requires
    // the current one (same rule as /change-password), so a stolen session
    // alone cannot lock the owner out. OTP-only accounts setting their
    // first password have no current password to check.
    if (user.password) {
      if (!isNonEmptyString(currentPassword) || !(await user.matchPassword(currentPassword))) {
        res.status(401);
        throw new Error('Current password is required to set a new password');
      }
    }
    user.password = password;
    revokeTokens(user); // this response carries a fresh token
  }

  const updated = await user.save();
  res.json({
    _id: updated._id,
    firstName: updated.firstName,
    lastName: updated.lastName,
    email: updated.email,
    phone: updated.phone,
    phoneNumber: updated.phoneNumber,
    emailUpdates: updated.emailUpdates,
    role: updated.role,
    avatar: updated.avatar,
    addresses: updated.addresses,
    favorites: updated.favorites,
    loyaltyPoints: updated.loyaltyPoints,
    loyaltyTier: updated.loyaltyTier,
    token: generateToken(updated),
  });
});

// @desc    My delivery addresses. Every change answers with the whole list.
// @route   GET, POST /api/auth/addresses and PUT, DELETE /api/auth/addresses/:id
const getAddresses = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('addresses').lean();
  res.json({ addresses: user.addresses || [] });
});
const createAddress = asyncHandler(async (req, res) => {
  res.status(201).json({ addresses: await addAddress(req.user._id, req.body) });
});
const updateAddress = asyncHandler(async (req, res) => {
  res.json({ addresses: await changeAddress(req.user._id, req.params.id, req.body) });
});
const deleteAddress = asyncHandler(async (req, res) => {
  res.json({ addresses: await removeAddress(req.user._id, req.params.id) });
});

// --- CART FEATURES ---

// @desc    Get user cart
// @route   GET /api/auth/cart
const getCart = asyncHandler(async (req, res, next) => {
  const cart = await Cart.findOne({ user: req.user._id }).lean();
  res.json(cart ? cart.items : []);
});

// @desc    Update user cart
// @route   POST /api/auth/cart
const updateCart = asyncHandler(async (req, res, next) => {
  const { cartItems } = req.body;
  if (!Array.isArray(cartItems)) {
    res.status(400);
    throw new Error('cartItems must be an array');
  }
  let cart = await Cart.findOne({ user: req.user._id });

  if (cart) {
    cart.items = cartItems;
    await cart.save();
  } else {
    cart = await Cart.create({ user: req.user._id, items: cartItems });
  }
  res.json(cart.items);
});

// @desc    Clear user cart
// @route   DELETE /api/cart
const clearCart = asyncHandler(async (req, res, next) => {
  await Cart.findOneAndDelete({ user: req.user._id });
  res.json({ message: 'Cart cleared successfully' });
});

// --- LOYALTY FEATURES ---

// @desc    Get loyalty status
// @route   GET /api/auth/loyalty
const getLoyaltyStatus = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id).select('loyaltyPoints loyaltyTier').lean();
  const transactions = await LoyaltyTransaction.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ ...user, transactions });
});

// @desc    Delete user account
// @route   DELETE /api/auth/delete
// @access  Private
const deleteUserAccount = asyncHandler(async (req, res, next) => {
  const userId = req.user?._id;

  if (!userId) {
    res.status(400);
    throw new Error('User ID not found in request');
  }

  const deleteData = async () => {
    await Cart.findOneAndDelete({ user: userId });
    await LoyaltyTransaction.deleteMany({ user: userId });
    await forgetCustomer(userId);
    await User.findByIdAndDelete(userId);
  };

  try {
    if (req.user.role === 'admin') {
      await changeStaffAccess(async () => {
        if (!(await hasAnotherAdmin(userId))) {
          throw Object.assign(new Error('The last active administrator account cannot be deleted'), { status: 400 });
        }
        await deleteData();
      }, req.user);
    } else {
      await runInTransaction(deleteData);
    }

    res.status(200).json({
      success: true,
      message: 'Your account was deleted. Past orders are kept for the restaurant\'s accounts, without your name, phone number or address.'
    });
  } catch (error) {
    if (error.status) throw error;
    console.error('Error deleting user data:', error);
    res.status(500);
    throw new Error('Failed to delete account. Please try again.');
  }
});

// @desc    Forgot Password - Generate OTP
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!isNonEmptyString(email)) {
    res.status(400);
    throw new Error('Please provide an email address');
  }

  const user = await User.findOne({ email: email.toLowerCase() });

  if (user) {
    const otp = generateOTP();
    user.resetPasswordOTP = otp;
    user.resetPasswordExpires = Date.now() + 10 * 60 * 1000;
    user.resetPasswordAttempts = 0;
    await user.save();
    // Actually deliver the code (previously it was only written to the
    // server log, so password reset could never work for real users).
    const sent = await sendOTPEmail(user.email, otp);
    if (!sent) console.error('Password reset email failed to send');
  }

  // Generic response either way: do not reveal whether the email exists.
  res.status(200).json({
    success: true,
    message: 'If an account exists for that email, a password reset OTP has been sent.'
  });
});

// @desc    Reset Password using OTP
// @route   POST /api/auth/reset-password
// @access  Public
const resetPassword = asyncHandler(async (req, res) => {
  const { email, otp, newPassword } = req.body;

  if (!isNonEmptyString(email) || !isNonEmptyString(otp) || !isNonEmptyString(newPassword)) {
    res.status(400);
    throw new Error('Please provide email, OTP, and new password');
  }
  if (newPassword.length < 6) {
    res.status(400);
    throw new Error('Password must be at least 6 characters long');
  }

  // One transaction, so a code sent twice at the same moment works once.
  const done = await runInTransaction(async () => {
    // Look up by email only and compare in code: putting a client-supplied
    // otp object into the query would allow NoSQL operator injection.
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !user.resetPasswordOTP || (user.resetPasswordAttempts || 0) >= 5
        || !user.resetPasswordExpires || user.resetPasswordExpires.getTime() <= Date.now()) {
      return false;
    }
    if (user.resetPasswordOTP !== otp) {
      await User.updateOne({ _id: user._id }, { $inc: { resetPasswordAttempts: 1 } });
      return false;
    }

    user.password = newPassword;
    user.resetPasswordOTP = undefined;
    user.resetPasswordExpires = undefined;
    user.resetPasswordAttempts = 0;
    revokeTokens(user);
    await user.save();
    return true;
  });
  if (!done) {
    res.status(400);
    throw new Error('Invalid or expired OTP');
  }

  res.status(200).json({
    success: true,
    message: 'Password reset successful. You can now log in.'
  });
});

// @desc    Change Password (Logged In)
// @route   POST /api/auth/change-password
// @access  Private
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!isNonEmptyString(currentPassword) || !isNonEmptyString(newPassword)) {
    res.status(400);
    throw new Error('Please provide current and new password');
  }
  if (newPassword.length < 6) {
    res.status(400);
    throw new Error('Password must be at least 6 characters long');
  }

  const user = await User.findById(req.user._id);

  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  // Check current password
  const isMatch = await user.matchPassword(currentPassword);
  if (!isMatch) {
    res.status(401);
    throw new Error('Incorrect current password');
  }

  // Set new password (will be hashed by pre-save hook)
  user.password = newPassword;
  revokeTokens(user);
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password updated successfully',
    // Other sessions have ended; this one continues with a fresh token.
    token: generateToken(user)
  });
});

// The staff login role this account may accept right now. The staff record is
// the authority: once it is removed or Inactive the invitation is void,
// whichever code the person holds.
const getInvitedRole = async (user) => {
  const staff = await Staff.findOne({ email: user.email });
  return staff && staff.status !== 'Inactive' ? loginRoleFor(staff.role) : null;
};

// @desc    Verify Staff Onboarding OTP
// @route   POST /api/auth/staff/verify-otp
// @access  Public
const verifyStaffOTP = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  if (!isNonEmptyString(email) || !isNonEmptyString(otp)) {
    res.status(400);
    throw new Error('Email and OTP are required');
  }

  // Lookup by email only, compare in code (injection-safe), count attempts.
  const otpRecord = await OTP.findOne({ email: email.toLowerCase() });
  if (!otpRecord || otpRecord.otp !== otp) {
    if (otpRecord && (await countWrongCode(otpRecord)) >= 5) await OTP.deleteOne({ _id: otpRecord._id });
    res.status(401);
    throw new Error('Invalid or expired OTP');
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    res.status(404);
    throw new Error('User account not found');
  }

  if (user.isOnboarded && !user.staffInvitePending) {
    res.status(400);
    throw new Error('Account already setup. Please login normally.');
  }
  if (!(await getInvitedRole(user))) {
    res.status(401);
    throw new Error('This invitation is no longer valid. Please contact your administrator.');
  }

  res.status(200).json({
    success: true,
    message: 'OTP verified successfully. You can now set your password.'
  });
});

// @desc    Setup Staff Password and Activate Account
// @route   POST /api/auth/staff/setup-password
// @access  Public
const setupStaffPassword = asyncHandler(async (req, res) => {
  const { email, otp, password } = req.body;

  if (!isNonEmptyString(email) || !isNonEmptyString(otp) || !isNonEmptyString(password)) {
    res.status(400);
    throw new Error('All fields are required');
  }
  if (password.length < 6) {
    res.status(400);
    throw new Error('Password must be at least 6 characters long');
  }

  const otpRecord = await OTP.findOne({ email: email.toLowerCase() });
  if (!otpRecord || otpRecord.otp !== otp) {
    if (otpRecord && (await countWrongCode(otpRecord)) >= 5) await OTP.deleteOne({ _id: otpRecord._id });
    res.status(401);
    throw new Error('Verification failed. Please try again.');
  }

  const user = await changeStaffAccess(async () => {
    // Claimed in the same transaction as the account change: one acceptance
    // wins, and if anything below fails the code can still be used.
    if (!(await claimCode(otpRecord))) {
      res.status(401);
      throw new Error('Verification failed. Please try again.');
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    // Onboarding only: this endpoint must not reset an already-setup
    // account's password or reactivate a deactivated account.
    if (user.isOnboarded && !user.staffInvitePending) {
      res.status(400);
      throw new Error('Account already setup. Please login normally.');
    }
    const invitedRole = await getInvitedRole(user);
    if (!invitedRole) {
      res.status(401);
      throw new Error('This invitation is no longer valid. Please contact your administrator.');
    }

    // The new password replaces any earlier one, and tokens issued before
    // acceptance must not gain the staff role.
    user.password = password;
    user.role = invitedRole;
    user.staffInvitePending = false;
    revokeTokens(user);
    user.isOnboarded = true;
    user.isActive = true;
    await user.save();
    return user;
  });

  const token = generateToken(user);

  res.status(200).json({
    success: true,
    message: 'Account setup successfully! You can now log in.',
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,

    permissions: permissionsOf(user),
    token
  });
});

module.exports = {
  getAddresses, createAddress, updateAddress, deleteAddress,
  sendOTP,
  verifyOTP,
  registerUser,
  authUser,
  getUserProfile,
  updateUserProfile,
  getCart,
  updateCart,
  getLoyaltyStatus,
  deleteUserAccount,
  clearCart,
  forgotPassword,
  resetPassword,
  changePassword,
  verifyStaffOTP,
  setupStaffPassword
};
