const Branch = require('../models/Branch');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { isValidObjectId, pickAllowedFields } = require('../utils/security');

const BRANCH_ALLOWED_FIELDS = ['name', 'code', 'description', 'duration', 'totalSeats', 'feeStructure', 'subjects'];

function sanitizeFeeStructure(fsInput) {
    if (!fsInput || typeof fsInput !== 'object') return undefined;
    const fields = ['totalFee', 'tuitionFee', 'examFee', 'labFee', 'otherFee'];
    const clean = {};
    for (const f of fields) {
        if (fsInput[f] !== undefined) {
            const num = Number(fsInput[f]);
            if (!Number.isFinite(num) || num < 0) return null;
            clean[f] = num;
        }
    }
    return clean;
}

function sanitizeSubjects(rawSubjects) {
    if (!Array.isArray(rawSubjects) || rawSubjects.length > 100) return null;
    const seen = new Set();
    const cleaned = [];
    for (const entry of rawSubjects) {
        if (typeof entry !== 'string') return null;
        const trimmed = entry.trim().slice(0, 120);
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            cleaned.push(trimmed);
        }
    }
    return cleaned;
}

// @desc  Get all branches
const getAllBranches = async (req, res) => {
    try {
        const branches = await Branch.find({ isActive: true }).sort({ name: 1 });
        const enriched = await Promise.all(branches.map(async (b) => {
            const studentCount = await Student.countDocuments({ branch: b._id, isActive: true });
            const teacherCount = await Teacher.countDocuments({ branch: b._id, isActive: true });
            return { ...b.toObject(), studentCount, teacherCount };
        }));
        res.json({ success: true, data: enriched });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve branches' });
    }
};

// @desc  Get single branch (roster scoped by role to prevent cross-branch enumeration)
const getBranch = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }

        const branch = await Branch.findById(req.params.id);
        if (!branch || !branch.isActive) {
            return res.status(404).json({ success: false, message: 'Branch not found' });
        }

        if (req.user.role === 'student') {
            const student = await Student.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!student || !student.branch.equals(branch._id)) {
                return res.status(403).json({ success: false, message: 'Access denied for this branch' });
            }
            return res.json({ success: true, data: branch.toObject() });
        }

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!teacher || !teacher.branch.equals(branch._id)) {
                return res.status(403).json({ success: false, message: 'Access denied for this branch' });
            }
        }

        const students = await Student.find({ branch: req.params.id, isActive: true }).select('name rollNo semester');
        const teachers = await Teacher.find({ branch: req.params.id, isActive: true }).select('name employeeId subjects');
        res.json({ success: true, data: { ...branch.toObject(), students, teachers } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve branch' });
    }
};

// @desc  Create branch (admin only)
const createBranch = async (req, res) => {
    try {
        const payload = pickAllowedFields(req.body, BRANCH_ALLOWED_FIELDS);
        if (typeof payload.name !== 'string' || !payload.name.trim() || typeof payload.code !== 'string' || !payload.code.trim()) {
            return res.status(400).json({ success: false, message: 'Branch name and code are required' });
        }

        payload.name = payload.name.trim();
        payload.code = payload.code.trim().toUpperCase();

        if (payload.totalSeats !== undefined) {
            const seats = Number(payload.totalSeats);
            if (!Number.isFinite(seats) || seats < 1 || seats > 10000) {
                return res.status(400).json({ success: false, message: 'Invalid totalSeats value' });
            }
            payload.totalSeats = seats;
        }

        if (payload.feeStructure !== undefined) {
            const cleanFee = sanitizeFeeStructure(payload.feeStructure);
            if (cleanFee === null) {
                return res.status(400).json({ success: false, message: 'Fee structure amounts must be non-negative numbers' });
            }
            payload.feeStructure = cleanFee;
        }

        if (payload.subjects !== undefined) {
            const cleanSubjects = sanitizeSubjects(payload.subjects);
            if (cleanSubjects === null) {
                return res.status(400).json({ success: false, message: 'Subjects must be an array of strings (max 100)' });
            }
            payload.subjects = cleanSubjects;
        }

        const existing = await Branch.findOne({ code: payload.code });
        if (existing) return res.status(400).json({ success: false, message: 'Branch code already exists' });

        const branch = await Branch.create(payload);
        res.status(201).json({ success: true, data: branch });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create branch' });
    }
};

// @desc  Update branch (admin only)
const updateBranch = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }

        const updates = pickAllowedFields(req.body, BRANCH_ALLOWED_FIELDS);
        if (updates.name !== undefined) {
            if (typeof updates.name !== 'string' || !updates.name.trim()) {
                return res.status(400).json({ success: false, message: 'Invalid branch name' });
            }
            updates.name = updates.name.trim().slice(0, 150);
        }
        if (updates.code !== undefined) {
            if (typeof updates.code !== 'string' || !updates.code.trim()) {
                return res.status(400).json({ success: false, message: 'Invalid branch code' });
            }
            updates.code = updates.code.trim().toUpperCase();
        }
        if (updates.totalSeats !== undefined) {
            const seats = Number(updates.totalSeats);
            if (!Number.isFinite(seats) || seats < 1 || seats > 10000) {
                return res.status(400).json({ success: false, message: 'Invalid totalSeats value' });
            }
            updates.totalSeats = seats;
        }
        if (updates.subjects !== undefined) {
            const cleanSubjects = sanitizeSubjects(updates.subjects);
            if (cleanSubjects === null) {
                return res.status(400).json({ success: false, message: 'Subjects must be an array of strings (max 100)' });
            }
            updates.subjects = cleanSubjects;
        }
        if (updates.feeStructure !== undefined) {
            const cleanFee = sanitizeFeeStructure(updates.feeStructure);
            if (cleanFee === null) {
                return res.status(400).json({ success: false, message: 'Fee structure amounts must be non-negative numbers' });
            }
            updates.feeStructure = cleanFee;
        }

        const branch = await Branch.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        );
        if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
        res.json({ success: true, data: branch });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update branch' });
    }
};

// @desc  Delete branch (admin only)
const deleteBranch = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }
        const branch = await Branch.findById(req.params.id);
        if (!branch) return res.status(404).json({ success: false, message: 'Branch not found' });
        const studentCount = await Student.countDocuments({ branch: req.params.id, isActive: true });
        if (studentCount > 0) {
            return res.status(400).json({
                success: false,
                message: `Cannot delete: ${studentCount} active student(s) are assigned to this branch. Reassign or deactivate them first.`
            });
        }
        await Branch.findByIdAndUpdate(req.params.id, { isActive: false });
        res.json({ success: true, message: 'Branch deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete branch' });
    }
};

module.exports = { getAllBranches, getBranch, createBranch, updateBranch, deleteBranch };
