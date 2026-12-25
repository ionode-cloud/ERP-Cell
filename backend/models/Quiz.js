const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
    questionText: { type: String, required: true, trim: true },
    options: {
        type: [String],
        required: true,
        validate: {
            validator: (arr) => Array.isArray(arr) && arr.length === 4 && arr.every(o => typeof o === 'string' && o.trim().length > 0),
            message: 'Each question must have exactly 4 non-empty options'
        }
    },
    correctAnswer: { type: Number, required: true, min: 0, max: 3 },
    marks: { type: Number, required: true, min: 0.5 }
}, { _id: true });

const quizSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    semester: { type: Number, required: true, min: 1, max: 8 },
    className: { type: String, default: 'ALL', trim: true },
    section: { type: String, default: 'ALL', trim: true, uppercase: true },
    subject: { type: String, required: true, trim: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    totalMarks: { type: Number, required: true, min: 1 },
    passMarks: { type: Number, required: true, min: 0 },
    duration: { type: Number, required: true, min: 1, max: 300 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ },
    instructions: { type: String, default: '', trim: true },
    questions: [questionSchema],
    status: { type: String, enum: ['Draft', 'Published', 'Completed'], default: 'Draft' },
    allowRetake: { type: Boolean, default: false },
    showResults: { type: Boolean, default: true }
}, { timestamps: true });

quizSchema.index({ branch: 1, semester: 1, className: 1, section: 1, status: 1 });
quizSchema.index({ teacher: 1, status: 1 });

module.exports = mongoose.model('Quiz', quizSchema);
