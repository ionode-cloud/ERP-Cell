const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const {
    escapeRegex,
    isValidObjectId,
    validateStrongPassword,
    generateStrongPassword
} = require('../utils/security');

function formatAdminRow(user) {
    return {
        _id: user._id,
        name: user.name,
        loginId: user.loginId,
        role: user.role,
        isActive: user.isActive,
        mfaEnabled: Boolean(user.mfaEnabled),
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
            .select('-password')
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
            plainPassword = generateStrongPassword();
        }

        const admin = await User.create({
            name: name.trim(),
            loginId: normalizedId,
            password: plainPassword,
            role: 'admin',
            isActive: true
        });

        res.status(201).json({
            success: true,
            data: formatAdminRow(admin),
            credentials: {
                loginId: admin.loginId,
                password: plainPassword
            }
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

        const { password } = req.body || {};
        let newPassword;
        if (password !== undefined && password !== '') {
            const pwErr = validateStrongPassword(password);
            if (pwErr) {
                return res.status(400).json({ success: false, message: pwErr });
            }
            newPassword = password;
        } else {
            newPassword = generateStrongPassword();
        }

        admin.password = newPassword;
        admin.failedLoginAttempts = 0;
        admin.lockUntil = null;
        admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
        await admin.save();

        await RefreshToken.updateMany(
            { user: admin._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        res.json({
            success: true,
            credentials: {
                loginId: admin.loginId,
                password: newPassword
            }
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

module.exports = {
    getAllAdmins,
    createAdmin,
    resetAdminCredentials,
    toggleAdminStatus,
    deleteAdmin
};
