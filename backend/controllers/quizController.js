const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const Branch = require('../models/Branch');
const Mark = require('../models/Mark');
const { isValidObjectId, escapeRegex } = require('../utils/security');

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const GRACE_MS = 15 * 1000;

function isWildcard(val) {
    if (val === null || val === undefined) return true;
    const s = String(val).trim().toUpperCase();
    return s === '' || s === 'ALL';
}

function matchesQuizScope(quiz, student) {
    if (String(quiz.branch?._id || quiz.branch) !== String(student.branch)) return false;
    if (Number(quiz.semester) !== Number(student.semester)) return false;
    const classOk = isWildcard(quiz.className) || !student.className ||
        String(quiz.className).trim().toLowerCase() === String(student.className).trim().toLowerCase();
    const sectionOk = isWildcard(quiz.section) || !student.section ||
        String(quiz.section).trim().toUpperCase() === String(student.section).trim().toUpperCase();
    return classOk && sectionOk;
}

function buildEligibleStudentFilter(quiz) {
    const filter = {
        branch: quiz.branch._id || quiz.branch,
        semester: quiz.semester,
        isActive: true
    };
    if (!isWildcard(quiz.className)) {
        filter.className = { $regex: `^${escapeRegex(String(quiz.className).trim())}$`, $options: 'i' };
    }
    if (!isWildcard(quiz.section)) {
        filter.section = String(quiz.section).trim().toUpperCase();
    }
    return filter;
}

function toDateOnlyString(d) {
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return null;
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function getQuizWindow(quiz) {
    const startStr = toDateOnlyString(quiz.startDate);
    const endStr = toDateOnlyString(quiz.endDate);
    const timeStr = TIME_RE.test(String(quiz.startTime || '')) ? quiz.startTime : '00:00';
    const startAt = new Date(`${startStr}T${timeStr}:00`);
    const endAt = new Date(`${endStr}T23:59:59.999`);
    return { startAt, endAt };
}

function stripCorrectAnswers(quizDoc) {
    const obj = typeof quizDoc.toObject === 'function' ? quizDoc.toObject() : { ...quizDoc };
    obj.questions = (obj.questions || []).map((q) => ({
        _id: q._id,
        questionText: q.questionText,
        options: q.options,
        marks: q.marks
    }));
    return obj;
}

function normalizeQuestions(questions) {
    if (!Array.isArray(questions)) return { error: 'Questions must be an array' };
    const clean = [];
    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q || typeof q.questionText !== 'string' || !q.questionText.trim()) {
            return { error: `Question ${i + 1}: questionText is required` };
        }
        if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some(o => typeof o !== 'string' || !o.trim())) {
            return { error: `Question ${i + 1}: exactly 4 non-empty options are required` };
        }
        const correct = Number(q.correctAnswer);
        if (!Number.isInteger(correct) || correct < 0 || correct > 3) {
            return { error: `Question ${i + 1}: correctAnswer must be 0, 1, 2, or 3` };
        }
        const marks = Number(q.marks);
        if (!Number.isFinite(marks) || marks <= 0) {
            return { error: `Question ${i + 1}: marks must be greater than 0` };
        }
        clean.push({
            ...(q._id && isValidObjectId(String(q._id)) ? { _id: q._id } : {}),
            questionText: q.questionText.trim(),
            options: q.options.map(o => o.trim()),
            correctAnswer: correct,
            marks
        });
    }
    return { data: clean };
}

async function syncQuizMarkToMarkBook(quiz, student, attempt, session = null) {
    const payload = {
        student: student._id,
        branch: student.branch,
        subject: quiz.subject,
        examType: 'Quiz',
        marks: attempt.obtainedMarks,
        maxMarks: quiz.totalMarks,
        semester: quiz.semester || student.semester,
        academicYear: student.academicYear || '',
        quiz: quiz._id,
        date: attempt.submittedAt || new Date(),
        remarks: `${quiz.title} (${attempt.result})`,
        markedBy: quiz.teacher
    };
    const opts = { upsert: true, new: true, runValidators: true, ...(session ? { session } : {}) };
    await Mark.findOneAndUpdate({ quiz: quiz._id, student: student._id }, payload, opts);
}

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

async function gradeAndFinalizeAttempt(quiz, student, attempt, rawAnswers, isAuto = false) {
    const answerMap = new Map();
    if (Array.isArray(rawAnswers)) {
        for (const a of rawAnswers) {
            if (a && a.questionId !== undefined) {
                const sel = a.selectedOption === null || a.selectedOption === undefined || a.selectedOption === ''
                    ? null
                    : Number(a.selectedOption);
                answerMap.set(
                    String(a.questionId),
                    Number.isInteger(sel) && sel >= 0 && sel <= 3 ? sel : null
                );
            }
        }
    }

    let obtainedMarks = 0;
    const normalizedAnswers = (quiz.questions || []).map((q) => {
        const qId = String(q._id);
        const selectedOption = answerMap.has(qId) ? answerMap.get(qId) : null;
        if (selectedOption !== null && selectedOption === q.correctAnswer) {
            obtainedMarks += Number(q.marks || 0);
        }
        return { questionId: q._id, selectedOption };
    });

    const totalMarks = Number(quiz.totalMarks);
    const percentage = totalMarks > 0 ? Math.round((obtainedMarks / totalMarks) * 100) : 0;
    const result = obtainedMarks >= Number(quiz.passMarks) ? 'Pass' : 'Fail';
    const submittedAt = new Date();
    const maxAllowedSec = Number(quiz.duration) * 60;
    const elapsedSec = Math.max(0, Math.round((submittedAt.getTime() - new Date(attempt.startedAt).getTime()) / 1000));
    const timeTaken = Math.min(maxAllowedSec, elapsedSec);

    return await runWithOptionalTransaction(async (session) => {
        const statusVal = isAuto ? 'Auto Submitted' : 'Submitted';
        const updated = await QuizAttempt.findOneAndUpdate(
            { _id: attempt._id, status: 'In Progress' },
            {
                $set: {
                    answers: normalizedAnswers,
                    submittedAt,
                    timeTaken,
                    obtainedMarks,
                    totalMarks,
                    percentage,
                    result,
                    status: statusVal
                }
            },
            { new: true, ...(session ? { session } : {}) }
        );
        if (!updated) return null;

        if (quiz.showResults) {
            await syncQuizMarkToMarkBook(quiz, student, updated, session);
        }
        return updated;
    });
}

// @desc  Create quiz (teacher only, scoped to own branch & subject)
// @route POST /api/quizzes
const createQuiz = async (req, res) => {
    try {
        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true });
        if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });

        const {
            title, branch, semester, className, section, subject,
            totalMarks, passMarks, duration, startDate, endDate, startTime,
            instructions, questions = [], status = 'Draft', allowRetake = false, showResults = true
        } = req.body;

        if (typeof title !== 'string' || !title.trim()) {
            return res.status(400).json({ success: false, message: 'Quiz title is required' });
        }
        const targetBranch = branch || teacher.branch;
        if (!isValidObjectId(String(targetBranch || '')) || String(targetBranch) !== String(teacher.branch)) {
            return res.status(403).json({ success: false, message: 'You can only create quizzes for your assigned branch' });
        }

        const branchDoc = await Branch.findById(targetBranch);
        if (!branchDoc || !branchDoc.isActive) {
            return res.status(400).json({ success: false, message: 'Invalid branch' });
        }

        if (typeof subject !== 'string' || !subject.trim()) {
            return res.status(400).json({ success: false, message: 'Subject is required' });
        }
        const cleanSubject = subject.trim();
        const teacherSubjects = (teacher.subjects || []).map(s => String(s).trim().toLowerCase());
        if (teacherSubjects.length === 0 || !teacherSubjects.includes(cleanSubject.toLowerCase())) {
            return res.status(403).json({ success: false, message: `You are not assigned to teach ${cleanSubject}` });
        }

        const sem = Number(semester);
        if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
            return res.status(400).json({ success: false, message: 'Valid semester (1-8) is required' });
        }
        const cleanClass = (typeof className === 'string' && className.trim()) ? className.trim() : 'ALL';
        const cleanSection = (typeof section === 'string' && section.trim()) ? section.trim().toUpperCase() : 'ALL';

        const parsedTotal = Number(totalMarks);
        const parsedPass = Number(passMarks);
        const parsedDuration = Number(duration);
        if (!Number.isFinite(parsedTotal) || parsedTotal < 1) {
            return res.status(400).json({ success: false, message: 'totalMarks must be at least 1' });
        }
        if (!Number.isFinite(parsedPass) || parsedPass < 0 || parsedPass > parsedTotal) {
            return res.status(400).json({ success: false, message: 'passMarks cannot exceed totalMarks' });
        }
        if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 300) {
            return res.status(400).json({ success: false, message: 'Duration must be between 1 and 300 minutes' });
        }
        if (!TIME_RE.test(String(startTime || '').trim())) {
            return res.status(400).json({ success: false, message: 'Valid startTime (HH:MM) is required' });
        }

        const sDate = new Date(startDate);
        const eDate = new Date(endDate);
        if (Number.isNaN(sDate.getTime()) || Number.isNaN(eDate.getTime()) || eDate < sDate) {
            return res.status(400).json({ success: false, message: 'Valid startDate and endDate (endDate >= startDate) are required' });
        }

        const qCheck = normalizeQuestions(questions);
        if (qCheck.error) return res.status(400).json({ success: false, message: qCheck.error });

        const targetStatus = ['Draft', 'Published'].includes(status) ? status : 'Draft';
        if (targetStatus === 'Published') {
            if (qCheck.data.length === 0) {
                return res.status(400).json({ success: false, message: 'Add at least one question before publishing' });
            }
            const sumMarks = qCheck.data.reduce((acc, q) => acc + q.marks, 0);
            if (Math.abs(sumMarks - parsedTotal) > 0.001) {
                return res.status(400).json({
                    success: false,
                    message: `Sum of question marks (${sumMarks}) must equal totalMarks (${parsedTotal})`
                });
            }
        }

        const quiz = await Quiz.create({
            title: title.trim(),
            branch: teacher.branch,
            semester: sem,
            className: cleanClass,
            section: cleanSection,
            subject: cleanSubject,
            teacher: teacher._id,
            totalMarks: parsedTotal,
            passMarks: parsedPass,
            duration: parsedDuration,
            startDate: sDate,
            endDate: eDate,
            startTime: startTime.trim(),
            instructions: typeof instructions === 'string' ? instructions.trim().slice(0, 2000) : '',
            questions: qCheck.data,
            status: targetStatus,
            allowRetake: Boolean(allowRetake),
            showResults: Boolean(showResults)
        });

        res.status(201).json({ success: true, data: quiz });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to create quiz' });
    }
};

// @desc  Get quizzes (teacher: own quizzes; admin: all)
// @route GET /api/quizzes
const getQuizzes = async (req, res) => {
    try {
        const query = {};
        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });
            query.teacher = teacher._id;
        }
        if (typeof req.query.status === 'string' && ['Draft', 'Published', 'Completed'].includes(req.query.status)) {
            query.status = req.query.status;
        }

        const quizzes = await Quiz.find(query)
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId')
            .sort({ createdAt: -1 });

        const quizIds = quizzes.map(q => q._id);
        const attempts = await QuizAttempt.find({ quiz: { $in: quizIds }, status: { $ne: 'In Progress' } }).select('quiz');
        const countMap = new Map();
        for (const a of attempts) {
            const key = String(a.quiz);
            countMap.set(key, (countMap.get(key) || 0) + 1);
        }

        const enriched = quizzes.map((q) => ({
            ...q.toObject(),
            attemptCount: countMap.get(String(q._id)) || 0
        }));
        res.json({ success: true, data: enriched });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve quizzes' });
    }
};

// @desc  Get single quiz (teacher own or admin)
// @route GET /api/quizzes/:id
const getQuizById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const quiz = await Quiz.findById(req.params.id)
            .populate('branch', 'name code')
            .populate('teacher', 'name employeeId');
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            const ownerId = quiz.teacher?._id || quiz.teacher;
            if (!teacher || String(teacher._id) !== String(ownerId)) {
                return res.status(403).json({ success: false, message: 'Access denied for another teacher quiz' });
            }
        }
        res.json({ success: true, data: quiz });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve quiz' });
    }
};

// @desc  Update quiz (Draft: full edit; Published: only showResults/allowRetake/Completed status)
// @route PUT /api/quizzes/:id
const updateQuiz = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true });
        if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });

        const quiz = await Quiz.findById(req.params.id);
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });
        if (String(quiz.teacher) !== String(teacher._id)) {
            return res.status(403).json({ success: false, message: 'Access denied for another teacher quiz' });
        }

        if (quiz.status !== 'Draft') {
            const restrictedFields = ['title', 'branch', 'semester', 'className', 'section', 'subject', 'totalMarks', 'passMarks', 'duration', 'startDate', 'endDate', 'startTime', 'questions'];
            const attemptingRestricted = restrictedFields.some(f => req.body[f] !== undefined);
            if (attemptingRestricted) {
                return res.status(400).json({
                    success: false,
                    message: 'Published or completed quizzes cannot have questions, marks, or schedule modified'
                });
            }

            const prevShowResults = quiz.showResults;
            if (req.body.showResults !== undefined) quiz.showResults = Boolean(req.body.showResults);
            if (req.body.allowRetake !== undefined) quiz.allowRetake = Boolean(req.body.allowRetake);
            if (req.body.status === 'Completed') quiz.status = 'Completed';
            await quiz.save();

            // If showResults was newly enabled, sync existing submitted attempts to Mark book
            if (!prevShowResults && quiz.showResults) {
                const attempts = await QuizAttempt.find({ quiz: quiz._id, status: { $ne: 'In Progress' } });
                for (const att of attempts) {
                    const stu = await Student.findById(att.student).select('_id branch semester academicYear');
                    if (stu) await syncQuizMarkToMarkBook(quiz, stu, att);
                }
            }

            return res.json({ success: true, data: quiz });
        }

        // Draft edit
        const {
            title, semester, className, section, subject,
            totalMarks, passMarks, duration, startDate, endDate, startTime,
            instructions, questions, allowRetake, showResults
        } = req.body;

        if (subject !== undefined) {
            if (typeof subject !== 'string' || !subject.trim()) {
                return res.status(400).json({ success: false, message: 'Invalid subject' });
            }
            const teacherSubjects = (teacher.subjects || []).map(s => String(s).trim().toLowerCase());
            if (!teacherSubjects.includes(subject.trim().toLowerCase())) {
                return res.status(403).json({ success: false, message: `You are not assigned to teach ${subject}` });
            }
            quiz.subject = subject.trim();
        }
        if (title !== undefined) {
            if (typeof title !== 'string' || !title.trim()) {
                return res.status(400).json({ success: false, message: 'Quiz title cannot be empty' });
            }
            quiz.title = title.trim().slice(0, 200);
        }
        if (semester !== undefined) {
            const sem = Number(semester);
            if (!Number.isInteger(sem) || sem < 1 || sem > 8) return res.status(400).json({ success: false, message: 'Invalid semester' });
            quiz.semester = sem;
        }
        if (className !== undefined) quiz.className = String(className).trim() || 'ALL';
        if (section !== undefined) quiz.section = String(section).trim().toUpperCase() || 'ALL';
        if (totalMarks !== undefined) {
            const parsedTotal = Number(totalMarks);
            if (!Number.isFinite(parsedTotal) || parsedTotal < 1) {
                return res.status(400).json({ success: false, message: 'totalMarks must be at least 1' });
            }
            quiz.totalMarks = parsedTotal;
        }
        if (passMarks !== undefined) {
            const parsedPass = Number(passMarks);
            if (!Number.isFinite(parsedPass) || parsedPass < 0) {
                return res.status(400).json({ success: false, message: 'passMarks must be a non-negative number' });
            }
            quiz.passMarks = parsedPass;
        }
        if (quiz.passMarks > quiz.totalMarks || quiz.passMarks < 0) {
            return res.status(400).json({ success: false, message: 'passMarks cannot exceed totalMarks' });
        }
        if (duration !== undefined) {
            const parsedDuration = Number(duration);
            if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 300) {
                return res.status(400).json({ success: false, message: 'Duration must be between 1 and 300 minutes' });
            }
            quiz.duration = parsedDuration;
        }
        if (startDate !== undefined) {
            const sDate = new Date(startDate);
            if (Number.isNaN(sDate.getTime())) return res.status(400).json({ success: false, message: 'Invalid startDate' });
            quiz.startDate = sDate;
        }
        if (endDate !== undefined) {
            const eDate = new Date(endDate);
            if (Number.isNaN(eDate.getTime())) return res.status(400).json({ success: false, message: 'Invalid endDate' });
            quiz.endDate = eDate;
        }
        if (quiz.endDate < quiz.startDate) {
            return res.status(400).json({ success: false, message: 'endDate must be on or after startDate' });
        }
        if (startTime !== undefined) {
            if (!TIME_RE.test(String(startTime).trim())) return res.status(400).json({ success: false, message: 'Invalid startTime' });
            quiz.startTime = startTime.trim();
        }
        if (instructions !== undefined) quiz.instructions = String(instructions).trim().slice(0, 2000);
        if (allowRetake !== undefined) quiz.allowRetake = Boolean(allowRetake);
        if (showResults !== undefined) quiz.showResults = Boolean(showResults);
        if (questions !== undefined) {
            const qCheck = normalizeQuestions(questions);
            if (qCheck.error) return res.status(400).json({ success: false, message: qCheck.error });
            quiz.questions = qCheck.data;
        }

        await quiz.save();
        res.json({ success: true, data: quiz });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update quiz' });
    }
};

// @desc  Publish quiz (validates questions and sum of marks == totalMarks)
// @route POST /api/quizzes/:id/publish
const publishQuiz = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true });
        if (!teacher) return res.status(403).json({ success: false, message: 'Teacher profile not found' });

        const quiz = await Quiz.findById(req.params.id);
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });
        if (String(quiz.teacher) !== String(teacher._id)) {
            return res.status(403).json({ success: false, message: 'Access denied for another teacher quiz' });
        }
        if (quiz.status !== 'Draft') {
            return res.status(400).json({ success: false, message: 'Only Draft quizzes can be published' });
        }
        if (!quiz.questions || quiz.questions.length === 0) {
            return res.status(400).json({ success: false, message: 'Add at least one question before publishing' });
        }
        const sumMarks = quiz.questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);
        if (Math.abs(sumMarks - Number(quiz.totalMarks)) > 0.001) {
            return res.status(400).json({
                success: false,
                message: `Total question marks (${sumMarks}) must match quiz totalMarks (${quiz.totalMarks})`
            });
        }
        if (quiz.passMarks > quiz.totalMarks) {
            return res.status(400).json({ success: false, message: 'passMarks cannot exceed totalMarks' });
        }

        quiz.status = 'Published';
        await quiz.save();
        res.json({ success: true, data: quiz, message: 'Quiz published successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to publish quiz' });
    }
};

// @desc  Delete quiz (blocked for published quizzes with existing attempts)
// @route DELETE /api/quizzes/:id
const deleteQuiz = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const quiz = await Quiz.findById(req.params.id);
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!teacher || String(quiz.teacher) !== String(teacher._id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        const attemptCount = await QuizAttempt.countDocuments({ quiz: quiz._id });
        if (attemptCount > 0) {
            return res.status(400).json({ success: false, message: 'Cannot delete a quiz that already has student attempts' });
        }

        await Quiz.deleteOne({ _id: quiz._id });
        res.json({ success: true, message: 'Quiz deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete quiz' });
    }
};

// @desc  Get attempts and pending students for a quiz (teacher own or admin)
// @route GET /api/quizzes/:id/attempts
const getQuizAttempts = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const quiz = await Quiz.findById(req.params.id).populate('branch', 'name code');
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!teacher || String(quiz.teacher) !== String(teacher._id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        const attempts = await QuizAttempt.find({ quiz: quiz._id })
            .populate('student', 'name rollNo email semester className section')
            .sort({ submittedAt: -1, startedAt: -1 });

        const classStudents = await Student.find(buildEligibleStudentFilter(quiz))
            .select('name rollNo email semester className section');

        const submittedStudentIds = new Set(
            attempts.filter(a => a.status !== 'In Progress').map(a => String(a.student?._id || a.student))
        );
        const pendingStudents = classStudents.filter(s => !submittedStudentIds.has(String(s._id)));

        res.json({
            success: true,
            data: {
                quiz: stripCorrectAnswers(quiz),
                attempts,
                pendingStudents,
                totalEligible: classStudents.length
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve quiz attempts' });
    }
};

// @desc  Get quiz results & performance summary (teacher own or admin)
// @route GET /api/quizzes/:id/results
const getQuizResults = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const quiz = await Quiz.findById(req.params.id).populate('branch', 'name code');
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

        if (req.user.role === 'teacher') {
            const teacher = await Teacher.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!teacher || String(quiz.teacher) !== String(teacher._id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        const submitted = await QuizAttempt.find({ quiz: quiz._id, status: { $ne: 'In Progress' } })
            .populate('student', 'name rollNo email')
            .sort({ obtainedMarks: -1, submittedAt: 1 });

        const classStudents = await Student.find(buildEligibleStudentFilter(quiz))
            .select('name rollNo email');

        const submittedIds = new Set(submitted.map(a => String(a.student?._id || a.student)));
        const pendingStudents = classStudents.filter(s => !submittedIds.has(String(s._id)));

        const passCount = submitted.filter(a => a.result === 'Pass').length;
        const failCount = submitted.filter(a => a.result === 'Fail').length;
        const avgMarks = submitted.length > 0
            ? Number((submitted.reduce((s, a) => s + a.obtainedMarks, 0) / submitted.length).toFixed(2))
            : 0;
        const highestMarks = submitted.length > 0 ? Math.max(...submitted.map(a => a.obtainedMarks)) : 0;

        res.json({
            success: true,
            data: {
                quiz: stripCorrectAnswers(quiz),
                summary: {
                    totalEligible: classStudents.length,
                    submittedCount: submitted.length,
                    pendingCount: pendingStudents.length,
                    passCount,
                    failCount,
                    averageMarks: avgMarks,
                    highestMarks
                },
                attempts: submitted,
                pendingStudents
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve quiz results' });
    }
};

// @desc  Get categorized quizzes for logged-in student (no correct answers exposed)
// @route GET /api/quizzes/student/my-quizzes
const getStudentQuizzes = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });

        const myAttempts = await QuizAttempt.find({ student: student._id }).sort({ attemptNumber: -1 });
        const attemptQuizIds = myAttempts.map(a => a.quiz);

        const classFilter = {
            branch: student.branch,
            semester: student.semester,
            status: { $in: ['Published', 'Completed'] }
        };

        const rawQuizzes = await Quiz.find({
            $or: [classFilter, { _id: { $in: attemptQuizIds } }]
        })
            .populate('branch', 'name code')
            .populate('teacher', 'name')
            .sort({ startDate: 1, startTime: 1 });

        const attemptQuizIdSet = new Set(attemptQuizIds.map(id => String(id)));
        const quizzes = rawQuizzes.filter(q => attemptQuizIdSet.has(String(q._id)) || matchesQuizScope(q, student));

        const now = new Date();
        const upcoming = [];
        const available = [];
        const completed = [];

        for (const q of quizzes) {
            const qAttempts = myAttempts.filter(a => String(a.quiz) === String(q._id));
            const submittedAttempt = qAttempts.find(a => a.status !== 'In Progress');
            const inProgressAttempt = qAttempts.find(a => a.status === 'In Progress');
            const { startAt, endAt } = getQuizWindow(q);

            // Auto-finalize expired in-progress attempts on read so student status stays accurate
            let activeAttempt = inProgressAttempt;
            let latestSubmitted = submittedAttempt;
            if (activeAttempt && now > new Date(new Date(activeAttempt.expiresAt).getTime() + GRACE_MS)) {
                latestSubmitted = await gradeAndFinalizeAttempt(q, student, activeAttempt, activeAttempt.answers, true);
                activeAttempt = null;
            }

            const safeQuiz = {
                _id: q._id,
                title: q.title,
                branch: q.branch,
                semester: q.semester,
                className: q.className,
                section: q.section,
                subject: q.subject,
                teacher: q.teacher,
                totalMarks: q.totalMarks,
                passMarks: q.passMarks,
                duration: q.duration,
                startDate: q.startDate,
                endDate: q.endDate,
                startTime: q.startTime,
                instructions: q.instructions,
                status: q.status,
                allowRetake: q.allowRetake,
                showResults: q.showResults,
                questionCount: (q.questions || []).length,
                attempted: Boolean(latestSubmitted),
                inProgress: Boolean(activeAttempt),
                attempt: latestSubmitted ? {
                    _id: latestSubmitted._id,
                    status: latestSubmitted.status,
                    submittedAt: latestSubmitted.submittedAt,
                    timeTaken: latestSubmitted.timeTaken,
                    ...(q.showResults ? {
                        obtainedMarks: latestSubmitted.obtainedMarks,
                        totalMarks: latestSubmitted.totalMarks,
                        percentage: latestSubmitted.percentage,
                        result: latestSubmitted.result
                    } : {})
                } : null
            };

            if (latestSubmitted && !q.allowRetake) {
                completed.push(safeQuiz);
            } else if (q.status === 'Completed' || now > endAt) {
                completed.push(safeQuiz);
            } else if (now < startAt) {
                upcoming.push(safeQuiz);
            } else {
                available.push(safeQuiz);
            }
        }

        res.json({ success: true, data: { upcoming, available, completed } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load student quizzes' });
    }
};

// @desc  Get logged-in student's attempts
// @route GET /api/quizzes/student/my-attempts
const getStudentAttempts = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });

        const attempts = await QuizAttempt.find({ student: student._id })
            .populate('quiz', 'title subject totalMarks passMarks showResults startDate endDate')
            .sort({ createdAt: -1 });

        const sanitized = attempts.map((a) => {
            const obj = a.toObject();
            const show = obj.quiz?.showResults;
            if (!show || obj.status === 'In Progress') {
                delete obj.obtainedMarks;
                delete obj.percentage;
                obj.result = 'Pending';
            }
            return obj;
        });

        res.json({ success: true, data: sanitized });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve quiz attempts' });
    }
};

// @desc  Start or resume quiz attempt for student (strips correct answers!)
// @route POST /api/quizzes/:id/start
const startQuiz = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const student = await Student.findOne({ userId: req.user._id, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });

        const quiz = await Quiz.findById(req.params.id).populate('branch', 'name code').populate('teacher', 'name');
        if (!quiz || quiz.status !== 'Published') {
            return res.status(404).json({ success: false, message: 'Quiz not found or not available' });
        }

        // Strict branch, semester, and optional class/section ownership check
        const sameClass = matchesQuizScope(quiz, student);

        if (!sameClass) {
            return res.status(403).json({ success: false, message: 'This quiz is not assigned to your class' });
        }

        const now = new Date();
        const { startAt, endAt } = getQuizWindow(quiz);
        if (now < startAt) {
            return res.status(400).json({ success: false, message: 'Quiz has not started yet' });
        }
        if (now > endAt) {
            return res.status(400).json({ success: false, message: 'Quiz deadline has passed' });
        }

        const existingAttempts = await QuizAttempt.find({ quiz: quiz._id, student: student._id }).sort({ attemptNumber: -1 });
        let inProgress = existingAttempts.find(a => a.status === 'In Progress');

        if (inProgress) {
            if (now <= new Date(inProgress.expiresAt)) {
                const remainingSeconds = Math.max(0, Math.floor((new Date(inProgress.expiresAt).getTime() - now.getTime()) / 1000));
                return res.json({
                    success: true,
                    data: {
                        attemptId: inProgress._id,
                        quiz: stripCorrectAnswers(quiz),
                        startedAt: inProgress.startedAt,
                        expiresAt: inProgress.expiresAt,
                        remainingSeconds,
                        savedAnswers: inProgress.answers
                    }
                });
            }
            // Expired in-progress attempt -> auto-submit before checking retake eligibility
            await gradeAndFinalizeAttempt(quiz, student, inProgress, inProgress.answers, true);
            inProgress = null;
        }

        const hasSubmitted = existingAttempts.some(a => a.status !== 'In Progress') || Boolean(existingAttempts.length > 0 && !inProgress);
        if (hasSubmitted && !quiz.allowRetake) {
            return res.status(400).json({ success: false, message: 'You have already attempted this quiz' });
        }

        const nextAttemptNo = existingAttempts.length > 0 ? existingAttempts[0].attemptNumber + 1 : 1;
        const expiresAt = new Date(now.getTime() + Number(quiz.duration) * 60000);

        let attempt;
        try {
            attempt = await QuizAttempt.create({
                quiz: quiz._id,
                student: student._id,
                attemptNumber: nextAttemptNo,
                answers: [],
                startedAt: now,
                expiresAt,
                totalMarks: quiz.totalMarks,
                status: 'In Progress'
            });
        } catch (err) {
            if (err?.code === 11000) {
                return res.status(409).json({ success: false, message: 'Quiz attempt already started' });
            }
            throw err;
        }

        res.status(201).json({
            success: true,
            data: {
                attemptId: attempt._id,
                quiz: stripCorrectAnswers(quiz),
                startedAt: attempt.startedAt,
                expiresAt: attempt.expiresAt,
                remainingSeconds: Number(quiz.duration) * 60,
                savedAnswers: []
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to start quiz' });
    }
};

// @desc  Submit quiz answers (server-side timer & grading)
// @route POST /api/quizzes/:id/submit
const submitQuiz = async (req, res) => {
    try {
        if (!isValidObjectId(String(req.params.id || ''))) {
            return res.status(400).json({ success: false, message: 'Invalid quiz ID' });
        }
        const student = await Student.findOne({ userId: req.user._id, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });

        const quiz = await Quiz.findById(req.params.id);
        if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

        const attemptQuery = { quiz: quiz._id, student: student._id };
        if (req.body.attemptId && isValidObjectId(String(req.body.attemptId))) {
            attemptQuery._id = req.body.attemptId;
        }
        const attempt = await QuizAttempt.findOne(attemptQuery).sort({ attemptNumber: -1 });
        if (!attempt) {
            return res.status(404).json({ success: false, message: 'No active quiz attempt found' });
        }
        if (attempt.status !== 'In Progress') {
            return res.status(400).json({ success: false, message: 'Quiz has already been submitted' });
        }

        const now = new Date();
        const isExpired = now > new Date(new Date(attempt.expiresAt).getTime() + GRACE_MS);
        const isAuto = Boolean(req.body.autoSubmitted) || isExpired;

        const finalized = await gradeAndFinalizeAttempt(quiz, student, attempt, req.body.answers, isAuto);
        if (!finalized) {
            return res.status(400).json({ success: false, message: 'Quiz already submitted' });
        }

        res.json({
            success: true,
            message: isAuto ? 'Quiz auto-submitted' : 'Quiz submitted successfully',
            data: {
                _id: finalized._id,
                status: finalized.status,
                submittedAt: finalized.submittedAt,
                timeTaken: finalized.timeTaken,
                ...(quiz.showResults ? {
                    obtainedMarks: finalized.obtainedMarks,
                    totalMarks: finalized.totalMarks,
                    percentage: finalized.percentage,
                    result: finalized.result
                } : {})
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to submit quiz' });
    }
};

module.exports = {
    createQuiz,
    getQuizzes,
    getQuizById,
    updateQuiz,
    deleteQuiz,
    publishQuiz,
    getQuizAttempts,
    getQuizResults,
    startQuiz,
    submitQuiz,
    getStudentQuizzes,
    getStudentAttempts
};
