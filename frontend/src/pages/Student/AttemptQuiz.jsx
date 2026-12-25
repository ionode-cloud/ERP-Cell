import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Clock, ChevronLeft, ChevronRight, CheckCircle, AlertTriangle, Send } from 'lucide-react';

function formatTimer(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AttemptQuiz() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [loading, setLoading] = useState(true);
    const [quiz, setQuiz] = useState(null);
    const [attemptId, setAttemptId] = useState(null);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [answers, setAnswers] = useState({}); // { questionId: selectedOptionIndex }
    const [remaining, setRemaining] = useState(0);
    const [reviewMode, setReviewMode] = useState(false);
    const [confirmModal, setConfirmModal] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const submittedRef = useRef(false);

    useEffect(() => {
        api.post(`/quizzes/${id}/start`)
            .then((res) => {
                const d = res.data.data;
                setQuiz(d.quiz);
                setAttemptId(d.attemptId);
                setRemaining(d.remainingSeconds ?? (d.quiz.duration * 60));
                if (Array.isArray(d.savedAnswers)) {
                    const map = {};
                    d.savedAnswers.forEach(a => {
                        if (a.selectedOption !== null && a.selectedOption !== undefined) {
                            map[a.questionId] = a.selectedOption;
                        }
                    });
                    setAnswers(map);
                }
            })
            .catch((err) => {
                toast.error(err?.response?.data?.message || 'Unable to start quiz');
                navigate('/student-quizzes');
            })
            .finally(() => setLoading(false));
    }, [id, navigate]);

    const submitQuiz = useCallback(async (isAuto = false) => {
        if (submittedRef.current || !quiz) return;
        submittedRef.current = true;
        setSubmitting(true);
        try {
            const formattedAnswers = (quiz.questions || []).map(q => ({
                questionId: q._id,
                selectedOption: answers[q._id] !== undefined ? answers[q._id] : null
            }));
            await api.post(`/quizzes/${id}/submit`, {
                attemptId,
                answers: formattedAnswers,
                autoSubmitted: isAuto
            });
            toast.success(isAuto ? 'Time expired — quiz auto-submitted' : 'Quiz submitted successfully');
            navigate('/student-quizzes');
        } catch (err) {
            submittedRef.current = false;
            toast.error(err?.response?.data?.message || 'Submission failed');
        } finally {
            setSubmitting(false);
            setConfirmModal(false);
        }
    }, [answers, attemptId, id, navigate, quiz]);

    useEffect(() => {
        if (!quiz || submittedRef.current) return;
        const timer = setInterval(() => {
            setRemaining((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    submitQuiz(true);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [quiz, submitQuiz]);

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;
    if (!quiz) return null;

    const questions = quiz.questions || [];
    const currentQ = questions[currentIdx];
    const answeredCount = questions.filter(q => answers[q._id] !== undefined).length;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{quiz.title}</h1>
                    <p className="page-subtitle">
                        {quiz.subject} · Total Marks: {quiz.totalMarks} · Answered {answeredCount} / {questions.length}
                    </p>
                </div>
                <div
                    className="badge"
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '.5rem 1rem',
                        fontSize: '1rem',
                        fontWeight: 700,
                        background: remaining < 60 ? '#fee2e2' : '#eef2ff',
                        color: remaining < 60 ? '#dc2626' : '#4f46e5'
                    }}
                >
                    <Clock size={18} /> {formatTimer(remaining)}
                </div>
            </div>

            {quiz.instructions && (
                <div className="card" style={{ padding: '.85rem 1.25rem', marginBottom: '1rem', background: '#f8fafc' }}>
                    <strong>Instructions:</strong> {quiz.instructions}
                </div>
            )}

            <div className="quiz-attempt-layout">
                {/* Main Question / Review Area */}
                <div className="card">
                    {!reviewMode && currentQ ? (
                        <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
                                <span className="badge badge-sm" style={{ background: '#eef2ff', color: '#4f46e5' }}>
                                    Question {currentIdx + 1} of {questions.length}
                                </span>
                                <span className="text-muted-sm">{currentQ.marks} mark(s)</span>
                            </div>

                            <h2 style={{ fontSize: '1.1rem', marginBottom: '1.25rem' }}>{currentQ.questionText}</h2>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem', marginBottom: '1.5rem' }}>
                                {currentQ.options.map((opt, oi) => {
                                    const selected = answers[currentQ._id] === oi;
                                    return (
                                        <button
                                            key={oi}
                                            type="button"
                                            onClick={() => setAnswers(prev => ({ ...prev, [currentQ._id]: oi }))}
                                            style={{
                                                textAlign: 'left',
                                                padding: '.85rem 1rem',
                                                borderRadius: 10,
                                                border: selected ? '2px solid var(--primary)' : '1.5px solid var(--border)',
                                                background: selected ? '#eef2ff' : '#fff',
                                                color: 'var(--text)',
                                                fontWeight: selected ? 600 : 400
                                            }}
                                        >
                                            <span style={{ marginRight: 10, fontWeight: 700 }}>{String.fromCharCode(65 + oi)}.</span>
                                            {opt}
                                        </button>
                                    );
                                })}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={currentIdx === 0}
                                    onClick={() => setCurrentIdx(i => Math.max(0, i - 1))}
                                >
                                    <ChevronLeft size={16} /> Previous
                                </button>
                                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                                    <button type="button" className="btn-secondary" onClick={() => setReviewMode(true)}>
                                        Review Answers
                                    </button>
                                    {currentIdx < questions.length - 1 ? (
                                        <button
                                            type="button"
                                            className="btn-primary"
                                            onClick={() => setCurrentIdx(i => Math.min(questions.length - 1, i + 1))}
                                        >
                                            Next <ChevronRight size={16} />
                                        </button>
                                    ) : (
                                        <button type="button" className="btn-primary" onClick={() => setConfirmModal(true)}>
                                            <Send size={16} /> Submit Quiz
                                        </button>
                                    )}
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <h2 className="card-title" style={{ marginBottom: '1rem' }}>Review Your Answers</h2>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '.65rem', marginBottom: '1.25rem' }}>
                                {questions.map((q, idx) => {
                                    const ans = answers[q._id];
                                    return (
                                        <div
                                            key={q._id}
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                padding: '.75rem',
                                                borderRadius: 8,
                                                border: '1px solid var(--border)'
                                            }}
                                        >
                                            <div>
                                                <div style={{ fontWeight: 600 }}>Q{idx + 1}. {q.questionText}</div>
                                                <div className="text-muted-sm">
                                                    {ans !== undefined
                                                        ? `Selected: Option ${String.fromCharCode(65 + ans)} (${q.options[ans]})`
                                                        : 'Not answered'}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                className="btn-secondary btn-xs"
                                                onClick={() => { setCurrentIdx(idx); setReviewMode(false); }}
                                            >
                                                Change
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', flexWrap: 'wrap' }}>
                                <button type="button" className="btn-secondary" onClick={() => setReviewMode(false)}>
                                    Back to Questions
                                </button>
                                <button type="button" className="btn-primary" onClick={() => setConfirmModal(true)}>
                                    <Send size={16} /> Final Submit
                                </button>
                            </div>
                        </>
                    )}
                </div>

                {/* Question Navigator Sidebar */}
                <div className="card">
                    <h3 className="card-title" style={{ marginBottom: '.85rem' }}>Questions</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '.5rem', marginBottom: '1rem' }}>
                        {questions.map((q, idx) => {
                            const isAnswered = answers[q._id] !== undefined;
                            const isCurrent = !reviewMode && idx === currentIdx;
                            return (
                                <button
                                    key={q._id}
                                    type="button"
                                    onClick={() => { setCurrentIdx(idx); setReviewMode(false); }}
                                    style={{
                                        padding: '.5rem',
                                        borderRadius: 8,
                                        fontWeight: 600,
                                        border: isCurrent ? '2px solid var(--primary)' : '1px solid var(--border)',
                                        background: isAnswered ? '#d1fae5' : '#f8fafc',
                                        color: isAnswered ? '#065f46' : 'var(--text)'
                                    }}
                                >
                                    {idx + 1}
                                </button>
                            );
                        })}
                    </div>
                    <button type="button" className="btn-primary btn-block" onClick={() => setConfirmModal(true)}>
                        <CheckCircle size={16} /> Submit Quiz
                    </button>
                </div>
            </div>

            {/* Confirmation Modal */}
            {confirmModal && (
                <div className="modal-overlay" onClick={() => !submitting && setConfirmModal(false)}>
                    <div className="modal modal-sm" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Confirm Submission</h2>
                        </div>
                        <div className="modal-form">
                            <p style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <AlertTriangle size={20} color="#d97706" />
                                You have answered {answeredCount} of {questions.length} questions. Submit now? Answers cannot be changed afterward.
                            </p>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" disabled={submitting} onClick={() => setConfirmModal(false)}>
                                    Cancel
                                </button>
                                <button type="button" className="btn-primary" disabled={submitting} onClick={() => submitQuiz(false)}>
                                    {submitting ? 'Submitting...' : 'Confirm & Submit'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
