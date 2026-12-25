const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema({
    questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    selectedOption: { type: Number, min: 0, max: 3, default: null }
}, { _id: false });

const quizAttemptSchema = new mongoose.Schema({
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    attemptNumber: { type: Number, default: 1, min: 1 },
    answers: [answerSchema],
    startedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    timeTaken: { type: Number, default: 0, min: 0 },
    obtainedMarks: { type: Number, default: 0, min: 0 },
    totalMarks: { type: Number, required: true, min: 1 },
    percentage: { type: Number, default: 0, min: 0 },
    result: { type: String, enum: ['Pending', 'Pass', 'Fail'], default: 'Pending' },
    status: { type: String, enum: ['In Progress', 'Submitted', 'Auto Submitted'], default: 'In Progress' }
}, { timestamps: true });

// Prevents concurrent duplicate attempts for the same attemptNumber
quizAttemptSchema.index({ quiz: 1, student: 1, attemptNumber: 1 }, { unique: true });

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema);
