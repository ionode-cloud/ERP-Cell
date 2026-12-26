const Mark = require('../models/Mark');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const { isValidObjectId } = require('../utils/security');

const VALID_EXAM_TYPES = new Set(['Assignment', 'Mid-Term', 'Final', 'Quiz', 'Practical', 'Other']);
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function isWithinMarkEditWindow(mark) {
    const baseTime = mark?.createdAt || mark?.date;
    const baseMs = baseTime ? new Date(baseTime).getTime() : 0;
    return Boolean(baseMs && !Number.isNaN(baseMs) && (Date.now() - baseMs) <= TWENTY_FOUR_HOURS_MS);
}

// @desc  Record marks for a student (teacher: own branch only, admin: any)
// @route POST /api/marks
const recordMark = async (req, res) => {
    try {
        const { studentId, subject, examType, marks, maxMarks, date, remarks } = req.body;
        if (!isValidObjectId(String(studentId || '')) || typeof subject !== 'string' || !subject.trim()) {
            return res.status(400).json({ success: false, message: 'Valid studentId and subject are required' });
        }

        const safeExamType = examType || 'Other';
        if (!VALID_EXAM_TYPES.has(safeExamType)) {
            return res.status(400).json({ success: false, message: 'Invalid examType' });
        }

        const parsedMax = maxMarks !== undefined ? Number(maxMarks) : 100;
        const parsedMarks = Number(marks);
        if (!Number.isFinite(parsedMax) || parsedMax <= 0 || parsedMax > 1000) {
            return res.status(400).json({ success: false, message: 'maxMarks must be between 1 and 1000' });
        }
        if (!Number.isFinite(parsedMarks) || parsedMarks < 0 || parsedMarks > parsedMax) {
            return res.status(400).json({ success: false, message: 'marks must be a valid number within allowed range' });
        }

        let teacher = null;
        if (req.user.role === 'teacher') {
            teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch');
            if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const student = await Student.findById(studentId).select('_id branch semester academicYear isActive');
        if (!student || !student.isActive) return res.status(404).json({ success: false, message: 'Student not found' });

        if (teacher && !teacher.branch.equals(student.branch)) {
            return res.status(403).json({ success: false, message: 'Access denied for student outside your branch' });
        }

        const parsedDate = date ? new Date(date) : new Date();
        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date' });
        }

        const mark = await Mark.create({
            student: student._id,
            branch: student.branch,
            subject: subject.trim().slice(0, 120),
            examType: safeExamType,
            marks: parsedMarks,
            maxMarks: parsedMax,
            semester: student.semester,
            academicYear: student.academicYear || '',
            date: parsedDate,
            remarks: typeof remarks === 'string' ? remarks.trim().slice(0, 500) : '',
            markedBy: teacher?._id
        });

        res.status(201).json({ success: true, data: mark });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to record mark' });
    }
};

// @desc  Record marks for multiple students at once (teacher: own branch only, admin: any)
// @route POST /api/marks/bulk
const recordMarksBulk = async (req, res) => {
    try {
        const { records, subject, examType, maxMarks, date } = req.body;
        if (!Array.isArray(records) || records.length === 0 || records.length > 500) {
            return res.status(400).json({ success: false, message: 'records must be a non-empty array' });
        }
        if (typeof subject !== 'string' || !subject.trim()) {
            return res.status(400).json({ success: false, message: 'Subject is required' });
        }

        const safeExamType = examType || 'Other';
        if (!VALID_EXAM_TYPES.has(safeExamType)) {
            return res.status(400).json({ success: false, message: 'Invalid examType' });
        }

        const parsedMax = maxMarks !== undefined ? Number(maxMarks) : 100;
        if (!Number.isFinite(parsedMax) || parsedMax <= 0 || parsedMax > 1000) {
            return res.status(400).json({ success: false, message: 'Invalid maxMarks' });
        }

        const parsedDate = date ? new Date(date) : new Date();
        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date' });
        }

        let teacher = null;
        if (req.user.role === 'teacher') {
            teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch');
            if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const studentIds = [];
        for (const r of records) {
            if (!r || !isValidObjectId(String(r.studentId || ''))) {
                return res.status(400).json({ success: false, message: 'Invalid studentId in records' });
            }
            const m = Number(r.marks);
            if (!Number.isFinite(m) || m < 0 || m > parsedMax) {
                return res.status(400).json({ success: false, message: 'Invalid marks value in records' });
            }
            studentIds.push(r.studentId);
        }

        const students = await Student.find({ _id: { $in: studentIds }, isActive: true }).select('_id branch semester academicYear');
        const studentMap = new Map(students.map(s => [s._id.toString(), s]));
        for (const sid of studentIds) {
            const stu = studentMap.get(String(sid));
            if (!stu) return res.status(404).json({ success: false, message: 'One or more students not found' });
            if (teacher && !teacher.branch.equals(stu.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for student outside your branch' });
            }
        }

        const cleanSubject = subject.trim().slice(0, 120);
        const existingDocs = await Mark.find({
            student: { $in: studentIds },
            subject: cleanSubject,
            examType: safeExamType,
            date: parsedDate
        }).select('_id createdAt date quiz');
        if (existingDocs.some((d) => d.quiz)) {
            return res.status(400).json({ success: false, message: 'Online quiz marks cannot be overwritten via bulk marks entry' });
        }
        if (teacher && existingDocs.some((d) => !isWithinMarkEditWindow(d))) {
            return res.status(403).json({ success: false, message: 'Marks history can only be edited within 24 hours of submission' });
        }

        const results = await Promise.all(records.map(async (r) => {
            const stu = studentMap.get(String(r.studentId));
            return Mark.findOneAndUpdate(
                { student: stu._id, subject: cleanSubject, examType: safeExamType, date: parsedDate },
                {
                    student: stu._id,
                    branch: stu.branch,
                    subject: cleanSubject,
                    examType: safeExamType,
                    marks: Number(r.marks),
                    maxMarks: parsedMax,
                    semester: stu.semester,
                    academicYear: stu.academicYear || '',
                    date: parsedDate,
                    remarks: typeof r.remarks === 'string' ? r.remarks.trim().slice(0, 500) : '',
                    markedBy: teacher?._id
                },
                { upsert: true, new: true, runValidators: true }
            );
        }));

        res.json({ success: true, message: `Marks recorded for ${results.filter(Boolean).length} students`, data: results.filter(Boolean) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to record marks' });
    }
};

// @desc  Get marks for a branch (teacher: own branch only, admin: any)
// @route GET /api/marks/branch/:branchId
const getBranchMarks = async (req, res) => {
    try {
        const { branchId } = req.params;
        if (!isValidObjectId(branchId)) {
            return res.status(400).json({ success: false, message: 'Invalid branch ID' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!teacher || !teacher.branch.equals(branchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
        }

        const { subject, examType } = req.query;
        const query = { branch: branchId };
        if (typeof subject === 'string' && subject.trim()) query.subject = subject.trim();
        if (typeof examType === 'string' && VALID_EXAM_TYPES.has(examType)) query.examType = examType;

        const marks = await Mark.find(query)
            .populate('student', 'name rollNo semester')
            .sort({ date: -1 });
        const enriched = marks.map((m) => {
            const obj = typeof m.toObject === 'function' ? m.toObject() : { ...m };
            const baseTime = obj.createdAt || obj.date;
            const baseMs = baseTime ? new Date(baseTime).getTime() : 0;
            const canEdit = req.user.role !== 'teacher' || isWithinMarkEditWindow(obj);
            return {
                ...obj,
                canEdit,
                editExpiresAt: baseMs && !Number.isNaN(baseMs) ? new Date(baseMs + TWENTY_FOUR_HOURS_MS).toISOString() : null
            };
        });
        res.json({ success: true, data: enriched });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve branch marks' });
    }
};

// @desc  Get marks for logged-in student
// @route GET /api/marks/me
const getMyMarks = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id });
        if (!student || student.isActive === false) return res.status(404).json({ success: false, message: 'Student not found' });
        const marks = await Mark.find({ student: student._id }).sort({ date: -1 });
        const enriched = marks.map((m) => {
            const obj = typeof m.toObject === 'function' ? m.toObject() : { ...m };
            return {
                ...obj,
                semester: obj.semester ?? student.semester,
                academicYear: obj.academicYear || student.academicYear || ''
            };
        });
        res.json({ success: true, data: enriched });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve your marks' });
    }
};

// @desc  Update an existing mark record (teacher: own branch only, admin: any; blocks quiz-linked marks)
// @route PUT /api/marks/:id
const updateMark = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid mark ID' });
        }

        const existing = await Mark.findById(req.params.id);
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Mark record not found' });
        }
        if (existing.quiz) {
            return res.status(400).json({ success: false, message: 'Online quiz marks cannot be manually edited here' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!teacher || !teacher.branch.equals(existing.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for mark outside your branch' });
            }
            if (!isWithinMarkEditWindow(existing)) {
                return res.status(403).json({
                    success: false,
                    message: 'Marks history can only be edited within 24 hours of submission'
                });
            }
        }

        const { marks, maxMarks, examType, subject, date, remarks } = req.body;
        const updates = {};

        const nextMax = maxMarks !== undefined ? Number(maxMarks) : existing.maxMarks;
        if (!Number.isFinite(nextMax) || nextMax <= 0 || nextMax > 1000) {
            return res.status(400).json({ success: false, message: 'maxMarks must be between 1 and 1000' });
        }
        if (maxMarks !== undefined) updates.maxMarks = nextMax;

        const nextMarks = marks !== undefined ? Number(marks) : existing.marks;
        if (!Number.isFinite(nextMarks) || nextMarks < 0 || nextMarks > nextMax) {
            return res.status(400).json({ success: false, message: `marks must be between 0 and ${nextMax}` });
        }
        if (marks !== undefined) updates.marks = nextMarks;

        if (examType !== undefined) {
            if (!VALID_EXAM_TYPES.has(examType)) {
                return res.status(400).json({ success: false, message: 'Invalid examType' });
            }
            updates.examType = examType;
        }
        if (subject !== undefined) {
            if (typeof subject !== 'string' || !subject.trim()) {
                return res.status(400).json({ success: false, message: 'Subject cannot be empty' });
            }
            updates.subject = subject.trim().slice(0, 120);
        }
        if (date !== undefined) {
            const parsedDate = new Date(date);
            if (Number.isNaN(parsedDate.getTime())) {
                return res.status(400).json({ success: false, message: 'Invalid date' });
            }
            updates.date = parsedDate;
        }
        if (remarks !== undefined) {
            updates.remarks = typeof remarks === 'string' ? remarks.trim().slice(0, 500) : '';
        }

        const updated = await Mark.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        ).populate('student', 'name rollNo semester');

        res.json({ success: true, data: updated, message: 'Mark updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update mark record' });
    }
};

// @desc  Delete a mark record (teacher: own branch only, admin: any; blocks quiz-linked marks)
// @route DELETE /api/marks/:id
const deleteMark = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid mark ID' });
        }

        const existing = await Mark.findById(req.params.id);
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Mark record not found' });
        }
        if (existing.quiz) {
            return res.status(400).json({ success: false, message: 'Online quiz marks cannot be deleted directly' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('branch');
            if (!teacher || !teacher.branch.equals(existing.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for mark outside your branch' });
            }
            if (!isWithinMarkEditWindow(existing)) {
                return res.status(403).json({
                    success: false,
                    message: 'Marks history can only be deleted within 24 hours of submission'
                });
            }
        }

        await Mark.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Mark record deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete mark record' });
    }
};

module.exports = { recordMark, recordMarksBulk, getBranchMarks, getMyMarks, updateMark, deleteMark };
