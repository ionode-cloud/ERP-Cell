const Teacher = require('../models/Teacher');
const User = require('../models/User');
const Branch = require('../models/Branch');
const RefreshToken = require('../models/RefreshToken');
const {
    escapeRegex,
    isValidObjectId,
    pickAllowedFields,
    isSafeUrlOrFilename,
    generateStrongPassword
} = require('../utils/security');

const TEACHER_ALLOWED_FIELDS = [
    'name', 'email', 'phone', 'employeeId', 'branch', 'subjects', 'className',
    'qualification', 'experience', 'salary', 'joiningDate', 'contractType',
    'shift', 'workLocation', 'teacherDetails', 'gender', 'dob', 'fatherName',
    'motherName', 'maritalStatus', 'photoUrl', 'bloodGroup', 'height', 'weight',
    'bankAccountNo', 'bankName', 'ifscCode', 'nationalId', 'docName', 'docUrl',
    'prevSchoolName', 'prevSchoolAddress', 'currentAddress', 'permanentAddress',
    'address', 'facebook', 'linkedin', 'instagram', 'youtube'
];

const URL_FIELDS = ['photoUrl', 'docUrl', 'facebook', 'linkedin', 'instagram', 'youtube'];

function validateTeacherUrls(data) {
    for (const field of URL_FIELDS) {
        if (data[field] !== undefined && !isSafeUrlOrFilename(data[field])) {
            return `Invalid or unsafe URL/value in ${field}`;
        }
    }
    return null;
}

// @desc  Get all teachers (admin only)
const getAllTeachers = async (req, res) => {
    try {
        const { branch, search, page = 1, limit = 10 } = req.query;
        const query = { isActive: true };
        if (branch) {
            if (!isValidObjectId(branch)) {
                return res.status(400).json({ success: false, message: 'Invalid branch ID' });
            }
            query.branch = branch;
        }
        if (typeof search === 'string' && search.trim()) {
            query.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
        }

        const safePage = Math.max(1, parseInt(page, 10) || 1);
        const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));

        const total = await Teacher.countDocuments(query);
        const teachers = await Teacher.find(query)
            .populate('branch', 'name code')
            .populate('userId', 'loginId')
            .sort({ createdAt: -1 })
            .skip((safePage - 1) * safeLimit)
            .limit(safeLimit);

        res.json({ success: true, data: teachers, total, page: safePage, pages: Math.ceil(total / safeLimit) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve teachers' });
    }
};

// @desc  Get single teacher (admin only)
const getTeacher = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid teacher ID' });
        }
        const teacher = await Teacher.findById(req.params.id)
            .populate('branch', 'name code')
            .populate('userId', 'loginId');
        if (!teacher) return res.status(404).json({ success: false, message: 'Teacher not found' });
        res.json({ success: true, data: teacher });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve teacher' });
    }
};

// @desc  Get teacher's own profile
const getMyProfile = async (req, res) => {
    try {
        const teacher = await Teacher.findOne({ userId: req.user._id })
            .populate('branch', 'name code subjects')
            .populate('userId', 'loginId');
        if (!teacher) return res.status(404).json({ success: false, message: 'Profile not found' });
        res.json({ success: true, data: teacher });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve profile' });
    }
};

// @desc  Create teacher — email becomes loginId
const createTeacher = async (req, res) => {
    try {
        const payload = pickAllowedFields(req.body, TEACHER_ALLOWED_FIELDS);

        if (typeof payload.email !== 'string' || !payload.email.trim()) {
            return res.status(400).json({ success: false, message: 'Email is required (used as login ID)' });
        }
        if (typeof payload.name !== 'string' || !payload.name.trim()) {
            return res.status(400).json({ success: false, message: 'Teacher name is required' });
        }
        if (typeof payload.employeeId !== 'string' || !payload.employeeId.trim()) {
            return res.status(400).json({ success: false, message: 'Employee ID is required' });
        }
        if (!isValidObjectId(String(payload.branch || ''))) {
            return res.status(400).json({ success: false, message: 'Valid branch ID is required' });
        }

        const urlErr = validateTeacherUrls(payload);
        if (urlErr) {
            return res.status(400).json({ success: false, message: urlErr });
        }

        const normalizedEmail = payload.email.trim().toLowerCase();
        const normalizedEmployeeId = payload.employeeId.trim();
        payload.email = normalizedEmail;
        payload.employeeId = normalizedEmployeeId;
        payload.name = payload.name.trim();

        const existing = await Teacher.findOne({ $or: [{ email: normalizedEmail }, { employeeId: normalizedEmployeeId }] });
        if (existing) return res.status(400).json({ success: false, message: 'Email or Employee ID already exists' });

        const userExists = await User.findOne({ loginId: normalizedEmail });
        if (userExists) return res.status(400).json({ success: false, message: 'A user with this email already exists' });

        const branchData = await Branch.findById(payload.branch);
        if (!branchData || !branchData.isActive) {
            return res.status(400).json({ success: false, message: 'Selected branch not found' });
        }

        const plainPassword = generateStrongPassword(payload.name);
        const user = await User.create({
            name: payload.name,
            loginId: normalizedEmail,
            password: plainPassword,
            role: 'teacher',
            mustChangePassword: false,
            passwordChangedAt: new Date()
        });

        console.info('[Password Audit]', JSON.stringify({
            action: 'createTeacher',
            byAdminId: req.user._id,
            targetUserId: user._id,
            role: 'teacher'
        }));

        const teacher = await Teacher.create({
            ...payload,
            userId: user._id
        });
        user.refId = teacher._id;
        await user.save();

        const populated = await Teacher.findById(teacher._id)
            .populate('branch', 'name code')
            .populate('userId', 'loginId');
        res.status(201).json({
            success: true,
            data: populated,
            credentials: { loginId: normalizedEmail, password: plainPassword }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create teacher' });
    }
};

// @desc  Update teacher (admin only, allowlisted fields)
const updateTeacher = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid teacher ID' });
        }
        const updates = pickAllowedFields(req.body, TEACHER_ALLOWED_FIELDS);
        if (updates.branch !== undefined && !isValidObjectId(String(updates.branch))) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }
        const urlErr = validateTeacherUrls(updates);
        if (urlErr) {
            return res.status(400).json({ success: false, message: urlErr });
        }

        const teacher = await Teacher.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        )
            .populate('branch', 'name code')
            .populate('userId', 'loginId');
        if (!teacher) return res.status(404).json({ success: false, message: 'Teacher not found' });
        res.json({ success: true, data: teacher });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update teacher' });
    }
};

// @desc  Delete teacher (soft delete + revoke sessions)
const deleteTeacher = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid teacher ID' });
        }
        const teacher = await Teacher.findById(req.params.id);
        if (!teacher) return res.status(404).json({ success: false, message: 'Teacher not found' });

        if (teacher.userId) {
            await User.findByIdAndUpdate(teacher.userId, {
                isActive: false,
                $inc: { tokenVersion: 1 }
            });
            await RefreshToken.updateMany(
                { user: teacher.userId, revokedAt: null },
                { revokedAt: new Date() }
            );
        }
        await Teacher.findByIdAndUpdate(req.params.id, { isActive: false });
        res.json({ success: true, message: 'Teacher deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete teacher' });
    }
};

// @desc  Reset teacher password (keep email loginId, strong random password)
const regenerateCredentials = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid teacher ID' });
        }
        const teacher = await Teacher.findById(req.params.id);
        if (!teacher || !teacher.userId) {
            return res.status(404).json({ success: false, message: 'Teacher not found' });
        }

        const user = await User.findById(teacher.userId);
        if (!user) return res.status(404).json({ success: false, message: 'User account not found' });

        const newPassword = generateStrongPassword(teacher.name || user.name);

        user.password = newPassword;
        user.mustChangePassword = false;
        user.passwordChangedAt = new Date();
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save();

        console.info('[Password Audit]', JSON.stringify({
            action: 'resetTeacherCredentials',
            byAdminId: req.user._id,
            targetUserId: user._id,
            role: 'teacher'
        }));

        await RefreshToken.updateMany(
            { user: user._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        res.json({
            success: true,
            credentials: { loginId: user.loginId, password: newPassword },
            mustChangePassword: false
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to regenerate credentials' });
    }
};

module.exports = {
    getAllTeachers,
    getTeacher,
    getMyProfile,
    createTeacher,
    updateTeacher,
    deleteTeacher,
    regenerateCredentials
};
