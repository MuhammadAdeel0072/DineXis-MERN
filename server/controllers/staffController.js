const Staff = require('../models/Staff');
const User = require('../models/User');
const OTP = require('../models/OTP');
const { hashCode } = require('../services/codes');
const { emitEvent, disconnectUser } = require('../services/socketService');
const { sendOTPEmail } = require('../services/emailService');
const crypto = require('crypto');
const permissions = require('../services/permissions');
const { currentBranch, inBranch, sameBranch } = require('../services/branchScope');
const { readBranch } = require('../services/branchService');
const { openWorkOf, moveWork } = require('../services/staffMove');
const { recordAudit } = require('../services/auditService');
const { runInTransaction } = require('../services/transaction');
const { getSettings } = require('../services/settingsService');
const { businessDate, addDays, attendanceDay, attendanceDate } = require('../services/businessDay');
const { workBetween } = require('../services/workTime');
const {
  changeStaffAccess, loginRoleFor, findStaffRecord, resolveAccess, revokeTokens, hasAnotherAdmin,
} = require('../services/accountAccess');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = () => Object.assign(new Error('Staff member not found'), { status: 404 });

const refuse = (message) => Object.assign(new Error(message), { status: 403 });

const { mayInvite } = permissions;

// Salaries and ratings are for the owner only.
const forViewer = (req, staff) => {
  const data = staff.toObject ? staff.toObject() : staff;
  if (req.user.role === 'admin') return data;
  const { salary, performance, ...rest } = data;
  return rest;
};

// Staff of the branch the viewer works at, or has chosen.
const here = () => (currentBranch() === undefined ? {} : { branch: currentBranch() });

const sendError = (res, error) => {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid staff details' });
  }
  if (error.code === 11000) {
    return res.status(400).json({ message: 'This email is already in use' });
  }
  console.error(error);
  return res.status(500).json({ message: 'Server error' });
};

// Someone must always be able to manage accounts, and an admin must not lock
// themselves out by accident.
const assertAdminCanLoseAccess = async (req, user) => {
  if (user._id.toString() === req.user._id.toString()) {
    throw badRequest('You cannot remove, deactivate or change the role or email of your own admin login');
  }
  if (!(await hasAnotherAdmin(user._id))) {
    throw badRequest('The last active administrator cannot be removed or deactivated');
  }
};

/**
 * Record that a login is waiting for its owner to accept. Nothing is granted
 * here: the role and password are set only in setupStaffPassword.
 */
const prepareInvitation = async ({ user, name, email, phone, loginRole }) => {
  if (!user) {
    await User.create({
      firstName: name.split(' ')[0] || 'Staff',
      lastName: name.split(' ').slice(1).join(' ') || '',
      email,
      phone,
      role: loginRole,
      isOnboarded: false,
      isActive: false,
      staffInvitePending: true
    });
    return;
  }

  user.staffInvitePending = true;
  if (user.role !== 'customer') {
    // A returning or re-addressed staff login: old credentials stop working.
    user.email = email;
    user.role = loginRole;
    user.isOnboarded = false;
    user.isActive = false;
    user.password = undefined;
    user.permissionChanges = undefined;
    revokeTokens(user);
  }
  // An existing customer keeps using their account normally until they accept.
  await user.save();
};

const sendInvitation = async (email) => {
  const otp = crypto.randomInt(100000, 1000000).toString();
  await OTP.deleteMany({ email });
  await OTP.create({ email, otp: hashCode(email, otp) });
  return sendOTPEmail(email, otp);
};

// @desc    Get all staff members
// @route   GET /api/staff
// @access  Private/Admin
const getAllStaff = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const { search, role, status } = req.query;

    let query = { isDeleted: { $ne: true }, ...here() };

    if (search && typeof search === 'string') {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } }
      ];
    }

    if (typeof role === 'string' && role && role !== 'All') {
      query.role = role;
    }

    if (typeof status === 'string' && status && status !== 'All') {
      query.status = status;
    }

    const total = await Staff.countDocuments(query);
    const staff = await Staff.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    // Whether each person can sign in: 'active', 'invited' or 'none'.
    const logins = await User.find({ email: { $in: staff.map((s) => s.email) } })
      .select('email role isActive isOnboarded staffInvitePending').lean();
    const loginOf = ({ email, status: work }) => {
      const user = logins.find((u) => u.email === email);
      if (user?.staffInvitePending) return 'invited';
      const works = user && user.role !== 'customer' && user.isActive !== false && user.isOnboarded !== false && work !== 'Inactive';
      return works ? 'active' : 'none';
    };
    res.json({
      staff: staff.map((s) => ({ ...forViewer(req, s), login: loginOf(s) })),
      page,
      pages: Math.ceil(total / limit),
      total
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get staff dashboard stats
// @route   GET /api/staff/dashboard/stats
// @access  Private/Admin
const getStaffStats = async (req, res) => {
  try {
    const everyone = { isDeleted: { $ne: true }, ...here() };
    const totalStaff = await Staff.countDocuments(everyone);
    const activeStaff = await Staff.countDocuments({ ...everyone, status: 'Active' });
    const onLeave = await Staff.countDocuments({ ...everyone, status: 'On Leave' });

    // Attendance of the last 7 business days, oldest first
    const today = businessDate(new Date(), await getSettings());
    const week = new Map([6, 5, 4, 3, 2, 1, 0].map((ago) => {
      const day = addDays(today, -ago);
      return [day, { day: new Date(day).toUTCString().slice(0, 3), present: 0, late: 0, absent: 0 }];
    }));
    const people = await Staff.find(everyone).select('name attendance').lean();
    for (const { days } of await workBetween(people, addDays(today, -6), today)) {
      for (const { day, came, absent, lateBy, mark } of days) {
        if (came) week.get(day)[lateBy > 0 || mark === 'Late' ? 'late' : 'present'] += 1;
        else if (absent) week.get(day).absent += 1;
      }
    }
    const attendanceOverview = [...week.values()];
    const { present, late, absent: absentToday } = attendanceOverview.at(-1);
    const presentToday = present + late;

    const roleDistribution = await Staff.aggregate([
      { $match: everyone },
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);

    res.json({
      totalStaff,
      activeStaff,
      onLeave,
      presentToday,
      absentToday,
      roleDistribution,
      attendanceOverview,
      attendanceRate: totalStaff > 0 ? Math.round((presentToday / totalStaff) * 100) : 0
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Create new staff member, or bring back a removed one
// @route   POST /api/staff
// @access  Private/Admin
const createStaff = async (req, res) => {
  try {
    const { name, email, phone, role, joiningDate, shifts } = req.body;
    const isAdmin = req.user.role === 'admin';
    const salary = isAdmin ? req.body.salary : undefined;
    const status = isAdmin ? req.body.status : 'Active';
    // A manager adds people where they work; the owner chooses.
    const branch = (isAdmin && req.body.branchId ? await readBranch(req.body.branchId) : currentBranch()) || undefined;

    if (typeof name !== 'string' || !name.trim()
        || typeof email !== 'string' || !EMAIL_PATTERN.test(email)
        || typeof role !== 'string' || !role.trim()) {
      return res.status(400).json({ message: 'Name, a valid email and role are required' });
    }
    if (!mayInvite(req.user, role)) throw refuse('Only the owner can add someone with this role');
    const cleanEmail = email.toLowerCase();
    const loginRole = loginRoleFor(role);

    const draft = new Staff({
      name,
      email: cleanEmail,
      phone,
      role,
      branch,
      salary: { base: salary || 0, bonus: 0, deductions: 0, isPaid: false },
      status: status || 'Active',
      joiningDate: joiningDate || new Date(),
      shifts: shifts || [],
      attendance: [],
      performance: { ordersCompleted: 0, avgPrepTime: 0, deliveryTime: 0, deliveriesCompleted: 0, rating: 0 }
    });
    await draft.validate(); // before any account is touched

    const { staffMember, requiresOnboarding, disconnect } = await changeStaffAccess(async () => {
      const record = await findStaffRecord(cleanEmail);
      if (record && !record.isDeleted) {
        throw badRequest('A staff member with this email already exists');
      }
      if (record && !isAdmin) throw refuse('This person was removed before. Only the owner can bring them back.');

      const user = await User.findOne({ email: cleanEmail });
      const hasStaffLogin = Boolean(user && user.role !== 'customer');
      const loginWorks = hasStaffLogin && (await resolveAccess(user)).allowed;
      if (loginWorks && user.role !== loginRole) {
        throw badRequest(`This email already has ${user.role} access. Add them with that role.`);
      }
      if (loginWorks && user.role === 'admin' && draft.status === 'Inactive') {
        await assertAdminCanLoseAccess(req, user);
      }

      // The login is locked before the staff record becomes live again, so a
      // failure at any point leaves the person without access.
      const requiresOnboarding = Boolean(loginRole) && !loginWorks;
      if (requiresOnboarding) {
        await prepareInvitation({ user, name, email: cleanEmail, phone, loginRole });
      } else if (hasStaffLogin && !loginWorks) {
        user.isActive = false;
        user.staffInvitePending = false;
        revokeTokens(user);
        await user.save();
      }

      let staffMember = draft;
      if (record) {
        // Same person, same record: attendance and history are kept.
        const restored = await Staff.updateOne(
          { _id: record._id, isDeleted: true },
          {
            $set: {
              name,
              phone,
              role,
              status: draft.status,
              joiningDate: draft.joiningDate,
              isDeleted: false,
              branch: branch || null,
              ...(salary !== undefined && { 'salary.base': salary || 0 }),
              ...(shifts !== undefined && { shifts })
            }
          },
          { runValidators: true }
        );
        if (restored.matchedCount === 0) {
          throw badRequest('A staff member with this email already exists');
        }
        staffMember = await Staff.findOne({ _id: record._id });
      } else {
        await draft.save();
      }

      await recordAudit(req.user, 'staff.added', `${record ? 'Brought back' : 'Added'} ${name} (${cleanEmail}) as ${role}`, { entity: 'staff', entityId: staffMember._id });
      return { staffMember, requiresOnboarding, disconnect: hasStaffLogin && !loginWorks && user._id };
    }, req.user);

    if (disconnect) disconnectUser(disconnect);
    const emailSent = requiresOnboarding ? await sendInvitation(cleanEmail) : false;

    emitEvent('admin', 'staffUpdate', { type: 'created', staff: staffMember });

    let message = 'Staff created.';
    if (requiresOnboarding) {
      message = emailSent
        ? 'Staff created. OTP sent to email for onboarding.'
        : 'Staff created, but the invitation email could not be sent.';
    } else if (loginRole) {
      message = 'Existing account linked successfully. Staff can login normally.';
    }
    res.status(201).json({ success: true, message, staff: forViewer(req, staffMember), requiresOnboarding });
  } catch (error) {
    sendError(res, error);
  }
};

// @desc    Send (or send again) the invitation to set up a login
// @route   POST /api/staff/:id/invite
// @access  Private: an admin, or a manager for roles below their own
const inviteStaff = async (req, res) => {
  try {
    const staff = await changeStaffAccess(async () => {
      const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true }, ...here() });
      if (!staff) throw notFound();
      if (!mayInvite(req.user, staff.role)) throw refuse('Only the owner can invite someone with this role');
      const loginRole = loginRoleFor(staff.role);
      if (!loginRole) throw badRequest(`A ${staff.role} does not sign in`);
      if (staff.status === 'Inactive') throw badRequest('This person is inactive');
      const user = await User.findOne({ email: staff.email });
      if (user && user.role !== 'customer' && (await resolveAccess(user)).allowed) {
        throw badRequest('This person can already sign in');
      }
      await prepareInvitation({ user, name: staff.name, email: staff.email, phone: staff.phone, loginRole });
      await recordAudit(req.user, 'staff.invited', `Invited ${staff.name} (${staff.email}) as ${staff.role}`, { entity: 'staff', entityId: staff._id });
      return staff;
    }, req.user);
    const emailSent = Boolean(await sendInvitation(staff.email));
    emitEvent('admin', 'staffUpdate', { type: 'invited', staffId: staff._id });
    res.json({
      emailSent,
      message: emailSent ? 'Invitation sent.' : 'The invitation is ready, but the email could not be sent. Please try again.',
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /staff/:id — Get single staff profile
const getStaffById = async (req, res) => {
  try {
    const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    res.json(staff);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /staff/:id — Update staff member and keep their login in step
const updateStaff = async (req, res) => {
  try {
    const { name, email, phone, role, status, joiningDate } = req.body;
    if (email && (typeof email !== 'string' || !EMAIL_PATTERN.test(email))) {
      throw badRequest('A valid email is required');
    }

    const branch = req.body.branchId === undefined ? undefined : await readBranch(req.body.branchId);

    const { staff, old, statusChanged, needsInvitation, disconnect } = await changeStaffAccess(async () => {
      const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
      if (!staff) throw notFound();
      const old = { email: staff.email, role: staff.role, status: staff.status };

      if (name) staff.name = name;
      if (email) staff.email = email.toLowerCase();
      if (phone) staff.phone = phone;
      if (role) staff.role = role;
      if (status) staff.status = status;
      if (joiningDate) staff.joiningDate = joiningDate;
      await staff.validate(); // before any account is touched

      const emailChanged = staff.email !== old.email;
      const roleChanged = staff.role !== old.role;
      const statusChanged = staff.status !== old.status;
      const moved = branch !== undefined && !sameBranch(branch, staff.branch);
      if (moved) {
        const open = await inBranch(undefined, () => openWorkOf(staff));
        if (open) throw Object.assign(new Error(`${staff.name} ${open}. Finish that first.`), { status: 409 });
        await inBranch(undefined, () => moveWork(staff, branch));
        staff.branch = branch || undefined;
        await inBranch(undefined, () => recordAudit(req.user, 'staff.moved', `Moved ${staff.name} to another branch`, { entity: 'staff', entityId: staff._id, details: { branch: branch ? String(branch) : 'main' } }));
      }
      const deactivated = statusChanged && staff.status === 'Inactive';
      const loginRole = loginRoleFor(staff.role);

      if (emailChanged
          && ((await findStaffRecord(staff.email)) || (await User.findOne({ email: staff.email })))) {
        throw badRequest('This email is already in use');
      }

      const user = await User.findOne({ email: old.email });
      const hasStaffLogin = Boolean(user && user.role !== 'customer');
      if (hasStaffLogin && user.role === 'admin'
          && (emailChanged || deactivated || (roleChanged && loginRole !== 'admin'))) {
        await assertAdminCanLoseAccess(req, user);
      }

      // A new address, or a first login role, must be accepted from the mailbox.
      // Managers and cashiers recorded before they could sign in have none yet.
      const neverInvited = !hasStaffLogin && !user?.staffInvitePending;
      const gainsLogin = roleChanged && (!loginRoleFor(old.role) || neverInvited)
        && !(hasStaffLogin && user.isActive !== false);
      const needsInvitation = Boolean(loginRole) && (emailChanged || gainsLogin);

      if (user && !hasStaffLogin && user.staffInvitePending && (emailChanged || !loginRole)) {
        user.staffInvitePending = false; // the customer account itself is untouched
        await user.save();
      }
      if (needsInvitation) {
        await prepareInvitation({
          user: emailChanged && !hasStaffLogin ? null : user,
          name: staff.name,
          email: staff.email,
          phone: staff.phone,
          loginRole
        });
      } else if (hasStaffLogin && (roleChanged || deactivated)) {
        if (roleChanged && loginRole) {
          user.role = loginRole;
          user.permissionChanges = undefined; // they were for the old role
        } else if (roleChanged) {
          // Moved to a role without a login: only the staff access ends.
          user.staffInvitePending = false;
          if (user.isOnboarded) user.role = 'customer';
        }
        revokeTokens(user);
        await user.save();
      }

      await staff.save();
      const changes = ['email', 'role', 'status'].filter((key) => staff[key] !== old[key]).map((key) => `${key} from ${old[key]} to ${staff[key]}`);
      if (changes.length) {
        await recordAudit(req.user, 'staff.updated', `Changed ${staff.name}: ${changes.join(', ')}`, { entity: 'staff', entityId: staff._id });
      }
      return {
        staff,
        old,
        statusChanged,
        needsInvitation,
        disconnect: hasStaffLogin && (roleChanged || statusChanged || emailChanged || moved) && user._id
      };
    }, req.user);

    if (disconnect) disconnectUser(disconnect);
    if (needsInvitation) await sendInvitation(staff.email);

    if (statusChanged) {
      emitEvent('admin', 'staffStatusChange', { staffId: staff._id, name: staff.name, oldStatus: old.status, newStatus: staff.status });
    }
    emitEvent('admin', 'staffUpdate', { type: 'updated', staff });

    res.json(staff);
  } catch (error) {
    sendError(res, error);
  }
};

// DELETE /staff/:id — Soft delete
const deleteStaff = async (req, res) => {
  try {
    const { staff, disconnect } = await changeStaffAccess(async () => {
      const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
      if (!staff) throw notFound();

      const user = await User.findOne({ email: staff.email });
      const hasStaffLogin = Boolean(user && user.role !== 'customer');
      if (hasStaffLogin && user.role === 'admin') await assertAdminCanLoseAccess(req, user);

      // From this save on, resolveAccess refuses the login and any invitation.
      staff.isDeleted = true;
      await staff.save();

      if (user && (hasStaffLogin || user.staffInvitePending)) {
        user.staffInvitePending = false;
        // Customers who were only invited, or worked without a staff login,
        // keep their customer account.
        if (hasStaffLogin) {
          user.isActive = false;
          revokeTokens(user);
        }
        await user.save();
        await OTP.deleteMany({ email: staff.email });
      }
      await recordAudit(req.user, 'staff.removed', `Removed ${staff.name} (${staff.email}, ${staff.role})`, { entity: 'staff', entityId: staff._id });
      return { staff, disconnect: hasStaffLogin && user._id };
    }, req.user);
    if (disconnect) disconnectUser(disconnect);

    emitEvent('admin', 'staffUpdate', { type: 'deleted', staffId: staff._id, name: staff.name });

    res.json({ message: 'Staff member removed successfully' });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /staff/:id/attendance — Mark attendance
const markAttendance = async (req, res) => {
  try {
    const { date, status } = req.body;
    const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });

    const markedDate = attendanceDate(date);

    // Check if attendance already marked for this date
    const existingIdx = staff.attendance.findIndex((a) => attendanceDay(a.date) === attendanceDay(markedDate));

    if (existingIdx >= 0) {
      staff.attendance[existingIdx].status = status;
    } else {
      staff.attendance.push({ date: markedDate, status });
    }

    await staff.save();
    emitEvent('admin', 'staffAttendanceUpdate', { staffId: staff._id, name: staff.name, date, status });

    res.json(staff);
  } catch (error) {
    sendError(res, error);
  }
};

// POST /staff/attendance/bulk — Bulk mark attendance
const bulkMarkAttendance = async (req, res) => {
  try {
    const { date, records } = req.body; // records = [{ staffId, status }]
    if (!Array.isArray(records)) {
      return res.status(400).json({ message: 'records must be an array' });
    }
    const markedDate = attendanceDate(date);

    // Get all active staff
    const activeStaff = await Staff.find({ isDeleted: { $ne: true }, status: 'Active' });

    // Check if attendance for this date is already saved (locked)
    const alreadySaved = activeStaff.some((s) => s.attendance.some((a) => attendanceDay(a.date) === attendanceDay(markedDate)));
    if (alreadySaved) {
      return res.status(400).json({
        message: 'Attendance for this date has already been saved and cannot be modified.',
        code: 'ATTENDANCE_LOCKED'
      });
    }

    // Validate all active staff are included
    const submittedIds = new Set(records.map(r => r.staffId));
    const missingStaff = activeStaff.filter(s => !submittedIds.has(s._id.toString()));
    if (missingStaff.length > 0) {
      return res.status(400).json({
        message: `Attendance is missing for ${missingStaff.length} employee(s): ${missingStaff.map(s => s.name).join(', ')}`,
        code: 'INCOMPLETE_ATTENDANCE',
        missingStaff: missingStaff.map(s => ({ _id: s._id, name: s.name }))
      });
    }

    const results = [];
    for (const record of records) {
      const staff = await Staff.findOne({ _id: record.staffId, isDeleted: { $ne: true } });
      if (!staff) continue;

      staff.attendance.push({ date: markedDate, status: record.status });
      await staff.save();
      results.push({ staffId: staff._id, name: staff.name, status: record.status });
    }

    emitEvent('admin', 'staffAttendanceUpdate', { date, records: results });

    res.json({ message: 'Attendance marked successfully', results });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /staff/:id/attendance — Get attendance records
const getAttendance = async (req, res) => {
  try {
    const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    res.json(staff.attendance);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /staff/:id/salary — Update salary
const updateSalary = async (req, res) => {
  try {
    const { base, bonus, deductions, isPaid } = req.body;
    const staff = await runInTransaction(async () => {
      const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
      if (!staff) throw notFound();
      if (base !== undefined) staff.salary.base = base;
      if (bonus !== undefined) staff.salary.bonus = bonus;
      if (deductions !== undefined) staff.salary.deductions = deductions;
      if (isPaid !== undefined) {
        staff.salary.isPaid = isPaid;
        if (isPaid) staff.salary.paidDate = new Date();
      }

      await staff.save();
      await recordAudit(req.user, 'staff.salary', `Changed the salary details of ${staff.name}`, {
        entity: 'staff', entityId: staff._id, details: { base, bonus, deductions, isPaid },
      });
      return staff;
    });
    emitEvent('admin', 'staffUpdate', { type: 'salaryUpdated', staff });

    res.json(staff);
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /staff/:id/shifts — Update shifts
const updateShifts = async (req, res) => {
  try {
    const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });

    staff.shifts = req.body.shifts;
    await staff.save();

    emitEvent('admin', 'staffUpdate', { type: 'shiftsUpdated', staff });

    res.json(staff);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// The login of someone whose access an owner looks after.
const loginOfStaff = async (id) => {
  const staff = await Staff.findOne({ _id: id, isDeleted: { $ne: true } });
  if (!staff) throw notFound();
  const user = await User.findOne({ email: staff.email });
  if (!user || user.role === 'customer') throw Object.assign(new Error(`${staff.name} does not sign in yet`), { status: 409 });
  return { staff, user };
};
const permissionView = (user) => ({
  role: user.role,
  permissions: permissions.choicesFor(user.role).map((key) => ({
    key, label: permissions.LABELS[key], needs: permissions.NEEDS[key], usual: permissions.usualOf(user.role).includes(key), allowed: permissions.can(user, key),
  })),
});

// GET /staff/:id/permissions — What this person may do
const getPermissions = async (req, res) => {
  try {
    res.json(permissionView((await loginOfStaff(req.params.id)).user));
  } catch (error) { sendError(res, error); }
};

// PUT /staff/:id/permissions {allowed: [...]} — Counts from the next request
const setPermissions = async (req, res) => {
  try {
    const { allowed } = req.body;
    const { user } = await changeStaffAccess(async () => {
      const { staff, user } = await loginOfStaff(req.params.id);
      const choices = permissions.choicesFor(user.role);
      if (user.role === 'admin') throw badRequest('An owner may do everything');
      if (!Array.isArray(allowed) || allowed.some((key) => !choices.includes(key))) throw badRequest('This role cannot have one of these permissions');
      const lacking = allowed.find((key) => permissions.NEEDS[key] && !allowed.includes(permissions.NEEDS[key]));
      if (lacking) throw badRequest(`“${permissions.LABELS[lacking]}” also needs “${permissions.LABELS[permissions.NEEDS[lacking]]}”`);
      const usual = permissions.usualOf(user.role);
      const before = choices.filter((key) => permissions.can(user, key));
      const changes = { added: allowed.filter((key) => !usual.includes(key)), removed: usual.filter((key) => !allowed.includes(key)) };
      user.permissionChanges = changes.added.length || changes.removed.length ? changes : undefined;
      await user.save();
      const say = (keys) => keys.map((key) => permissions.LABELS[key].toLowerCase()).join(', ');
      const [given, taken] = [allowed.filter((key) => !before.includes(key)), before.filter((key) => !allowed.includes(key))];
      if (given.length || taken.length) {
        await recordAudit(req.user, 'access.permissions', `${staff.name}: ${[given.length && `may now ${say(given)}`, taken.length && `may no longer ${say(taken)}`].filter(Boolean).join('; ')}`, { entity: 'user', entityId: user._id });
      }
      return { user };
    }, req.user);
    disconnectUser(user._id); // the app connects again with the new rights
    res.json(permissionView(user));
  } catch (error) { sendError(res, error); }
};

// POST /staff/:id/signout — End every session, for example after a lost phone
const signOutEverywhere = async (req, res) => {
  try {
    const { user, staff } = await changeStaffAccess(async () => {
      const found = await loginOfStaff(req.params.id);
      revokeTokens(found.user);
      await found.user.save();
      await recordAudit(req.user, 'access.signout', `Signed ${found.staff.name} out on every device`, { entity: 'user', entityId: found.user._id });
      return found;
    }, req.user);
    disconnectUser(user._id);
    res.json({ message: `${staff.name} is signed out on every device` });
  } catch (error) { sendError(res, error); }
};

// PUT /staff/:id/performance — Update performance
const updatePerformance = async (req, res) => {
  try {
    const staff = await Staff.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });

    const { ordersCompleted, avgPrepTime, deliveryTime, deliveriesCompleted, rating } = req.body;
    if (ordersCompleted !== undefined) staff.performance.ordersCompleted = ordersCompleted;
    if (avgPrepTime !== undefined) staff.performance.avgPrepTime = avgPrepTime;
    if (deliveryTime !== undefined) staff.performance.deliveryTime = deliveryTime;
    if (deliveriesCompleted !== undefined) staff.performance.deliveriesCompleted = deliveriesCompleted;
    if (rating !== undefined) staff.performance.rating = rating;

    await staff.save();
    res.json(staff);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = {
  getStaffStats,
  getAllStaff,
  createStaff,
  getStaffById,
  updateStaff,
  deleteStaff,
  markAttendance,
  bulkMarkAttendance,
  getAttendance,
  updateSalary,
  updateShifts,
  updatePerformance,
  getPermissions,
  setPermissions,
  signOutEverywhere,
  inviteStaff
};
