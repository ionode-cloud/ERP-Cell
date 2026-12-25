const mongoose = require('mongoose');

const markSchema = new mongoose.Schema({
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    subject: { type: String, required: true, trim: true },
    examType: { type: String, enum: ['Assignment', 'Mid-Term', 'Final', 'Quiz', 'Practical', 'Other'], default: 'Other' },
    marks: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, default: 100, min: 1 },
    semester: { type: Number, min: 1, max: 8 },
    academicYear: { type: String, default: '', trim: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', default: null },
    date: { type: Date, default: Date.now },
    remarks: { type: String, default: '' },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' }
}, { timestamps: true });

markSchema.index({ student: 1, semester: 1, subject: 1 });
markSchema.index({ quiz: 1, student: 1 }, { unique: true, partialFilterExpression: { quiz: { $type: 'objectId' } } });

module.exports = mongoose.model('Mark', markSchema);
