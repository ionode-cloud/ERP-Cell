const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Returns the current date/time breakdown in Asia/Kolkata (IST).
 */
function getKolkataNow(now = new Date()) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    });
    const parts = formatter.formatToParts(now);
    const map = {};
    for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
    }

    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hour = Number(map.hour) % 24;
    const minute = Number(map.minute);
    const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const classDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));

    const prevDateObj = new Date(classDate.getTime() - 24 * 60 * 60 * 1000);
    const prevDateStr = prevDateObj.toISOString().slice(0, 10);
    const dayIndex = DAYS_OF_WEEK.indexOf(map.weekday);
    const prevWeekday = dayIndex >= 0 ? DAYS_OF_WEEK[(dayIndex + 6) % 7] : '';

    return {
        year,
        month,
        day,
        weekday: map.weekday,
        prevWeekday,
        hour,
        minute,
        minutesOfDay: hour * 60 + minute,
        timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        dateStr,
        prevDateStr,
        classDate,
        prevClassDate: prevDateObj
    };
}

function parseTimeMinutes(timeStr) {
    if (typeof timeStr !== 'string' || !TIME_RE.test(timeStr.trim())) return null;
    const [h, m] = timeStr.trim().split(':').map(Number);
    return h * 60 + m;
}

/**
 * Computes timetable class card status using Asia/Kolkata time and submission state.
 * Supports: Upcoming, Ongoing, Attendance Pending, Attendance Submitted, Completed.
 */
function computeClassStatus({ startTime, endTime, nowMinutes, isSubmitted, isToday = true, crossesFromYesterday = false }) {
    const startMins = parseTimeMinutes(startTime);
    const endMins = parseTimeMinutes(endTime);
    const crossesMidnight = startMins !== null && endMins !== null && endMins <= startMins;

    if (isSubmitted) {
        if (isToday && endMins !== null && !crossesMidnight && nowMinutes >= endMins) {
            return 'Completed';
        }
        if (crossesFromYesterday && endMins !== null && nowMinutes >= endMins) {
            return 'Completed';
        }
        return 'Attendance Submitted';
    }

    if (!isToday && !crossesFromYesterday) {
        return 'Upcoming';
    }
    if (startMins === null || endMins === null) {
        return 'Upcoming';
    }

    if (crossesMidnight) {
        if (crossesFromYesterday) {
            return nowMinutes < endMins ? 'Ongoing' : 'Attendance Pending';
        }
        return nowMinutes < startMins ? 'Upcoming' : 'Ongoing';
    }

    if (nowMinutes < startMins) return 'Upcoming';
    if (nowMinutes < endMins) return 'Ongoing';
    return 'Attendance Pending';
}

function normalizeAcademicYear(val) {
    if (typeof val !== 'string') return '';
    return val.trim().replace(/\//g, '-').toLowerCase();
}

function isWildcard(val) {
    if (val === null || val === undefined) return true;
    const s = String(val).trim().toUpperCase();
    return s === '' || s === 'ALL';
}

/**
 * Checks whether an active Student belongs to the timetable class (branch, semester, course/className, section, academicYear).
 */
function isStudentInTimetableClass(student, timetable) {
    if (!student || student.isActive === false) return false;
    const sBranch = String(student.branch?._id || student.branch || '');
    const tBranch = String(timetable.branch?._id || timetable.branch || '');
    if (!sBranch || sBranch !== tBranch) return false;

    if (timetable.semester !== null && timetable.semester !== undefined) {
        if (Number(student.semester) !== Number(timetable.semester)) return false;
    }

    if (!isWildcard(timetable.className) && student.className) {
        if (String(student.className).trim().toLowerCase() !== String(timetable.className).trim().toLowerCase()) {
            return false;
        }
    }

    if (!isWildcard(timetable.section) && student.section) {
        if (String(student.section).trim().toUpperCase() !== String(timetable.section).trim().toUpperCase()) {
            return false;
        }
    }

    const tYear = normalizeAcademicYear(timetable.academicYear);
    const sYear = normalizeAcademicYear(student.academicYear);
    if (tYear && sYear && tYear !== sYear) return false;

    return true;
}

function getNextScheduledDateStr(targetWeekday, kolkataNow) {
    const todayIdx = DAYS_OF_WEEK.indexOf(kolkataNow.weekday);
    const targetIdx = DAYS_OF_WEEK.indexOf(targetWeekday);
    if (todayIdx === -1 || targetIdx === -1) return kolkataNow.dateStr;
    const diff = (targetIdx - todayIdx + 7) % 7;
    const nextDate = new Date(kolkataNow.classDate.getTime() + diff * 24 * 60 * 60 * 1000);
    return nextDate.toISOString().slice(0, 10);
}

module.exports = {
    getKolkataNow,
    parseTimeMinutes,
    computeClassStatus,
    isStudentInTimetableClass,
    getNextScheduledDateStr
};
