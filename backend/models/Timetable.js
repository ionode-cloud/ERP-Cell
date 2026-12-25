const mongoose = require('mongoose');

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const timetableSchema = new mongoose.Schema({
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    semester: {
        type: Number,
        default: null,
        validate: {
            validator: (v) => v === null || v === undefined || (Number.isInteger(v) && v >= 1 && v <= 8),
            message: 'Semester must be an integer between 1 and 8'
        }
    },
    className: { type: String, default: 'ALL', trim: true },
    section: { type: String, default: 'ALL', trim: true, uppercase: true },
    academicYear: { type: String, default: '', trim: true },
    entryType: { type: String, enum: ['class', 'lab', 'break', 'activity'], default: 'class' },
    subject: { type: String, required: true, trim: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', default: null },
    dayOfWeek: { type: String, enum: DAYS_OF_WEEK, required: true },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ },
    roomNumber: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

timetableSchema.index({ branch: 1, semester: 1, className: 1, section: 1, dayOfWeek: 1 });
timetableSchema.index({ teacher: 1, dayOfWeek: 1, isActive: 1 });
timetableSchema.index({ roomNumber: 1, dayOfWeek: 1, isActive: 1 });

module.exports = mongoose.model('Timetable', timetableSchema);
