const Timetable = require('../models/Timetable');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const Branch = require('../models/Branch');
const { isValidObjectId, escapeRegex } = require('../utils/security');

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ENTRY_TYPES = ['class', 'lab', 'break', 'activity'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isWildcard(val) {
    if (val === null || val === undefined) return true;
    const s = String(val).trim().toUpperCase();
    return s === '' || s === 'ALL';
}

function matchesStudentValue(entryVal, studentVal) {
    if (isWildcard(entryVal) || !studentVal || !String(studentVal).trim()) return true;
    return String(entryVal).trim().toLowerCase() === String(studentVal).trim().toLowerCase();
}

function parseTimeMinutes(timeStr) {
    if (typeof timeStr !== 'string' || !TIME_RE.test(timeStr.trim())) return null;
    const [h, m] = timeStr.trim().split(':').map(Number);
    return h * 60 + m;
}

function intervalsOverlap(s1, e1, s2, e2) {
    return s1 < e2 && s2 < e1;
}

function getTodayDayName() {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[new Date().getDay()];
}

async function validateAndCheckConflicts(body, excludeId = null, extraExisting = []) {
    const {
        branch, semester, className, section, academicYear,
        entryType, subject, teacher, dayOfWeek, startTime, endTime, roomNumber
    } = body;

    if (!isValidObjectId(String(branch || ''))) {
        return { error: 'Valid branch ID is required', status: 400 };
    }

    const normalizedType = ENTRY_TYPES.includes(entryType) ? entryType : 'class';
    const isNonAcademic = normalizedType === 'break' || normalizedType === 'activity';

    let sem = null;
    if (semester !== undefined && semester !== null && String(semester).trim() !== '' && String(semester).trim().toUpperCase() !== 'ALL') {
        sem = Number(semester);
        if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
            return { error: 'Semester must be an integer between 1 and 8', status: 400 };
        }
    }

    const cleanClass = (typeof className === 'string' && className.trim()) ? className.trim() : 'ALL';
    const cleanSection = (typeof section === 'string' && section.trim()) ? section.trim().toUpperCase() : 'ALL';
    const cleanYear = (typeof academicYear === 'string' && academicYear.trim()) ? academicYear.trim() : '';

    if (typeof subject !== 'string' || !subject.trim()) {
        return { error: 'Subject / slot label is required', status: 400 };
    }
    if (!DAYS_OF_WEEK.includes(dayOfWeek)) {
        return { error: 'Valid dayOfWeek (Monday-Saturday) is required', status: 400 };
    }

    const cleanRoom = typeof roomNumber === 'string' ? roomNumber.trim() : '';
    if (!isNonAcademic && !cleanRoom) {
        return { error: 'Classroom number is required for classes and labs', status: 400 };
    }

    const startMins = parseTimeMinutes(startTime);
    const endMins = parseTimeMinutes(endTime);
    if (startMins === null || endMins === null) {
        return { error: 'startTime and endTime must be in HH:MM (24-hour) format', status: 400 };
    }
    if (startMins >= endMins) {
        return { error: 'endTime must be strictly after startTime', status: 400 };
    }

    const branchDoc = await Branch.findById(branch);
    if (!branchDoc || !branchDoc.isActive) {
        return { error: 'Selected branch not found or inactive', status: 400 };
    }

    let teacherDoc = null;
    const hasTeacher = teacher !== undefined && teacher !== null && String(teacher).trim() !== '';
    if (!isNonAcademic || hasTeacher) {
        if (!isValidObjectId(String(teacher || ''))) {
            return { error: 'Valid teacher ID is required', status: 400 };
        }
        teacherDoc = await Teacher.findOne({ _id: teacher, isActive: true });
        if (!teacherDoc) {
            return { error: 'Assigned teacher is not registered or is inactive', status: 400 };
        }
        if (!teacherDoc.branch || String(teacherDoc.branch) !== String(branchDoc._id)) {
            return { error: 'Selected teacher does not belong to this branch', status: 400 };
        }
    }

    const cleanSubject = subject.trim();

    // Fetch active timetable entries on same dayOfWeek for conflict checking
    const dbDayEntries = await Timetable.find({
        dayOfWeek,
        isActive: true
    });
    const dayEntries = [...dbDayEntries, ...extraExisting.filter(e => e.dayOfWeek === dayOfWeek)];

    for (const entry of dayEntries) {
        if (excludeId && entry._id && String(entry._id) === String(excludeId)) continue;
        if (entry.academicYear && cleanYear && String(entry.academicYear).trim() !== cleanYear) continue;

        const eStart = parseTimeMinutes(entry.startTime);
        const eEnd = parseTimeMinutes(entry.endTime);
        if (eStart === null || eEnd === null) continue;
        if (!intervalsOverlap(startMins, endMins, eStart, eEnd)) continue;

        if (teacherDoc && entry.teacher && String(entry.teacher) === String(teacherDoc._id)) {
            return {
                error: `Schedule conflict: ${teacherDoc.name} already has ${entry.subject} (${entry.startTime}-${entry.endTime}) on ${dayOfWeek}`,
                status: 409
            };
        }
        if (cleanRoom && entry.roomNumber && String(entry.roomNumber).trim().toLowerCase() === cleanRoom.toLowerCase()) {
            return {
                error: `Classroom conflict: Room ${cleanRoom} is already occupied (${entry.startTime}-${entry.endTime}) on ${dayOfWeek}`,
                status: 409
            };
        }

        const semCompatible = entry.semester == null || sem == null || Number(entry.semester) === sem;
        const classCompatible = isWildcard(entry.className) || isWildcard(cleanClass) ||
            String(entry.className).trim().toLowerCase() === cleanClass.toLowerCase();
        const sectionCompatible = isWildcard(entry.section) || isWildcard(cleanSection) ||
            String(entry.section).trim().toUpperCase() === cleanSection;

        if (String(entry.branch) === String(branchDoc._id) && semCompatible && classCompatible && sectionCompatible) {
            return {
                error: `Schedule slot conflict on ${dayOfWeek} (${entry.startTime}-${entry.endTime}): ${entry.subject}`,
                status: 409
            };
        }
    }

    return {
        data: {
            branch: branchDoc._id,
            semester: sem,
            className: cleanClass,
            section: cleanSection,
            academicYear: cleanYear,
            entryType: normalizedType,
            subject: cleanSubject,
            teacher: teacherDoc ? teacherDoc._id : null,
            dayOfWeek,
            startTime: startTime.trim(),
            endTime: endTime.trim(),
            roomNumber: cleanRoom
        }
    };
}

// @desc  Get timetable entries (admin: filterable; teacher: own assigned classes only)
// @route GET /api/timetable
const getTimetables = async (req, res) => {
    try {
        const { branch, semester, className, section, teacher, dayOfWeek, academicYear } = req.query;
        const query = { isActive: true };

        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

        if (req.user.role === 'teacher') {
            const teacherDoc = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!teacherDoc) return res.status(403).json({ success: false, message: 'Teacher profile not found' });
            query.teacher = teacherDoc._id;
        } else if (teacher) {
            if (!isValidObjectId(String(teacher))) {
                return res.status(400).json({ success: false, message: 'Invalid teacher ID' });
            }
            query.teacher = teacher;
        }

        if (branch) {
            if (!isValidObjectId(String(branch))) {
                return res.status(400).json({ success: false, message: 'Invalid branch ID' });
            }
            query.branch = branch;
        }
        if (semester) {
            const sem = Number(semester);
            if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
                return res.status(400).json({ success: false, message: 'Invalid semester' });
            }
            query.semester = sem;
        }
        if (typeof className === 'string' && className.trim()) {
            query.className = { $regex: `^${escapeRegex(className.trim())}$`, $options: 'i' };
        }
        if (typeof section === 'string' && section.trim()) {
            query.section = section.trim().toUpperCase();
        }
        if (typeof academicYear === 'string' && academicYear.trim()) {
            query.academicYear = academicYear.trim();
        }
        if (typeof dayOfWeek === 'string' && DAYS_OF_WEEK.includes(dayOfWeek)) {
            query.dayOfWeek = dayOfWeek;
        }

        const entries = await Timetable.find(query)
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId email subjects')
            .sort({ dayOfWeek: 1, startTime: 1 });

        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.json({ success: true, data: entries });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve timetable' });
    }
};

// @desc  Get logged-in teacher or student timetable
// @route GET /api/timetable/me
const getMyTimetable = async (req, res) => {
    try {
        const todayDay = getTodayDayName();
        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();

        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

        if (req.user.role === 'teacher') {
            const teacherDoc = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id branch');
            if (!teacherDoc) return res.status(404).json({ success: false, message: 'Teacher profile not found' });

            const entries = await Timetable.find({ teacher: teacherDoc._id, isActive: true })
                .populate('branch', 'name code')
                .populate('teacher', 'name employeeId')
                .sort({ startTime: 1 });

            const todayClasses = entries.filter(e => e.dayOfWeek === todayDay);
            const upcomingClasses = todayClasses.filter(e => {
                const startMins = parseTimeMinutes(e.startTime);
                return startMins !== null && startMins >= nowMins;
            });

            return res.json({
                success: true,
                data: entries,
                todayDay,
                todayClasses,
                upcomingClasses
            });
        }

        if (req.user.role === 'student') {
            let student = await Student.findOne({ userId: req.user._id, isActive: { $ne: false } })
                .populate('branch', 'name code');
            if (!student && req.user.refId) {
                student = await Student.findById(req.user.refId)
                    .populate('branch', 'name code');
            }
            if (!student || student.isActive === false) return res.status(404).json({ success: false, message: 'Student profile not found' });

            const branchId = student.branch?._id || student.branch;
            if (!branchId) {
                return res.json({
                    success: true,
                    data: [],
                    branch: null,
                    studentInfo: {
                        semester: student.semester,
                        className: student.className,
                        section: student.section,
                        academicYear: student.academicYear
                    },
                    todayDay,
                    todayClasses: []
                });
            }
            const branchEntries = await Timetable.find({ branch: branchId, isActive: true })
                .populate('branch', 'name code')
                .populate('teacher', 'name employeeId')
                .sort({ startTime: 1 });

            // Tier 1: Exact/compatible semester + class + section for student's branch
            let entries = branchEntries.filter((e) => {
                const semOk = e.semester == null || Number(e.semester) === Number(student.semester);
                return semOk && matchesStudentValue(e.className, student.className) && matchesStudentValue(e.section, student.section);
            });

            // Tier 2: Matching semester or branch-wide entries if class/section differ
            if (entries.length === 0) {
                entries = branchEntries.filter(e => e.semester == null || Number(e.semester) === Number(student.semester));
            }

            // Tier 3: Branch-level fallback so all registered students in the branch see the branch timetable
            if (entries.length === 0) {
                entries = branchEntries;
            }

            return res.json({
                success: true,
                data: entries,
                branch: student.branch,
                studentInfo: {
                    semester: student.semester,
                    className: student.className,
                    section: student.section,
                    academicYear: student.academicYear
                },
                todayDay,
                todayClasses: entries.filter(e => e.dayOfWeek === todayDay)
            });
        }

        res.status(403).json({ success: false, message: 'Access denied' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve your timetable' });
    }
};

// @desc  Get single timetable entry
// @route GET /api/timetable/:id
const getTimetableById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid timetable ID' });
        }

        const entry = await Timetable.findById(req.params.id)
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId email');
        if (!entry || !entry.isActive) {
            return res.status(404).json({ success: false, message: 'Timetable entry not found' });
        }

        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

        if (req.user.role === 'teacher') {
            const teacherDoc = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            const entryTeacherId = entry.teacher?._id || entry.teacher;
            if (!teacherDoc || String(teacherDoc._id) !== String(entryTeacherId)) {
                return res.status(403).json({ success: false, message: 'Access denied for another teacher timetable' });
            }
        }

        res.json({ success: true, data: entry });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve timetable entry' });
    }
};

// @desc  Create timetable entry (admin only)
// @route POST /api/timetable
const createTimetable = async (req, res) => {
    try {
        const result = await validateAndCheckConflicts(req.body);
        if (result.error) {
            return res.status(result.status).json({ success: false, message: result.error });
        }

        const created = await Timetable.create({
            ...result.data,
            createdBy: req.user._id
        });
        const populated = await Timetable.findById(created._id)
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId email');

        res.status(201).json({ success: true, data: populated, message: 'Timetable entry created' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create timetable entry' });
    }
};

// @desc  Create multiple timetable entries (e.g., same slot across multiple days) (admin only)
// @route POST /api/timetable/bulk
const createBulkTimetable = async (req, res) => {
    try {
        const { days, skipConflicts = false, ...baseFields } = req.body;
        if (!Array.isArray(days) || days.length === 0) {
            return res.status(400).json({ success: false, message: 'Select at least one day of the week' });
        }

        const uniqueDays = [...new Set(days)];
        const validated = [];
        const skipped = [];

        for (const dayOfWeek of uniqueDays) {
            const result = await validateAndCheckConflicts({ ...baseFields, dayOfWeek }, null, validated);
            if (result.error) {
                if (skipConflicts && result.status === 409) {
                    skipped.push({ dayOfWeek, reason: result.error });
                    continue;
                }
                return res.status(result.status).json({ success: false, message: result.error });
            }
            validated.push(result.data);
        }

        const createdIds = [];
        for (const item of validated) {
            const doc = await Timetable.create({ ...item, createdBy: req.user._id });
            createdIds.push(doc._id);
        }

        const populated = await Timetable.find({ _id: { $in: createdIds } })
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId email');

        res.status(201).json({
            success: true,
            data: populated,
            createdCount: populated.length,
            skipped,
            message: `Created ${populated.length} timetable slot${populated.length === 1 ? '' : 's'}${skipped.length ? ` (${skipped.length} skipped due to existing slots)` : ''}`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create timetable entries' });
    }
};

// @desc  Update timetable entry (admin only)
// @route PUT /api/timetable/:id
const updateTimetable = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid timetable ID' });
        }

        const existing = await Timetable.findById(req.params.id);
        if (!existing || !existing.isActive) {
            return res.status(404).json({ success: false, message: 'Timetable entry not found' });
        }

        const merged = {
            branch: req.body.branch ?? existing.branch,
            semester: req.body.semester !== undefined ? req.body.semester : existing.semester,
            className: req.body.className !== undefined ? req.body.className : existing.className,
            section: req.body.section !== undefined ? req.body.section : existing.section,
            academicYear: req.body.academicYear !== undefined ? req.body.academicYear : existing.academicYear,
            entryType: req.body.entryType ?? existing.entryType,
            subject: req.body.subject ?? existing.subject,
            teacher: req.body.teacher !== undefined ? req.body.teacher : existing.teacher,
            dayOfWeek: req.body.dayOfWeek ?? existing.dayOfWeek,
            startTime: req.body.startTime ?? existing.startTime,
            endTime: req.body.endTime ?? existing.endTime,
            roomNumber: req.body.roomNumber !== undefined ? req.body.roomNumber : existing.roomNumber
        };

        const result = await validateAndCheckConflicts(merged, existing._id);
        if (result.error) {
            return res.status(result.status).json({ success: false, message: result.error });
        }

        const updated = await Timetable.findByIdAndUpdate(
            req.params.id,
            { $set: result.data },
            { new: true, runValidators: true }
        )
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId email');

        res.json({ success: true, data: updated, message: 'Timetable entry updated' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update timetable entry' });
    }
};

// @desc  Delete timetable entry (admin only)
// @route DELETE /api/timetable/:id
const deleteTimetable = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid timetable ID' });
        }

        const existing = await Timetable.findById(req.params.id);
        if (!existing || !existing.isActive) {
            return res.status(404).json({ success: false, message: 'Timetable entry not found' });
        }

        await Timetable.findByIdAndUpdate(req.params.id, { isActive: false });
        res.json({ success: true, message: 'Timetable entry deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete timetable entry' });
    }
};

module.exports = {
    getTimetables,
    getMyTimetable,
    getTimetableById,
    createTimetable,
    createBulkTimetable,
    updateTimetable,
    deleteTimetable
};
