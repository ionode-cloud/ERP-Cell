const Fee = require('../models/Fee');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Alert = require('../models/Alert');
const { escapeRegex, isValidObjectId } = require('../utils/security');

const VALID_PAYMENT_METHODS = new Set(['Cash', 'Online', 'Cheque', 'Bank Transfer']);

// @desc  Get all fees (admin)
const getAllFees = async (req, res) => {
    try {
        const { branch, search } = req.query;
        const query = {};
        if (branch) {
            if (!isValidObjectId(branch)) {
                return res.status(400).json({ success: false, message: 'Invalid branch ID' });
            }
            query.branch = branch;
        }
        const searchRegex = typeof search === 'string' && search.trim()
            ? { name: { $regex: escapeRegex(search.trim()), $options: 'i' } }
            : {};

        const fees = await Fee.find(query)
            .populate({ path: 'student', match: searchRegex, select: 'name rollNo email' })
            .populate('branch', 'name code');
        const filtered = fees.filter(f => f.student !== null);
        res.json({ success: true, data: filtered });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve fees' });
    }
};

// @desc  Get single student's fee (admin: any, teacher: own branch only)
const getStudentFee = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.studentId)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            const student = await Student.findById(req.params.studentId).select('branch');
            if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
            if (!teacher || !teacher.branch.equals(student.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for student outside your branch' });
            }
        }

        const fee = await Fee.findOne({ student: req.params.studentId })
            .populate('student', 'name rollNo email branch')
            .populate('branch', 'name code feeStructure');
        if (!fee) return res.status(404).json({ success: false, message: 'Fee record not found' });
        res.json({ success: true, data: fee });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve fee record' });
    }
};

// @desc  Get logged-in student's fee
const getMyFee = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id });
        if (!student || student.isActive === false) return res.status(404).json({ success: false, message: 'Student not found' });
        const fee = await Fee.findOne({ student: student._id })
            .populate('student', 'name rollNo email')
            .populate('branch', 'name code feeStructure');
        if (!fee) return res.status(404).json({ success: false, message: 'Fee record not found' });
        res.json({ success: true, data: fee });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve your fee record' });
    }
};

// @desc  Record a payment for a single student (admin)
const addPayment = async (req, res) => {
    try {
        const { studentId, rollNo, amount, method, transactionId, remarks } = req.body;
        const parsedAmount = Number(amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10000000) {
            return res.status(400).json({ success: false, message: 'Payment amount must be a positive number' });
        }

        const safeMethod = method || 'Cash';
        if (!VALID_PAYMENT_METHODS.has(safeMethod)) {
            return res.status(400).json({ success: false, message: 'Invalid payment method' });
        }

        let targetStudentId = studentId;
        if (rollNo !== undefined && rollNo !== '') {
            if (typeof rollNo !== 'string') {
                return res.status(400).json({ success: false, message: 'Invalid roll number' });
            }
            const student = await Student.findOne({ rollNo: rollNo.trim() });
            if (!student) return res.status(404).json({ success: false, message: 'Student not found with this Roll No' });
            targetStudentId = student._id;
        } else if (!isValidObjectId(String(targetStudentId || ''))) {
            return res.status(400).json({ success: false, message: 'Valid studentId or rollNo is required' });
        }

        const fee = await Fee.findOne({ student: targetStudentId });
        if (!fee) return res.status(404).json({ success: false, message: 'Fee record not found for this student' });

        fee.payments.push({
            amount: parsedAmount,
            method: safeMethod,
            transactionId: typeof transactionId === 'string' ? transactionId.trim().slice(0, 100) : '',
            remarks: typeof remarks === 'string' ? remarks.trim().slice(0, 500) : ''
        });
        await fee.save();
        res.json({ success: true, data: fee, message: 'Payment recorded successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to record payment' });
    }
};

// @desc  Apply an additional fee to ALL students in a branch (admin)
// @route POST /api/fees/branch-add-fee
const addBranchFee = async (req, res) => {
    try {
        const { branchId, amount, remarks } = req.body;
        const parsedAmount = Number(amount);
        if (!isValidObjectId(String(branchId || '')) || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10000000) {
            return res.status(400).json({ success: false, message: 'Valid branchId and positive amount are required' });
        }

        const fees = await Fee.find({ branch: branchId });
        if (fees.length === 0) return res.status(404).json({ success: false, message: 'No fee records found for this branch' });

        const results = [];
        const cleanRemarks = typeof remarks === 'string' && remarks.trim()
            ? remarks.trim().slice(0, 500)
            : 'Additional branch fee';

        for (const fee of fees) {
            fee.totalAmount = (fee.totalAmount || 0) + parsedAmount;
            fee.charges.push({
                amount: parsedAmount,
                description: cleanRemarks,
                appliedBy: req.user?.name || 'Admin',
                date: new Date()
            });
            const saved = await fee.save();
            results.push(saved);
        }

        res.json({ success: true, message: `Additional fee of ₹${parsedAmount} applied to ${results.length} students`, data: results });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to apply branch fee' });
    }
};

// @desc  Send payment alert to unpaid/partial students (admin)
// @route POST /api/fees/send-alert
const sendPaymentAlert = async (req, res) => {
    try {
        const { branchId, studentId } = req.body;

        const query = {};
        if (branchId) {
            if (!isValidObjectId(String(branchId))) {
                return res.status(400).json({ success: false, message: 'Invalid branch ID' });
            }
            query.branch = branchId;
        }
        if (studentId) {
            if (!isValidObjectId(String(studentId))) {
                return res.status(400).json({ success: false, message: 'Invalid student ID' });
            }
            query.student = studentId;
        }

        const fees = await Fee.find(query).populate('student', 'name rollNo email');
        const unpaid = fees.filter(f => (f.dueAmount > 0) && f.student);

        const oneWeekFromNow = new Date();
        oneWeekFromNow.setDate(oneWeekFromNow.getDate() + 7);

        const alertPromises = unpaid.map(f => Alert.create({
            student: f.student._id,
            title: 'Fee Payment Pending',
            message: `Dear ${f.student.name}, your fee payment of ₹${f.dueAmount.toLocaleString()} is pending. Please clear it as soon as possible.`,
            type: 'fee',
            expiresAt: oneWeekFromNow
        }));

        await Promise.all(alertPromises);

        const alerted = unpaid.map(f => ({
            name: f.student.name,
            rollNo: f.student.rollNo,
            email: f.student.email,
            dueAmount: f.dueAmount,
            totalAmount: f.totalAmount
        }));

        res.json({
            success: true,
            message: `Alert sent to ${alerted.length} student(s). Message will be visible on their dashboard for 1 week.`,
            data: alerted
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to send payment alert' });
    }
};

// @desc  Get revenue summary (admin)
const getRevenueSummary = async (req, res) => {
    try {
        const fees = await Fee.find().populate('branch', 'name code');
        const totalRevenue = fees.reduce((sum, f) => sum + (f.paidAmount || 0), 0);
        const totalPending = fees.reduce((sum, f) => sum + ((f.totalAmount || 0) - (f.paidAmount || 0)), 0);
        const totalFees = fees.reduce((sum, f) => sum + (f.totalAmount || 0), 0);

        const monthMap = {};
        fees.forEach(f => {
            (f.payments || []).forEach(p => {
                const d = new Date(p.date || Date.now());
                const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
                if (!monthMap[key]) monthMap[key] = { month: label, amount: 0 };
                monthMap[key].amount += p.amount || 0;
            });
        });
        const monthly = Object.keys(monthMap).sort().map(k => monthMap[k]);

        const branchMap = {};
        fees.forEach(f => {
            const bId = f.branch?._id?.toString() || 'unknown';
            const bName = f.branch?.name || 'Unknown';
            if (!branchMap[bId]) branchMap[bId] = { name: bName, totalFees: 0, collected: 0, pending: 0 };
            branchMap[bId].totalFees += f.totalAmount || 0;
            branchMap[bId].collected += f.paidAmount || 0;
            branchMap[bId].pending += (f.totalAmount || 0) - (f.paidAmount || 0);
        });
        const byBranch = Object.values(branchMap);

        res.json({ success: true, totalRevenue, totalPending, totalFees, monthly, byBranch, totalStudents: fees.length });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve revenue summary' });
    }
};

// @desc  Get active alerts for logged-in student
const getMyAlerts = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id });
        if (!student || student.isActive === false) return res.status(404).json({ success: false, message: 'Student not found' });

        const alerts = await Alert.find({
            student: student._id,
            expiresAt: { $gte: new Date() }
        }).sort({ createdAt: -1 });

        res.json({ success: true, data: alerts });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve alerts' });
    }
};

module.exports = {
    getAllFees,
    getStudentFee,
    getMyFee,
    addPayment,
    addBranchFee,
    sendPaymentAlert,
    getRevenueSummary,
    getMyAlerts
};
