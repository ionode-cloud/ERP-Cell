const User = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const RefreshToken = require('../models/RefreshToken');
const {
    escapeRegex,
    isValidObjectId,
    validateStrongPassword,
    generateStrongPassword,
    computePasswordStatus
} = require('../utils/security');
const { createSessionAndSetCookies, formatUserResponse } = require('./authController');

function formatAdminRow(user) {
    return {
        _id: user._id,
        name: user.name,
        loginId: user.loginId,
        role: user.role,
        isActive: user.isActive,
        mfaEnabled: Boolean(user.mfaEnabled),
        mustChangePassword: Boolean(user.mustChangePassword),
        passwordStatus: computePasswordStatus(user),
        passwordChangedAt: user.passwordChangedAt || user.createdAt || null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    };
}

// @desc  Get all admin accounts (never exposes password hashes)
// @route GET /api/admins
const getAllAdmins = async (req, res) => {
    try {
        const { search } = req.query;
        const query = { role: 'admin' };
        if (typeof search === 'string' && search.trim()) {
            const safe = escapeRegex(search.trim());
            query.$or = [
                { name: { $regex: safe, $options: 'i' } },
                { loginId: { $regex: safe, $options: 'i' } }
            ];
        }

        const admins = await User.find(query)
            .sort({ createdAt: -1 });

        res.json({ success: true, data: admins.map(formatAdminRow) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve admin accounts' });
    }
};

// @desc  Create a new admin account
// @route POST /api/admins
const createAdmin = async (req, res) => {
    try {
        const { name, loginId, password } = req.body;

        if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
            return res.status(400).json({ success: false, message: 'Valid admin name is required (max 100 chars)' });
        }
        if (typeof loginId !== 'string' || !loginId.trim() || loginId.trim().length > 120) {
            return res.status(400).json({ success: false, message: 'Valid login ID / email is required' });
        }

        const normalizedId = loginId.trim().toLowerCase();
        const existing = await User.findOne({ loginId: normalizedId });
        if (existing) {
            return res.status(400).json({ success: false, message: 'An account with this login ID already exists' });
        }

        let plainPassword;
        if (password !== undefined && password !== '') {
            const pwErr = validateStrongPassword(password);
            if (pwErr) {
                return res.status(400).json({ success: false, message: pwErr });
            }
            plainPassword = password;
        } else {
            plainPassword = generateStrongPassword(name);
        }

        const admin = await User.create({
            name: name.trim(),
            loginId: normalizedId,
            password: plainPassword,
            role: 'admin',
            mustChangePassword: false,
            passwordChangedAt: new Date(),
            isActive: true
        });

        console.info('[Password Audit]', JSON.stringify({
            action: 'createAdmin',
            byAdminId: req.user._id,
            targetUserId: admin._id,
            role: 'admin'
        }));

        res.status(201).json({
            success: true,
            data: formatAdminRow(admin),
            credentials: {
                loginId: admin.loginId,
                password: plainPassword
            },
            mustChangePassword: false
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create admin account' });
    }
};

// @desc  Reset or set a new password for an admin account and reveal once
// @route POST /api/admins/:id/credentials
const resetAdminCredentials = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid admin ID' });
        }

        const admin = await User.findOne({ _id: req.params.id, role: 'admin' });
        if (!admin) {
            return res.status(404).json({ success: false, message: 'Admin account not found' });
        }
        if (String(admin._id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: 'Use Change Password to update your own account password' });
        }

        const { password } = req.body || {};
        let newPassword;
        if (password !== undefined && password !== '') {
            const pwErr = validateStrongPassword(password);
            if (pwErr) {
                return res.status(400).json({ success: false, message: pwErr });
            }
            newPassword = password;
        } else {
            newPassword = generateStrongPassword(admin.name);
        }

        admin.password = newPassword;
        admin.mustChangePassword = false;
        admin.passwordChangedAt = new Date();
        admin.failedLoginAttempts = 0;
        admin.lockUntil = null;
        admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
        await admin.save();

        await RefreshToken.updateMany(
            { user: admin._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        console.info('[Password Audit]', JSON.stringify({
            action: 'resetAdminCredentials',
            byAdminId: req.user._id,
            targetUserId: admin._id,
            role: 'admin'
        }));

        res.json({
            success: true,
            message: `Password reset for ${admin.loginId}.`,
            credentials: {
                loginId: admin.loginId,
                password: newPassword
            },
            mustChangePassword: false
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to reset admin credentials' });
    }
};

// @desc  Activate or deactivate an admin account
// @route PATCH /api/admins/:id/status
const toggleAdminStatus = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid admin ID' });
        }
        if (String(req.params.id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: 'You cannot deactivate your own active account' });
        }

        const admin = await User.findOne({ _id: req.params.id, role: 'admin' });
        if (!admin) {
            return res.status(404).json({ success: false, message: 'Admin account not found' });
        }

        if (admin.isActive) {
            const activeCount = await User.countDocuments({ role: 'admin', isActive: true });
            if (activeCount <= 1) {
                return res.status(400).json({ success: false, message: 'Cannot deactivate the last active admin account' });
            }
        }

        admin.isActive = !admin.isActive;
        if (!admin.isActive) {
            admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
            await RefreshToken.updateMany(
                { user: admin._id, revokedAt: null },
                { revokedAt: new Date() }
            );
        }
        await admin.save();

        res.json({ success: true, data: formatAdminRow(admin) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update admin status' });
    }
};

// @desc  Delete an admin account (prevents self-delete or deleting last active admin)
// @route DELETE /api/admins/:id
const deleteAdmin = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid admin ID' });
        }
        if (String(req.params.id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: 'You cannot delete your own active account' });
        }

        const admin = await User.findOne({ _id: req.params.id, role: 'admin' });
        if (!admin) {
            return res.status(404).json({ success: false, message: 'Admin account not found' });
        }

        if (admin.isActive) {
            const activeCount = await User.countDocuments({ role: 'admin', isActive: true });
            if (activeCount <= 1) {
                return res.status(400).json({ success: false, message: 'Cannot delete the last active admin account' });
            }
        }

        await RefreshToken.updateMany(
            { user: admin._id, revokedAt: null },
            { revokedAt: new Date() }
        );
        await User.deleteOne({ _id: admin._id, role: 'admin' });

        res.json({ success: true, message: 'Admin account deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete admin account' });
    }
};

// @desc  Get all registered users (admin, teacher, student) for password management (never exposes password hashes)
// @route GET /api/admins/users
const getAllUsers = async (req, res) => {
    try {
        const { search, role } = req.query;
        const query = {};

        if (role && ['admin', 'teacher', 'student'].includes(String(role).toLowerCase())) {
            query.role = String(role).toLowerCase();
        }
        if (typeof search === 'string' && search.trim()) {
            const safe = escapeRegex(search.trim());
            query.$or = [
                { name: { $regex: safe, $options: 'i' } },
                { loginId: { $regex: safe, $options: 'i' } }
            ];
        }

        const users = await User.find(query)
            .sort({ createdAt: -1 });

        const [students, teachers] = await Promise.all([
            Student.find({ isActive: { $ne: false } }).populate('branch', 'name code'),
            Teacher.find({ isActive: { $ne: false } }).populate('branch', 'name code')
        ]);

        const branchByUserId = new Map();
        for (const s of students) {
            if (s.userId) branchByUserId.set(String(s.userId), s.branch || null);
        }
        for (const t of teachers) {
            if (t.userId) branchByUserId.set(String(t.userId), t.branch || null);
        }

        const data = users.map((u) => ({
            _id: u._id,
            name: u.name,
            loginId: u.loginId,
            role: u.role,
            branch: branchByUserId.get(String(u._id)) || null,
            isActive: u.isActive !== false,
            mfaEnabled: Boolean(u.mfaEnabled),
            mustChangePassword: Boolean(u.mustChangePassword),
            passwordStatus: computePasswordStatus(u),
            passwordChangedAt: u.passwordChangedAt || u.createdAt || null,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt
        }));

        res.json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve user accounts' });
    }
};

// @desc  Reset or generate a new strong password for any user (admin, teacher, student)
// @route POST /api/admins/users/:id/reset-password
const resetUserPassword = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID' });
        }

        const targetUser = await User.findById(req.params.id);
        if (!targetUser) {
            return res.status(404).json({ success: false, message: 'User account not found' });
        }
        if (String(targetUser._id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: 'Use Change Password to update your own account password' });
        }

        const { password } = req.body || {};
        let newPassword;
        if (password !== undefined && password !== '') {
            const pwErr = validateStrongPassword(password);
            if (pwErr) {
                return res.status(400).json({ success: false, message: pwErr });
            }
            newPassword = password;
        } else {
            newPassword = generateStrongPassword(targetUser.name);
        }

        targetUser.password = newPassword;
        targetUser.mustChangePassword = false;
        targetUser.passwordChangedAt = new Date();
        targetUser.failedLoginAttempts = 0;
        targetUser.lockUntil = null;
        targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
        await targetUser.save();

        await RefreshToken.updateMany(
            { user: targetUser._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        console.info('[Password Audit]', JSON.stringify({
            action: 'resetUserPassword',
            byAdminId: req.user._id,
            targetUserId: targetUser._id,
            role: targetUser.role
        }));

        res.json({
            success: true,
            message: `Password reset for ${targetUser.loginId}. All active sessions have been revoked.`,
            credentials: {
                userId: targetUser._id,
                name: targetUser.name,
                loginId: targetUser.loginId,
                role: targetUser.role,
                password: newPassword
            },
            mustChangePassword: false
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to reset user password' });
    }
};

// @desc  Delete a user account from Admin Console (admin, teacher, or student)
// @route DELETE /api/admins/users/:id
const deleteUser = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID' });
        }
        if (String(req.params.id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: 'You cannot delete your own active account' });
        }

        const targetUser = await User.findById(req.params.id);
        if (!targetUser) {
            return res.status(404).json({ success: false, message: 'User account not found' });
        }

        if (targetUser.role === 'admin' && targetUser.isActive) {
            const activeAdmins = await User.countDocuments({ role: 'admin', isActive: true });
            if (activeAdmins <= 1) {
                return res.status(400).json({ success: false, message: 'Cannot delete the last active admin account' });
            }
        }

        await RefreshToken.updateMany(
            { user: targetUser._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        if (targetUser.role === 'student') {
            await Student.updateMany({ userId: targetUser._id }, { isActive: false, userId: null });
        } else if (targetUser.role === 'teacher') {
            await Teacher.updateMany({ userId: targetUser._id }, { isActive: false, userId: null });
        }

        await User.deleteOne({ _id: targetUser._id });

        const roleLabel = targetUser.role.charAt(0).toUpperCase() + targetUser.role.slice(1);
        res.json({ success: true, message: `${roleLabel} account deleted successfully` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete user account' });
    }
};

// @desc  Update logged-in admin's own password directly without requiring old password
// @route PUT /api/admins/me/password
const changeOwnAdminPassword = async (req, res) => {
    try {
        const { newPassword } = req.body || {};
        if (typeof newPassword !== 'string' || !newPassword) {
            return res.status(400).json({ success: false, message: 'New password is required' });
        }

        const pwErr = validateStrongPassword(newPassword);
        if (pwErr) {
            return res.status(400).json({ success: false, message: pwErr });
        }

        const admin = await User.findOne({ _id: req.user._id, role: 'admin', isActive: true });
        if (!admin) {
            return res.status(404).json({ success: false, message: 'Admin account not found' });
        }

        admin.password = newPassword;
        admin.mustChangePassword = false;
        admin.passwordChangedAt = new Date();
        admin.failedLoginAttempts = 0;
        admin.lockUntil = null;
        admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
        await admin.save();

        await RefreshToken.updateMany(
            { user: admin._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        console.info('[Password Audit]', JSON.stringify({
            action: 'adminDirectPasswordChange',
            byAdminId: admin._id,
            targetUserId: admin._id,
            role: 'admin'
        }));

        const { csrfToken } = await createSessionAndSetCookies(req, res, admin);
        res.json({
            success: true,
            message: 'Password updated successfully',
            csrfToken,
            user: formatUserResponse(admin)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update admin password' });
    }
};

module.exports = {
    getAllAdmins,
    createAdmin,
    resetAdminCredentials,
    changeOwnAdminPassword,
    toggleAdminStatus,
    deleteAdmin,
    getAllUsers,
    resetUserPassword,
    deleteUser
};
