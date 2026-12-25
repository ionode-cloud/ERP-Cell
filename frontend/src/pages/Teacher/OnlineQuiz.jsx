import BookStackLoader from '../../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Plus, Edit2, Trash2, Eye, BarChart2, Send, CheckCircle, X } from 'lucide-react';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';

const STATUS_STYLE = {
    Draft: { background: '#fef9c3', color: '#854d0e' },
    Published: { background: '#d1fae5', color: '#065f46' },
    Completed: { background: '#dbeafe', color: '#1e40af' }
};

export default function TeacherOnlineQuiz() {
    const navigate = useNavigate();
    const [quizzes, setQuizzes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState('');
    const [previewQuiz, setPreviewQuiz] = useState(null);
    const pagination = usePagination(quizzes, 10);

    const fetchQuizzes = useCallback(async () => {
        try {
            const url = filterStatus ? `/quizzes?status=${filterStatus}` : '/quizzes';
            const res = await api.get(url);
            setQuizzes(res.data.data || []);
        } catch {
            toast.error('Failed to load quizzes');
        } finally {
            setLoading(false);
        }
    }, [filterStatus]);

    useEffect(() => { fetchQuizzes(); }, [fetchQuizzes]);

    const handlePublish = async (id) => {
        try {
            await api.post(`/quizzes/${id}/publish`);
            toast.success('Quiz published to students');
            fetchQuizzes();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Publish failed');
        }
    };

    const handleMarkCompleted = async (id) => {
        try {
            await api.put(`/quizzes/${id}`, { status: 'Completed' });
            toast.success('Quiz marked as completed');
            fetchQuizzes();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Update failed');
        }
    };

    const handleToggleResults = async (q) => {
        try {
            await api.put(`/quizzes/${q._id}`, { showResults: !q.showResults });
            toast.success(q.showResults ? 'Results hidden from students' : 'Results enabled for students');
            fetchQuizzes();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Update failed');
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this quiz?')) return;
        try {
            await api.delete(`/quizzes/${id}`);
            toast.success('Quiz deleted');
            fetchQuizzes();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Delete failed');
        }
    };

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Online Quiz</h1>
                    <p className="page-subtitle">Create, publish, and evaluate online quizzes for your assigned classes</p>
                </div>
                <button className="btn-primary" onClick={() => navigate('/teacher-quizzes/create')}>
                    <Plus size={18} /> Create Quiz
                </button>
            </div>

            <div className="card admin-table-card">
                <div className="table-toolbar">
                    <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
                        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 'auto' }}>
                            <option value="">All Statuses</option>
                            <option value="Draft">Draft</option>
                            <option value="Published">Published</option>
                            <option value="Completed">Completed</option>
                        </select>
                    </div>
                    <span className="text-muted-sm">{quizzes.length} quiz(zes)</span>
                </div>

                {loading ? (
                    <div className="table-loading"><BookStackLoader /></div>
                ) : (
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Title</th>
                                    <th>Subject / Class</th>
                                    <th>Marks (Pass)</th>
                                    <th>Schedule</th>
                                    <th>Questions</th>
                                    <th>Attempts</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {quizzes.length === 0 ? (
                                    <tr><td colSpan={8} className="empty-row">No quizzes created yet</td></tr>
                                ) : (
                                    pagination.paginatedItems.map(q => (
                                        <tr key={q._id}>
                                            <td style={{ fontWeight: 600 }}>{q.title}</td>
                                            <td>
                                                <div>{q.subject}</div>
                                                <div className="text-muted-sm">
                                                    Sem {q.semester}
                                                    {q.className && q.className !== 'ALL' ? ` · ${q.className}${q.section && q.section !== 'ALL' ? `-${q.section}` : ''}` : ''}
                                                </div>
                                            </td>
                                            <td>{q.totalMarks} ({q.passMarks})</td>
                                            <td>
                                                <div>{new Date(q.startDate).toLocaleDateString()} - {new Date(q.endDate).toLocaleDateString()}</div>
                                                <div className="text-muted-sm">{q.startTime} · {q.duration} mins</div>
                                            </td>
                                            <td>{q.questions?.length || 0}</td>
                                            <td>{q.attemptCount ?? 0}</td>
                                            <td>
                                                <span className="badge badge-sm" style={STATUS_STYLE[q.status] || {}}>
                                                    {q.status}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="action-btns">
                                                    <button className="btn-icon btn-edit" title="Preview" onClick={() => setPreviewQuiz(q)}>
                                                        <Eye size={14} />
                                                    </button>
                                                    {q.status === 'Draft' && (
                                                        <>
                                                            <button
                                                                className="btn-icon btn-edit"
                                                                title="Edit Draft"
                                                                onClick={() => navigate(`/teacher-quizzes/edit/${q._id}`)}
                                                            >
                                                                <Edit2 size={14} />
                                                            </button>
                                                            <button
                                                                className="btn-icon btn-key"
                                                                title="Publish Quiz"
                                                                onClick={() => handlePublish(q._id)}
                                                            >
                                                                <Send size={14} />
                                                            </button>
                                                        </>
                                                    )}
                                                    {q.status !== 'Draft' && (
                                                        <button
                                                            className="btn-icon btn-edit"
                                                            title="View Results & Participation"
                                                            onClick={() => navigate(`/teacher-quizzes/${q._id}/results`)}
                                                        >
                                                            <BarChart2 size={14} />
                                                        </button>
                                                    )}
                                                    {q.status === 'Published' && (
                                                        <button
                                                            className="btn-icon btn-key"
                                                            title="Mark Completed"
                                                            onClick={() => handleMarkCompleted(q._id)}
                                                        >
                                                            <CheckCircle size={14} />
                                                        </button>
                                                    )}
                                                    {q.status !== 'Draft' && (
                                                        <button
                                                            className="btn-xs btn-secondary"
                                                            onClick={() => handleToggleResults(q)}
                                                            title="Toggle student result visibility"
                                                        >
                                                            {q.showResults ? 'Results: ON' : 'Results: OFF'}
                                                        </button>
                                                    )}
                                                    <button className="btn-icon btn-delete" title="Delete" onClick={() => handleDelete(q._id)}>
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && <TablePagination pagination={pagination} />}
            </div>

            {/* Quiz Preview Modal */}
            {previewQuiz && (
                <div className="modal-overlay" onClick={() => setPreviewQuiz(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 680 }}>
                        <div className="modal-header">
                            <h2>Preview: {previewQuiz.title}</h2>
                            <button className="modal-close" onClick={() => setPreviewQuiz(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <p className="text-muted-sm">
                                {previewQuiz.subject} · Sem {previewQuiz.semester} ({previewQuiz.className}-{previewQuiz.section}) ·
                                Total {previewQuiz.totalMarks} marks · Pass {previewQuiz.passMarks} · {previewQuiz.duration} mins
                            </p>
                            {previewQuiz.instructions && (
                                <div style={{ padding: '.75rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border)' }}>
                                    <strong>Instructions:</strong> {previewQuiz.instructions}
                                </div>
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem', maxHeight: 380, overflowY: 'auto' }}>
                                {(previewQuiz.questions || []).map((q, idx) => (
                                    <div key={idx} style={{ padding: '.85rem', borderRadius: 8, border: '1px solid var(--border)' }}>
                                        <div style={{ fontWeight: 600, marginBottom: '.4rem' }}>
                                            Q{idx + 1}. {q.questionText} <span className="text-muted-sm">({q.marks} marks)</span>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.4rem' }}>
                                            {(q.options || []).map((opt, oi) => (
                                                <div
                                                    key={oi}
                                                    style={{
                                                        padding: '.4rem .6rem',
                                                        borderRadius: 6,
                                                        fontSize: '.85rem',
                                                        background: oi === q.correctAnswer ? '#d1fae5' : '#f8fafc',
                                                        border: oi === q.correctAnswer ? '1px solid #059669' : '1px solid var(--border)'
                                                    }}
                                                >
                                                    {String.fromCharCode(65 + oi)}. {opt}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
