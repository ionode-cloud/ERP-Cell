import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Users, CheckCircle, Clock, Award } from 'lucide-react';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';

export default function QuizResults() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const attemptsPagination = usePagination(data?.attempts || [], 10);
    const pendingPagination = usePagination(data?.pendingStudents || [], 10);

    useEffect(() => {
        api.get(`/quizzes/${id}/results`)
            .then(res => setData(res.data.data))
            .catch(() => {
                toast.error('Failed to load quiz results');
                navigate('/teacher-quizzes');
            })
            .finally(() => setLoading(false));
    }, [id, navigate]);

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;
    if (!data) return null;

    const { quiz, summary, attempts, pendingStudents } = data;

    return (
        <div className="page">
            <div className="page-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem' }}>
                    <button className="btn-secondary btn-sm" onClick={() => navigate('/teacher-quizzes')}>
                        <ArrowLeft size={16} /> Back
                    </button>
                    <div>
                        <h1 className="page-title">{quiz.title} — Results</h1>
                        <p className="page-subtitle">
                            {quiz.subject} · {quiz.branch?.name} · Sem {quiz.semester}
                            {quiz.className && quiz.className !== 'ALL' ? ` (${quiz.className}${quiz.section && quiz.section !== 'ALL' ? `-${quiz.section}` : ''})` : ''}
                        </p>
                    </div>
                </div>
            </div>

            {/* Summary KPIs */}
            <div className="stats-grid">
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#4f46e5' }}><Users size={22} color="#fff" /></div>
                    <div><div className="stat-value">{summary.submittedCount} / {summary.totalEligible}</div><div className="stat-label">Submitted</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#d97706' }}><Clock size={22} color="#fff" /></div>
                    <div><div className="stat-value">{summary.pendingCount}</div><div className="stat-label">Pending Students</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#059669' }}><CheckCircle size={22} color="#fff" /></div>
                    <div><div className="stat-value">{summary.passCount} / {summary.failCount}</div><div className="stat-label">Pass / Fail</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#0891b2' }}><Award size={22} color="#fff" /></div>
                    <div><div className="stat-value">{summary.averageMarks} / {quiz.totalMarks}</div><div className="stat-label">Avg Score (Max {summary.highestMarks})</div></div>
                </div>
            </div>

            {/* Submitted Students */}
            <div className="card admin-table-card">
                <h2 className="card-title" style={{ marginBottom: '1rem' }}>Submitted Students ({attempts.length})</h2>
                <div className="table-wrapper">
                    <table className="data-table admin-modern-table">
                        <thead>
                            <tr>
                                <th>Student</th>
                                <th>Roll No</th>
                                <th>Score</th>
                                <th>Percentage</th>
                                <th>Result</th>
                                <th>Status</th>
                                <th>Submitted At</th>
                            </tr>
                        </thead>
                        <tbody>
                            {attempts.length === 0 ? (
                                <tr><td colSpan={7} className="empty-row">No submissions yet</td></tr>
                            ) : (
                                attemptsPagination.paginatedItems.map(a => (
                                    <tr key={a._id}>
                                        <td style={{ fontWeight: 600 }}>{a.student?.name}</td>
                                        <td>{a.student?.rollNo}</td>
                                        <td>{a.obtainedMarks} / {a.totalMarks}</td>
                                        <td>{a.percentage}%</td>
                                        <td>
                                            <span
                                                className="badge badge-sm"
                                                style={{
                                                    background: a.result === 'Pass' ? '#d1fae5' : '#fee2e2',
                                                    color: a.result === 'Pass' ? '#065f46' : '#991b1b'
                                                }}
                                            >
                                                {a.result}
                                            </span>
                                        </td>
                                        <td>{a.status}</td>
                                        <td className="text-muted-sm">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : '—'}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                {attempts.length > 0 && <TablePagination pagination={attemptsPagination} />}
            </div>

            {/* Pending Students */}
            <div className="card admin-table-card">
                <h2 className="card-title" style={{ marginBottom: '1rem' }}>Pending Students ({pendingStudents.length})</h2>
                <div className="table-wrapper">
                    <table className="data-table admin-modern-table">
                        <thead>
                            <tr><th>Student</th><th>Roll No</th><th>Email</th></tr>
                        </thead>
                        <tbody>
                            {pendingStudents.length === 0 ? (
                                <tr><td colSpan={3} className="empty-row">All eligible students have submitted</td></tr>
                            ) : (
                                pendingPagination.paginatedItems.map(s => (
                                    <tr key={s._id}>
                                        <td style={{ fontWeight: 600 }}>{s.name}</td>
                                        <td>{s.rollNo}</td>
                                        <td className="text-muted-sm">{s.email}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                {pendingStudents.length > 0 && <TablePagination pagination={pendingPagination} />}
            </div>
        </div>
    );
}
