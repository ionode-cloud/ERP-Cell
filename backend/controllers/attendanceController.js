const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { isValidObjectId } = require('../utils/security');

const VALID_STATUSES = new Set(['Present', 'Absent', 'Late']);

async function getTeacherForUser(userId) {
    return Teacher.findOne({ userId, isActive: true }).select('branch');
}

function buildAttendanceSummary(records) {
    const total = records.length;
    const present = records.filter(r => r.status === 'Present').length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;

    const subjectMap = {};
    records.forEach(r => {
        if (!subjectMap[r.subject]) subjectMap[r.subject] = { total: 0, present: 0 };
        subjectMap[r.subject].total++;
        if (r.status === 'Present') subjectMap[r.subject].present++;
    });
    const bySubject = Object.entries(subjectMap).map(([subject, data]) => ({
        subject,
        total: data.total,
        present: data.present,
        percentage: Math.round((data.present / data.total) * 100)
    }));

    return { records, total, present, percentage, bySubject };
}

// @desc  Mark attendance for multiple students
// @route POST /api/attendance/mark
const markAttendance = async (req, res) => {
    try {
        const { records, subject, date, startTime, endTime } = req.body;
        if (!Array.isArray(records) || records.length === 0 || records.length > 500) {
            return res.status(400).json({ success: false, message: 'records must be a non-empty array (max 500)' });
        }
        if (typeof subject !== 'string' || !subject.trim()) {
            return res.status(400).json({ success: false, message: 'Subject is required' });
        }
        const attendanceDate = new Date(date);
        if (!date || Number.isNaN(attendanceDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Valid date is required' });
        }

        let teacher = null;
        if (req.user.role === 'teacher') {
            teacher = await getTeacherForUser(req.user._id);
            if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        // Validate every record and enforce branch ownership
        const studentIds = [];
        for (const r of records) {
            if (!r || !isValidObjectId(String(r.studentId || ''))) {
                return res.status(400).json({ success: false, message: 'Invalid studentId in records' });
            }
            if (!VALID_STATUSES.has(r.status)) {
                return res.status(400).json({ success: false, message: 'Invalid attendance status' });
            }
            if (r.marks !== undefined && r.marks !== null) {
                const m = Number(r.marks);
                if (!Number.isFinite(m) || m < 0 || m > 100) {
                    return res.status(400).json({ success: false, message: 'Marks must be between 0 and 100' });
                }
            }
            studentIds.push(r.studentId);
        }

        const students = await Student.find({ _id: { $in: studentIds }, isActive: true }).select('_id branch');
        const studentMap = new Map(students.map(s => [s._id.toString(), s]));

        for (const sid of studentIds) {
            const stu = studentMap.get(String(sid));
            if (!stu) {
                return res.status(404).json({ success: false, message: 'One or more students not found' });
            }
            if (teacher && !teacher.branch.equals(stu.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for students outside your branch' });
            }
        }

        const cleanSubject = subject.trim().slice(0, 120);
        const cleanStart = typeof startTime === 'string' ? startTime.trim().slice(0, 30) : '';
        const cleanEnd = typeof endTime === 'string' ? endTime.trim().slice(0, 30) : '';

        const results = await Promise.all(records.map(async (r) => {
            const stu = studentMap.get(String(r.studentId));
            return Attendance.findOneAndUpdate(
                { student: stu._id, subject: cleanSubject, date: attendanceDate },
                {
                    student: stu._id,
                    subject: cleanSubject,
                    date: attendanceDate,
                    startTime: cleanStart,
                    endTime: cleanEnd,
                    status: r.status,
                    branch: stu.branch,
                    marks: r.marks !== undefined && r.marks !== null ? Number(r.marks) : null,
                    markedBy: teacher?._id
                },
                { upsert: true, new: true, runValidators: true }
            );
        }));

        res.json({ success: true, message: `Attendance marked for ${results.length} students`, data: results });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to mark attendance' });
    }
};

// @desc  Get attendance for a student (admin: any, teacher: own branch only)
// @route GET /api/attendance/student/:studentId
const getStudentAttendance = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.studentId)) {
            return res.status(400).json({ success: false, message: 'Invalid student ID' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await getTeacherForUser(req.user._id);
            const student = await Student.findById(req.params.studentId).select('branch');
            if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
            if (!teacher || !teacher.branch.equals(student.branch)) {
                return res.status(403).json({ success: false, message: 'Access denied for student outside your branch' });
            }
        }

        const records = await Attendance.find({ student: req.params.studentId }).sort({ date: -1 });
        res.json({ success: true, data: buildAttendanceSummary(records) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve student attendance' });
    }
};

// @desc  Get logged-in student's own attendance
// @route GET /api/attendance/me
const getMyAttendance = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id });
        if (!student || student.isActive === false) return res.status(404).json({ success: false, message: 'Student not found' });

        const records = await Attendance.find({ student: student._id }).sort({ date: -1 });
        res.json({ success: true, data: buildAttendanceSummary(records) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve your attendance' });
    }
};

// @desc  Get attendance for a branch/subject (admin: any, teacher: own branch only)
// @route GET /api/attendance/branch/:branchId
const getBranchAttendance = async (req, res) => {
    try {
        const { branchId } = req.params;
        if (!isValidObjectId(branchId)) {
            return res.status(400).json({ success: false, message: 'Invalid branchId' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await getTeacherForUser(req.user._id);
            if (!teacher || !teacher.branch.equals(branchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
        }

        const { subject, date } = req.query;
        const query = { branch: branchId };
        if (typeof subject === 'string' && subject.trim()) query.subject = subject.trim();
        if (date) {
            const parsed = new Date(date);
            if (Number.isNaN(parsed.getTime())) {
                return res.status(400).json({ success: false, message: 'Invalid date filter' });
            }
            query.date = parsed;
        }
        const records = await Attendance.find(query).populate('student', 'name rollNo').sort({ date: -1 });
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve branch attendance' });
    }
};

// @desc  Delete a whole class session (teacher: own branch only, admin: any)
// @route DELETE /api/attendance/session
const deleteSession = async (req, res) => {
    try {
        const { subject, date, branchId } = req.body;
        if (typeof subject !== 'string' || !subject.trim() || !date || !isValidObjectId(String(branchId || ''))) {
            return res.status(400).json({ success: false, message: 'Valid subject, date, and branchId are required' });
        }
        const parsedDate = new Date(date);
        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await getTeacherForUser(req.user._id);
            if (!teacher || !teacher.branch.equals(branchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
        }

        const result = await Attendance.deleteMany({
            subject: subject.trim(),
            branch: branchId,
            date: parsedDate
        });
        res.json({ success: true, message: `Deleted ${result.deletedCount} attendance records` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete session' });
    }
};

// @desc  Update attendance records for a session (teacher: own branch only, admin: any)
// @route PUT /api/attendance/session
const updateSession = async (req, res) => {
    try {
        const { subject, date, branchId, records } = req.body;
        if (typeof subject !== 'string' || !subject.trim() || !date || !isValidObjectId(String(branchId || '')) || !Array.isArray(records) || records.length === 0) {
            return res.status(400).json({ success: false, message: 'Valid subject, date, branchId, and records are required' });
        }
        const attendanceDate = new Date(date);
        if (Number.isNaN(attendanceDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date' });
        }

        if (req.user.role === 'teacher') {
            const teacher = await getTeacherForUser(req.user._id);
            if (!teacher || !teacher.branch.equals(branchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
        }

        for (const r of records) {
            if (!r || !isValidObjectId(String(r.studentId || '')) || !VALID_STATUSES.has(r.status)) {
                return res.status(400).json({ success: false, message: 'Invalid studentId or status in records' });
            }
        }

        const results = await Promise.all(records.map(r =>
            Attendance.findOneAndUpdate(
                { student: r.studentId, subject: subject.trim(), date: attendanceDate, branch: branchId },
                { status: r.status },
                { new: true, runValidators: true }
            )
        ));
        res.json({ success: true, message: 'Session updated', data: results.filter(Boolean) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update session' });
    }
};

module.exports = {
    markAttendance,
    getStudentAttendance,
    getMyAttendance,
    getBranchAttendance,
    deleteSession,
    updateSession
};
