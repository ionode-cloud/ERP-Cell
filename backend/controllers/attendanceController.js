const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Timetable = require('../models/Timetable');
const { isValidObjectId } = require('../utils/security');
const {
    getKolkataNow,
    parseTimeMinutes,
    computeClassStatus,
    isStudentInTimetableClass,
    getNextScheduledDateStr
} = require('../utils/timetableSchedule');

const VALID_STATUSES = new Set(['Present', 'Absent', 'Late']);
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

async function runWithOptionalTransaction(work) {
    if (mongoose.connection?.readyState !== 1) {
        return await work(null);
    }
    let session = null;
    try {
        session = await mongoose.startSession();
        let out;
        await session.withTransaction(async () => {
            out = await work(session);
        });
        return out;
    } catch (err) {
        const msg = String(err?.message || '');
        if (
            msg.includes('Transaction numbers are only allowed on a replica set') ||
            msg.includes('startSession') ||
            err?.code === 20
        ) {
            return await work(null);
        }
        throw err;
    } finally {
        if (session) {
            await session.endSession().catch(() => {});
        }
    }
}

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
        const records = await Attendance.find(query)
            .populate('student', 'name rollNo')
            .populate('branch', 'name code')
            .sort({ date: -1 });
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
            const existing = await Attendance.find({ subject: subject.trim(), branch: branchId, date: parsedDate })
                .select('_id markedBy createdAt date');
            if (existing.length > 0) {
                const unauthorized = existing.some(r => r.markedBy && String(r.markedBy) !== String(teacher._id));
                if (unauthorized) {
                    return res.status(403).json({ success: false, message: 'You can only delete sessions submitted by yourself' });
                }
                const timestamps = existing.map(r => new Date(r.createdAt || r.date).getTime()).filter(t => !Number.isNaN(t));
                const earliestMs = timestamps.length > 0 ? Math.min(...timestamps) : 0;
                if (!earliestMs || (Date.now() - earliestMs) > TWENTY_FOUR_HOURS_MS) {
                    return res.status(403).json({ success: false, message: 'Attendance can only be deleted within 24 hours of submission' });
                }
            }
        }

        const result = await Attendance.deleteMany({
            subject: subject.trim(),
            branch: branchId,
            date: parsedDate
        });
        console.info('[Attendance Audit]', JSON.stringify({
            action: 'deleteSession',
            byUserId: req.user._id,
            role: req.user.role,
            branchId,
            subject: subject.trim(),
            date: parsedDate.toISOString().slice(0, 10),
            deletedCount: result.deletedCount
        }));
        res.json({ success: true, message: `Deleted ${result.deletedCount} attendance records` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete session' });
    }
};

// @desc  Update attendance records for a session (teacher: own session within 24 hours, admin: any)
// @route PUT /api/attendance/session
const updateSession = async (req, res) => {
    try {
        const { subject, date, branchId, timetableId, records } = req.body;
        if (typeof subject !== 'string' || !subject.trim() || !date || !isValidObjectId(String(branchId || '')) || !Array.isArray(records) || records.length === 0) {
            return res.status(400).json({ success: false, message: 'Valid subject, date, branchId, and records are required' });
        }
        if (timetableId && !isValidObjectId(String(timetableId))) {
            return res.status(400).json({ success: false, message: 'Invalid timetableId' });
        }
        const attendanceDate = new Date(date);
        if (Number.isNaN(attendanceDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid date' });
        }

        let teacher = null;
        if (req.user.role === 'teacher') {
            teacher = await getTeacherForUser(req.user._id);
            if (!teacher || !teacher.branch.equals(branchId)) {
                return res.status(403).json({ success: false, message: 'Access denied for requested branch' });
            }
        }

        for (const r of records) {
            if (!r || !isValidObjectId(String(r.studentId || '')) || !VALID_STATUSES.has(r.status)) {
                return res.status(400).json({ success: false, message: 'Invalid studentId or status in records' });
            }
        }

        const sessionFilter = timetableId
            ? { timetable: timetableId, date: attendanceDate, branch: branchId }
            : { subject: subject.trim(), date: attendanceDate, branch: branchId };

        const existingRecords = await Attendance.find(sessionFilter).select('_id markedBy createdAt date');
        if (existingRecords.length === 0) {
            return res.status(404).json({ success: false, message: 'Attendance session not found' });
        }

        if (teacher) {
            const unauthorized = existingRecords.some(r => r.markedBy && String(r.markedBy) !== String(teacher._id));
            if (unauthorized) {
                return res.status(403).json({ success: false, message: 'You can only modify attendance submitted by yourself' });
            }
            const timestamps = existingRecords.map(r => new Date(r.createdAt || r.date).getTime()).filter(t => !Number.isNaN(t));
            const earliestMs = timestamps.length > 0 ? Math.min(...timestamps) : 0;
            if (!earliestMs || (Date.now() - earliestMs) > TWENTY_FOUR_HOURS_MS) {
                return res.status(403).json({
                    success: false,
                    message: 'Attendance history can only be modified within 24 hours of submission'
                });
            }
        }

        const results = await Promise.all(records.map(r =>
            Attendance.findOneAndUpdate(
                { ...sessionFilter, student: r.studentId },
                { status: r.status },
                { new: true, runValidators: true }
            )
        ));
        console.info('[Attendance Audit]', JSON.stringify({
            action: 'updateSession',
            byUserId: req.user._id,
            role: req.user.role,
            branchId,
            timetableId: timetableId || null,
            subject: subject.trim(),
            date: attendanceDate.toISOString().slice(0, 10),
            updatedCount: results.filter(Boolean).length
        }));
        res.json({ success: true, message: 'Attendance updated successfully', data: results.filter(Boolean) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update session' });
    }
};

function resolveScheduledOccurrence(entry, kolkataNow) {
    const startMins = parseTimeMinutes(entry.startTime);
    const endMins = parseTimeMinutes(entry.endTime);
    const crossesMidnight = startMins !== null && endMins !== null && endMins <= startMins;

    if (entry.dayOfWeek === kolkataNow.weekday) {
        return {
            isToday: true,
            crossesFromYesterday: false,
            scheduledDateStr: kolkataNow.dateStr,
            scheduledDate: kolkataNow.classDate
        };
    }

    if (crossesMidnight && entry.dayOfWeek === kolkataNow.prevWeekday && kolkataNow.minutesOfDay < (endMins ?? 0) + 60) {
        return {
            isToday: false,
            crossesFromYesterday: true,
            scheduledDateStr: kolkataNow.prevDateStr,
            scheduledDate: kolkataNow.prevClassDate
        };
    }

    return null;
}

async function hasSubmittedAttendanceForClass(ttEntry, classDate, eligibleStudentIds) {
    const byTimetable = await Attendance.findOne({ timetable: ttEntry._id, date: classDate }).select('_id');
    if (byTimetable) return true;

    if (eligibleStudentIds.length > 0) {
        const byRosterSubject = await Attendance.findOne({
            student: { $in: eligibleStudentIds },
            subject: ttEntry.subject,
            date: classDate
        }).select('_id');
        if (byRosterSubject) return true;
    }
    return false;
}

// @desc  Get timetable-assigned classes for the logged-in teacher (Asia/Kolkata schedule)
// @route GET /api/attendance/teacher/classes
const getTeacherClasses = async (req, res) => {
    try {
        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch name employeeId');
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const kolkataNow = getKolkataNow();
        const rawEntries = await Timetable.find({ teacher: teacher._id, isActive: true })
            .populate('branch', 'name code')
            .sort({ startTime: 1 });

        const academicEntries = rawEntries.filter((e) => e.entryType === 'class' || e.entryType === 'lab');
        const branchIds = [...new Set(academicEntries.map((e) => String(e.branch?._id || e.branch)).filter(Boolean))];
        const allBranchStudents = branchIds.length > 0
            ? await Student.find({ branch: { $in: branchIds }, isActive: true })
                .populate('branch', 'name code')
                .select('name rollNo admissionNo branch semester className section academicYear isActive')
            : [];

        const activeClasses = [];
        const submittedToday = [];
        const upcomingWeekClasses = [];

        for (const entry of academicEntries) {
            const roster = allBranchStudents.filter((s) => isStudentInTimetableClass(s, entry));
            const rosterIds = roster.map((s) => s._id);
            const occurrence = resolveScheduledOccurrence(entry, kolkataNow);

            if (occurrence) {
                const isSubmitted = await hasSubmittedAttendanceForClass(entry, occurrence.scheduledDate, rosterIds);
                const status = computeClassStatus({
                    startTime: entry.startTime,
                    endTime: entry.endTime,
                    nowMinutes: kolkataNow.minutesOfDay,
                    isSubmitted,
                    isToday: occurrence.isToday,
                    crossesFromYesterday: occurrence.crossesFromYesterday
                });

                const card = {
                    _id: entry._id,
                    timetableId: entry._id,
                    subject: entry.subject,
                    entryType: entry.entryType || 'class',
                    branch: entry.branch,
                    semester: entry.semester,
                    className: entry.className || 'ALL',
                    section: entry.section || 'ALL',
                    academicYear: entry.academicYear || '',
                    roomNumber: entry.roomNumber || '',
                    dayOfWeek: entry.dayOfWeek,
                    scheduledDate: occurrence.scheduledDateStr,
                    startTime: entry.startTime,
                    endTime: entry.endTime,
                    totalStudents: roster.length,
                    attendanceSubmitted: isSubmitted,
                    status
                };

                if (isSubmitted) {
                    submittedToday.push(card);
                } else {
                    activeClasses.push(card);
                }
            } else {
                upcomingWeekClasses.push({
                    _id: entry._id,
                    timetableId: entry._id,
                    subject: entry.subject,
                    entryType: entry.entryType || 'class',
                    branch: entry.branch,
                    semester: entry.semester,
                    className: entry.className || 'ALL',
                    section: entry.section || 'ALL',
                    academicYear: entry.academicYear || '',
                    roomNumber: entry.roomNumber || '',
                    dayOfWeek: entry.dayOfWeek,
                    scheduledDate: getNextScheduledDateStr(entry.dayOfWeek, kolkataNow),
                    startTime: entry.startTime,
                    endTime: entry.endTime,
                    totalStudents: roster.length,
                    attendanceSubmitted: false,
                    status: 'Upcoming'
                });
            }
        }

        res.json({
            success: true,
            data: {
                timezone: 'Asia/Kolkata',
                todayDay: kolkataNow.weekday,
                todayDate: kolkataNow.dateStr,
                currentTime: kolkataNow.timeStr,
                activeClasses,
                submittedToday,
                upcomingWeekClasses
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load assigned timetable classes' });
    }
};

// @desc  Get verified eligible students and attendance status for a teacher's timetable class
// @route GET /api/attendance/teacher/classes/:timetableId/students
const getTimetableClassStudents = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.timetableId)) {
            return res.status(400).json({ success: false, message: 'Invalid timetable ID' });
        }

        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch name');
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const ttEntry = await Timetable.findById(req.params.timetableId).populate('branch', 'name code');
        if (!ttEntry || !ttEntry.isActive) {
            return res.status(404).json({ success: false, message: 'Timetable class not found' });
        }
        if (String(ttEntry.teacher) !== String(teacher._id)) {
            return res.status(403).json({ success: false, message: 'Access denied: class is assigned to another teacher' });
        }

        const kolkataNow = getKolkataNow();
        const occurrence = resolveScheduledOccurrence(ttEntry, kolkataNow);
        const targetDate = occurrence ? occurrence.scheduledDate : kolkataNow.classDate;
        const targetDateStr = occurrence ? occurrence.scheduledDateStr : getNextScheduledDateStr(ttEntry.dayOfWeek, kolkataNow);

        const branchId = ttEntry.branch?._id || ttEntry.branch;
        const branchStudents = await Student.find({ branch: branchId, isActive: true })
            .populate('branch', 'name code')
            .select('name rollNo admissionNo branch semester className section academicYear isActive')
            .sort({ rollNo: 1 });

        const students = branchStudents.filter((s) => isStudentInTimetableClass(s, ttEntry));
        const studentIds = students.map((s) => s._id);

        const isSubmitted = occurrence
            ? await hasSubmittedAttendanceForClass(ttEntry, targetDate, studentIds)
            : false;

        const status = computeClassStatus({
            startTime: ttEntry.startTime,
            endTime: ttEntry.endTime,
            nowMinutes: kolkataNow.minutesOfDay,
            isSubmitted,
            isToday: Boolean(occurrence?.isToday),
            crossesFromYesterday: Boolean(occurrence?.crossesFromYesterday)
        });

        let existingRecords = [];
        if (isSubmitted) {
            existingRecords = await Attendance.find({
                date: targetDate,
                $or: [
                    { timetable: ttEntry._id },
                    { student: { $in: studentIds }, subject: ttEntry.subject }
                ]
            }).select('student status');
        }

        res.json({
            success: true,
            data: {
                timezone: 'Asia/Kolkata',
                scheduledDate: targetDateStr,
                isScheduledToday: Boolean(occurrence),
                status,
                alreadySubmitted: isSubmitted,
                timetable: {
                    _id: ttEntry._id,
                    subject: ttEntry.subject,
                    entryType: ttEntry.entryType,
                    branch: ttEntry.branch,
                    semester: ttEntry.semester,
                    className: ttEntry.className,
                    section: ttEntry.section,
                    academicYear: ttEntry.academicYear,
                    dayOfWeek: ttEntry.dayOfWeek,
                    startTime: ttEntry.startTime,
                    endTime: ttEntry.endTime,
                    roomNumber: ttEntry.roomNumber
                },
                students,
                existingRecords
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve students for this class' });
    }
};

// @desc  Submit attendance for a scheduled timetable class (transactional, duplicate-safe)
// @route POST /api/attendance/teacher/classes/:timetableId/submit
const submitTimetableAttendance = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.timetableId)) {
            return res.status(400).json({ success: false, message: 'Invalid timetable ID' });
        }

        const { records } = req.body;
        if (!Array.isArray(records) || records.length === 0 || records.length > 500) {
            return res.status(400).json({ success: false, message: 'Attendance records must be a non-empty array' });
        }

        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch name');
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const ttEntry = await Timetable.findById(req.params.timetableId);
        if (!ttEntry || !ttEntry.isActive) {
            return res.status(404).json({ success: false, message: 'Timetable class not found or inactive' });
        }
        if (String(ttEntry.teacher) !== String(teacher._id)) {
            return res.status(403).json({ success: false, message: 'Access denied: class is assigned to another teacher' });
        }
        if (ttEntry.entryType !== 'class' && ttEntry.entryType !== 'lab') {
            return res.status(400).json({ success: false, message: 'Attendance can only be submitted for classes and labs' });
        }

        const kolkataNow = getKolkataNow();
        const occurrence = resolveScheduledOccurrence(ttEntry, kolkataNow);
        if (!occurrence) {
            return res.status(400).json({
                success: false,
                message: `Attendance can only be submitted on the scheduled day (${ttEntry.dayOfWeek})`
            });
        }

        const startMins = parseTimeMinutes(ttEntry.startTime);
        if (occurrence.isToday && startMins !== null && kolkataNow.minutesOfDay < startMins) {
            return res.status(400).json({
                success: false,
                message: `Class has not started yet. Attendance opens at ${ttEntry.startTime} IST.`
            });
        }

        const branchStudents = await Student.find({ branch: ttEntry.branch, isActive: true })
            .select('_id name rollNo branch semester className section academicYear isActive');
        const eligibleStudents = branchStudents.filter((s) => isStudentInTimetableClass(s, ttEntry));
        if (eligibleStudents.length === 0) {
            return res.status(400).json({ success: false, message: 'No active students are enrolled in this class' });
        }

        const eligibleMap = new Map(eligibleStudents.map((s) => [String(s._id), s]));
        const statusByStudent = new Map();
        for (const item of records) {
            if (!item || !isValidObjectId(String(item.studentId || ''))) {
                return res.status(400).json({ success: false, message: 'Invalid studentId in attendance records' });
            }
            if (!VALID_STATUSES.has(item.status)) {
                return res.status(400).json({ success: false, message: 'Invalid attendance status (use Present, Absent, or Late)' });
            }
            const sid = String(item.studentId);
            if (!eligibleMap.has(sid)) {
                return res.status(403).json({ success: false, message: 'One or more students do not belong to this timetable class' });
            }
            statusByStudent.set(sid, item.status);
        }

        if (statusByStudent.size !== eligibleStudents.length) {
            return res.status(400).json({
                success: false,
                message: 'Attendance must be marked for every student in this class before submitting'
            });
        }

        const eligibleIds = eligibleStudents.map((s) => s._id);
        const alreadySubmitted = await hasSubmittedAttendanceForClass(ttEntry, occurrence.scheduledDate, eligibleIds);
        if (alreadySubmitted) {
            return res.status(409).json({
                success: false,
                message: 'Attendance has already been submitted for this class session today'
            });
        }

        let createdRecords = [];
        try {
            createdRecords = await runWithOptionalTransaction(async (session) => {
                const docsToInsert = eligibleStudents.map((stu) => ({
                    student: stu._id,
                    branch: ttEntry.branch,
                    semester: stu.semester || ttEntry.semester || null,
                    academicYear: ttEntry.academicYear || stu.academicYear || '',
                    timetable: ttEntry._id,
                    subject: ttEntry.subject,
                    date: occurrence.scheduledDate,
                    startTime: ttEntry.startTime,
                    endTime: ttEntry.endTime,
                    status: statusByStudent.get(String(stu._id)),
                    markedBy: teacher._id
                }));

                if (typeof Attendance.insertMany === 'function') {
                    return await Attendance.insertMany(docsToInsert, session ? { session } : {});
                }
                const saved = [];
                for (const d of docsToInsert) {
                    saved.push(await Attendance.create(d));
                }
                return saved;
            });
        } catch (err) {
            if (err?.code === 11000) {
                return res.status(409).json({
                    success: false,
                    message: 'Duplicate attendance blocked: this class session was already submitted'
                });
            }
            throw err;
        }

        const presentCount = createdRecords.filter((r) => r.status === 'Present').length;
        const absentCount = createdRecords.filter((r) => r.status === 'Absent').length;
        const lateCount = createdRecords.filter((r) => r.status === 'Late').length;
        const totalCount = createdRecords.length;

        res.status(201).json({
            success: true,
            message: `Attendance submitted for ${ttEntry.subject} (${totalCount} students)`,
            data: {
                scheduledDate: occurrence.scheduledDateStr,
                status: computeClassStatus({
                    startTime: ttEntry.startTime,
                    endTime: ttEntry.endTime,
                    nowMinutes: kolkataNow.minutesOfDay,
                    isSubmitted: true,
                    isToday: occurrence.isToday,
                    crossesFromYesterday: occurrence.crossesFromYesterday
                }),
                summary: {
                    total: totalCount,
                    present: presentCount,
                    absent: absentCount,
                    late: lateCount,
                    percentage: totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0
                },
                records: createdRecords
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to submit attendance' });
    }
};

// @desc  Get read-only submitted attendance history grouped by class session for logged-in teacher
// @route GET /api/attendance/teacher/history
const getTeacherAttendanceHistory = async (req, res) => {
    try {
        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch');
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }

        const records = await Attendance.find({ markedBy: teacher._id })
            .populate('student', 'name rollNo semester')
            .populate('branch', 'name code')
            .populate('timetable', 'dayOfWeek roomNumber semester startTime endTime')
            .sort({ date: -1, createdAt: -1 });

        const sessionMap = new Map();
        for (const r of records) {
            const isoDate = r.date ? new Date(r.date).toISOString().slice(0, 10) : '';
            const ttId = r.timetable?._id ? String(r.timetable._id) : (r.timetable ? String(r.timetable) : '');
            const key = ttId ? `${ttId}||${isoDate}` : `${isoDate}||${r.subject}||${r.startTime || ''}||${r.endTime || ''}`;

            if (!sessionMap.has(key)) {
                sessionMap.set(key, {
                    sessionKey: key,
                    timetableId: ttId || null,
                    isoDate,
                    date: isoDate,
                    subject: r.subject,
                    branch: r.branch || null,
                    semester: r.semester ?? r.timetable?.semester ?? null,
                    roomNumber: r.timetable?.roomNumber || '',
                    startTime: r.startTime || r.timetable?.startTime || '',
                    endTime: r.endTime || r.timetable?.endTime || '',
                    earliestCreatedAt: r.createdAt || r.date || null,
                    totalStudents: 0,
                    presentCount: 0,
                    absentCount: 0,
                    lateCount: 0,
                    students: []
                });
            }

            const s = sessionMap.get(key);
            const recTime = r.createdAt || r.date;
            if (recTime && (!s.earliestCreatedAt || new Date(recTime) < new Date(s.earliestCreatedAt))) {
                s.earliestCreatedAt = recTime;
            }
            s.totalStudents++;
            if (r.status === 'Present') s.presentCount++;
            else if (r.status === 'Absent') s.absentCount++;
            else if (r.status === 'Late') s.lateCount++;

            s.students.push({
                studentId: r.student?._id || r.student,
                rollNo: r.student?.rollNo || '—',
                name: r.student?.name || '—',
                semester: r.student?.semester ?? r.semester ?? null,
                status: r.status
            });
        }

        const nowMs = Date.now();
        const history = Array.from(sessionMap.values())
            .map((s) => {
                const baseMs = s.earliestCreatedAt ? new Date(s.earliestCreatedAt).getTime() : 0;
                const canEdit = Boolean(baseMs && !Number.isNaN(baseMs) && (nowMs - baseMs) <= TWENTY_FOUR_HOURS_MS);
                return {
                    ...s,
                    canEdit,
                    editExpiresAt: baseMs ? new Date(baseMs + TWENTY_FOUR_HOURS_MS).toISOString() : null,
                    attendancePercentage: s.totalStudents > 0 ? Math.round((s.presentCount / s.totalStudents) * 100) : 0
                };
            })
            .sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''));

        res.json({ success: true, data: history });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve attendance history' });
    }
};

module.exports = {
    markAttendance,
    getStudentAttendance,
    getMyAttendance,
    getBranchAttendance,
    deleteSession,
    updateSession,
    getTeacherClasses,
    getTimetableClassStudents,
    submitTimetableAttendance,
    getTeacherAttendanceHistory
};
