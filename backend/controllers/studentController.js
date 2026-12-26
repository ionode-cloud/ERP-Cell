const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const User = require('../models/User');
const Fee = require('../models/Fee');
const Branch = require('../models/Branch');
const RefreshToken = require('../models/RefreshToken');
const {
    escapeRegex,
    isValidObjectId,
    pickAllowedFields,
    isSafeUrlOrFilename,
    generateStrongPassword
} = require('../utils/security');

const STUDENT_ALLOWED_FIELDS = [
    'name', 'email', 'phone', 'rollNo', 'admissionNo', 'branch', 'semester',
    'academicYear', 'className', 'section', 'admissionYear', 'gender', 'dob',
    'category', 'photoUrl', 'fatherName', 'fatherPhone', 'fatherOccupation',
    'fatherPhotoUrl', 'motherName', 'motherPhone', 'motherOccupation',
    'motherPhotoUrl', 'guardianType', 'guardianName', 'guardianEmail',
    'guardianPhone', 'guardianOccupation', 'guardianAddress', 'guardianPhotoUrl',
    'bloodGroup', 'height', 'weight', 'bankAccountNo', 'bankName', 'ifscCode',
    'nationalId', 'prevSchoolName', 'prevSchoolAddress', 'currentAddress',
    'permanentAddress', 'address', 'hostelName', 'roomNo', 'docName', 'docUrl',
    'studentDetails', 'subjects'
];

const URL_FIELDS = ['photoUrl', 'fatherPhotoUrl', 'motherPhotoUrl', 'guardianPhotoUrl', 'docUrl'];

function validateStudentUrls(data) {
    for (const field of URL_FIELDS) {
        if (data[field] !== undefined && !isSafeUrlOrFilename(data[field])) {
            return `Invalid or unsafe URL/filename in ${field}`;
        }
    }
    return null;
}

// @desc  Get all students (admin: all, teacher: scoped to own branch)
// @route GET /api/students
const getAllStudents = async (req, res) => {
    try {
        const { branch, search, page = 1, limit = 10 } = req.query;
        const query = { isActive: true };

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!teacher) {
                return res.status(403).json({ success: false, message: 'Teacher profile not found' });
            }
            if (branch && (!isValidObjectId(branch) || !teacher.branch.equals(branch))) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
            query.branch = teacher.branch;
        } else if (branch) {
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

        const total = await Student.countDocuments(query);
        let dbQuery = Student.find(query)
            .populate('branch', 'name code')
            .populate('userId', 'loginId')
            .sort({ createdAt: -1 })
            .skip((safePage - 1) * safeLimit)
            .limit(safeLimit);

        // Do not expose student banking/national ID fields to teachers in bulk listings
        if (req.user.role === 'teacher') {
            dbQuery = dbQuery.select('-bankAccountNo -ifscCode -nationalId');
        }

        const students = await dbQuery;
        res.json({ success: true, data: students, total, page: safePage, pages: Math.ceil(total / safeLimit) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve students' });
    }
};

// @desc  Get single student (admin: any, teacher: own branch only)
// @route GET /api/students/:id
const getStudent = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        let dbQuery = Student.findById(req.params.id)
            .populate('branch', 'name code feeStructure subjects')
            .populate('userId', 'loginId');

        if (req.user.role === 'teacher') {
            dbQuery = dbQuery.select('-bankAccountNo -ifscCode -nationalId');
        }

        const student = await dbQuery;
        if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            const studentBranchId = student.branch?._id || student.branch;
            if (!teacher || !teacher.branch.equals(studentBranchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for student outside your branch' });
            }
        }

        res.json({ success: true, data: student });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve student' });
    }
};

// @desc  Get logged-in student's profile
// @route GET /api/students/me
const getMyProfile = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id })
            .populate('branch', 'name code feeStructure subjects')
            .populate('userId', 'loginId');
        if (!student) return res.status(404).json({ success: false, message: 'Profile not found' });
        res.json({ success: true, data: student });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load profile' });
    }
};

// @desc  Create student (admin only)
// @route POST /api/students
const createStudent = async (req, res) => {
    try {
        const payload = pickAllowedFields(req.body, STUDENT_ALLOWED_FIELDS);

        if (typeof payload.email !== 'string' || !payload.email.trim()) {
            return res.status(400).json({ success: false, message: 'Email is required (used as login ID)' });
        }
        if (typeof payload.name !== 'string' || !payload.name.trim()) {
            return res.status(400).json({ success: false, message: 'Student name is required' });
        }
        if (typeof payload.rollNo !== 'string' || !payload.rollNo.trim()) {
            return res.status(400).json({ success: false, message: 'Roll number is required' });
        }
        if (!isValidObjectId(String(payload.branch || ''))) {
            return res.status(400).json({ success: false, message: 'Valid branch ID is required' });
        }

        const urlErr = validateStudentUrls(payload);
        if (urlErr) {
            return res.status(400).json({ success: false, message: urlErr });
        }

        const normalizedEmail = payload.email.trim().toLowerCase();
        const normalizedRollNo = payload.rollNo.trim();
        payload.email = normalizedEmail;
        payload.rollNo = normalizedRollNo;
        payload.name = payload.name.trim();
        payload.address = payload.address || payload.currentAddress || '';

        const existing = await Student.findOne({ $or: [{ email: normalizedEmail }, { rollNo: normalizedRollNo }] });
        if (existing) return res.status(400).json({ success: false, message: 'Email or Roll No already exists' });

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
            role: 'student',
            mustChangePassword: false,
            passwordChangedAt: new Date()
        });

        console.info('[Password Audit]', JSON.stringify({
            action: 'createStudent',
            byAdminId: req.user._id,
            targetUserId: user._id,
            role: 'student'
        }));

        const student = await Student.create({
            ...payload,
            userId: user._id
        });
        user.refId = student._id;
        await user.save();

        await Fee.create({
            student: student._id,
            branch: payload.branch,
            totalAmount: branchData.feeStructure?.totalFee || 0,
            paidAmount: 0
        });

        const populated = await Student.findById(student._id)
            .populate('branch', 'name code')
            .populate('userId', 'loginId');
        res.status(201).json({
            success: true,
            data: populated,
            credentials: { loginId: normalizedEmail, password: plainPassword }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create student' });
    }
};

// @desc  Update student (admin only, allowlisted fields)
// @route PUT /api/students/:id
const updateStudent = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        const updates = pickAllowedFields(req.body, STUDENT_ALLOWED_FIELDS);
        if (updates.branch !== undefined && !isValidObjectId(String(updates.branch))) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }
        const urlErr = validateStudentUrls(updates);
        if (urlErr) {
            return res.status(400).json({ success: false, message: urlErr });
        }

        const student = await Student.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        )
            .populate('branch', 'name code')
            .populate('userId', 'loginId');

        if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
        res.json({ success: true, data: student });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update student' });
    }
};

// @desc  Delete student (soft delete + revoke sessions)
// @route DELETE /api/students/:id
const deleteStudent = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        const student = await Student.findById(req.params.id);
        if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

        if (student.userId) {
            await User.findByIdAndUpdate(student.userId, {
                isActive: false,
                $inc: { tokenVersion: 1 }
            });
            await RefreshToken.updateMany(
                { user: student.userId, revokedAt: null },
                { revokedAt: new Date() }
            );
        }
        await Student.findByIdAndUpdate(req.params.id, { isActive: false });
        res.json({ success: true, message: 'Student deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete student' });
    }
};

// @desc  Reset password for student (keep email loginId, strong random password)
// @route POST /api/students/:id/credentials
const regenerateCredentials = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        const student = await Student.findById(req.params.id).populate('userId');
        if (!student || !student.userId) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const user = await User.findById(student.userId._id);
        if (!user) return res.status(404).json({ success: false, message: 'User account not found' });

        const newPassword = generateStrongPassword(student.name || user.name);

        user.password = newPassword;
        user.mustChangePassword = false;
        user.passwordChangedAt = new Date();
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save();

        console.info('[Password Audit]', JSON.stringify({
            action: 'resetStudentCredentials',
            byAdminId: req.user._id,
            targetUserId: user._id,
            role: 'student'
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

// @desc  Get dashboard stats (admin only)
// @route GET /api/students/stats
const getStats = async (req, res) => {
    try {
        const totalStudents = await Student.countDocuments({ isActive: true });
        const byBranch = await Student.aggregate([
            { $match: { isActive: true } },
            { $group: { _id: '$branch', count: { $sum: 1 } } },
            { $lookup: { from: 'branches', localField: '_id', foreignField: '_id', as: 'branch' } },
            { $unwind: '$branch' },
            { $project: { name: '$branch.name', count: 1 } }
        ]);
        res.json({ success: true, data: { totalStudents, byBranch } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve stats' });
    }
};

module.exports = {
    getAllStudents,
    getStudent,
    getMyProfile,
    createStudent,
    updateStudent,
    deleteStudent,
    regenerateCredentials,
    getStats
};
