const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    semester: { type: Number, min: 1, max: 8, default: null },
    academicYear: { type: String, default: '', trim: true },
    timetable: { type: mongoose.Schema.Types.ObjectId, ref: 'Timetable', default: null },
    subject: { type: String, required: true },
    date: { type: Date, required: true },
    startTime: { type: String, default: '' },
    endTime: { type: String, default: '' },
    status: { type: String, enum: ['Present', 'Absent', 'Late'], default: 'Present' },
    marks: { type: Number, min: 0, max: 100, default: null },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' }
}, { timestamps: true });

// Prevent duplicate attendance for same student/subject/date and per timetable session
attendanceSchema.index({ student: 1, subject: 1, date: 1 }, { unique: true });
attendanceSchema.index(
    { timetable: 1, date: 1, student: 1 },
    { unique: true, partialFilterExpression: { timetable: { $type: 'objectId' } } }
);
attendanceSchema.index({ markedBy: 1, date: -1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
