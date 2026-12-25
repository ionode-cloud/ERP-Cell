import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Play, Clock, CheckCircle, Calendar, BookOpen } from 'lucide-react';

function QuizCard({ quiz, category, onStart }) {
    const attempt = quiz.attempt;
    const isAttempted = Boolean(quiz.attempted && !quiz.allowRetake);

    return (
        <div className="card" style={{ marginBottom: 0 }}>
            <div className="card-header-row" style={{ marginBottom: '.6rem' }}>
                <div>
                    <h3 className="card-title">{quiz.title}</h3>
                    <div className="text-muted-sm">{quiz.subject} · {quiz.teacher?.name || 'Faculty'}</div>
                </div>
                {isAttempted ? (
                    <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af' }}>
                        Already Attempted
                    </span>
                ) : (
                    <span
                        className="badge badge-sm"
                        style={{
                            background: category === 'available' ? '#d1fae5' : category === 'upcoming' ? '#fef9c3' : '#f1f5f9',
                            color: category === 'available' ? '#065f46' : category === 'upcoming' ? '#854d0e' : '#475569'
                        }}
                    >
                        {category === 'available' ? 'Available' : category === 'upcoming' ? 'Upcoming' : quiz.status}
                    </span>
                )}
            </div>

            <div className="text-muted-sm" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.4rem', marginBottom: '.85rem' }}>
                <span>Total Marks: <strong>{quiz.totalMarks}</strong></span>
                <span>Pass Marks: <strong>{quiz.passMarks}</strong></span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={13} /> {quiz.duration} mins
                </span>
                <span>Questions: <strong>{quiz.questionCount}</strong></span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, gridColumn: '1 / -1' }}>
                    <Calendar size={13} /> {new Date(quiz.startDate).toLocaleDateString()} ({quiz.startTime}) — {new Date(quiz.endDate).toLocaleDateString()}
                </span>
            </div>

            {attempt && (
                <div style={{ padding: '.65rem', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--border)', marginBottom: '.75rem', fontSize: '.85rem' }}>
                    <div><strong>Submitted:</strong> {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : '—'}</div>
                    {quiz.showResults && attempt.obtainedMarks !== undefined ? (
                        <div style={{ display: 'flex', gap: '1rem', marginTop: 4 }}>
                            <span>Score: <strong>{attempt.obtainedMarks} / {attempt.totalMarks}</strong> ({attempt.percentage}%)</span>
                            <span style={{ fontWeight: 700, color: attempt.result === 'Pass' ? '#059669' : '#dc2626' }}>
                                {attempt.result}
                            </span>
                        </div>
                    ) : (
                        <div className="text-muted-sm" style={{ marginTop: 4 }}>Results pending teacher release</div>
                    )}
                </div>
            )}

            {category === 'available' && (!quiz.attempted || quiz.allowRetake) && (
                <button className="btn-primary btn-block" onClick={() => onStart(quiz._id)}>
                    <Play size={15} /> {quiz.inProgress ? 'Resume Quiz' : 'Start Quiz'}
                </button>
            )}
            {category === 'upcoming' && (
                <div className="text-muted-sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <BookOpen size={14} /> Opens on {new Date(quiz.startDate).toLocaleDateString()} at {quiz.startTime}
                </div>
            )}
            {category === 'completed' && isAttempted && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#059669', fontSize: '.85rem', fontWeight: 600 }}>
                    <CheckCircle size={15} /> Submission Recorded
                </div>
            )}
        </div>
    );
}

export default function StudentOnlineQuiz() {
    const navigate = useNavigate();
    const [data, setData] = useState({ upcoming: [], available: [], completed: [] });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        api.get('/quizzes/student/my-quizzes')
            .then(res => setData(res.data.data || { upcoming: [], available: [], completed: [] }))
            .catch(() => toast.error('Failed to load quizzes'))
            .finally(() => setLoading(false));
    }, []);

    const handleStart = (quizId) => navigate(`/student-quizzes/${quizId}/attempt`);

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Online Quiz</h1>
                    <p className="page-subtitle">Quizzes assigned to your class — attempt available quizzes within the scheduled time</p>
                </div>
            </div>

            {/* 1. Available Quizzes */}
            <h2 className="card-title" style={{ marginBottom: '.75rem' }}>Available Quizzes ({data.available.length})</h2>
            {data.available.length === 0 ? (
                <div className="card"><p className="text-muted-sm">No quizzes available to attempt right now.</p></div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                    {data.available.map(q => <QuizCard key={q._id} quiz={q} category="available" onStart={handleStart} />)}
                </div>
            )}

            {/* 2. Upcoming Quizzes */}
            <h2 className="card-title" style={{ marginBottom: '.75rem' }}>Upcoming Quizzes ({data.upcoming.length})</h2>
            {data.upcoming.length === 0 ? (
                <div className="card"><p className="text-muted-sm">No upcoming quizzes scheduled.</p></div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                    {data.upcoming.map(q => <QuizCard key={q._id} quiz={q} category="upcoming" onStart={handleStart} />)}
                </div>
            )}

            {/* 3. Completed Quizzes */}
            <h2 className="card-title" style={{ marginBottom: '.75rem' }}>Completed Quizzes ({data.completed.length})</h2>
            {data.completed.length === 0 ? (
                <div className="card"><p className="text-muted-sm">No completed quizzes yet.</p></div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1rem' }}>
                    {data.completed.map(q => <QuizCard key={q._id} quiz={q} category="completed" onStart={handleStart} />)}
                </div>
            )}
        </div>
    );
}
