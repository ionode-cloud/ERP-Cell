import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Save, Send, SkipForward, Eye, Edit2, Trash2, X } from 'lucide-react';

const emptyQuestion = {
    questionText: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correctAnswer: '0',
    marks: '1'
};

export default function QuizCreate() {
    const { id } = useParams();
    const isEdit = Boolean(id);
    const navigate = useNavigate();

    const [teacherProfile, setTeacherProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showPreview, setShowPreview] = useState(false);

    const [form, setForm] = useState({
        title: '',
        branch: '',
        semester: '1',
        subject: '',
        totalMarks: '10',
        passMarks: '4',
        duration: '30',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date().toISOString().slice(0, 10),
        startTime: '09:00',
        instructions: '',
        status: 'Draft',
        allowRetake: false,
        showResults: true
    });

    const [questions, setQuestions] = useState([]);
    const [qDraft, setQDraft] = useState(emptyQuestion);
    const [editQIdx, setEditQIdx] = useState(null);

    useEffect(() => {
        const init = async () => {
            try {
                const profRes = await api.get('/teachers/me');
                const prof = profRes.data.data;
                setTeacherProfile(prof);

                const teacherBranchId = prof?.branch?._id || prof?.branch || '';
                const teacherSubjects = Array.isArray(prof?.subjects) ? prof.subjects : prof?.subjects ? [prof.subjects] : [];

                if (isEdit) {
                    const qRes = await api.get(`/quizzes/${id}`);
                    const qz = qRes.data.data;
                    setForm({
                        title: qz.title || '',
                        branch: qz.branch?._id || qz.branch || teacherBranchId,
                        semester: String(qz.semester || 1),
                        subject: qz.subject || teacherSubjects[0] || '',
                        totalMarks: String(qz.totalMarks || 10),
                        passMarks: String(qz.passMarks ?? 4),
                        duration: String(qz.duration || 30),
                        startDate: qz.startDate ? new Date(qz.startDate).toISOString().slice(0, 10) : '',
                        endDate: qz.endDate ? new Date(qz.endDate).toISOString().slice(0, 10) : '',
                        startTime: qz.startTime || '09:00',
                        instructions: qz.instructions || '',
                        status: qz.status || 'Draft',
                        allowRetake: Boolean(qz.allowRetake),
                        showResults: qz.showResults !== false
                    });
                    setQuestions(qz.questions || []);
                } else {
                    setForm(prev => ({
                        ...prev,
                        branch: teacherBranchId,
                        subject: teacherSubjects[0] || ''
                    }));
                }
            } catch (err) {
                toast.error(err?.response?.data?.message || 'Failed to load quiz form');
                navigate('/teacher-quizzes');
            } finally {
                setLoading(false);
            }
        };
        init();
    }, [id, isEdit, navigate]);

    const subjects = Array.isArray(teacherProfile?.subjects)
        ? teacherProfile.subjects
        : teacherProfile?.subjects ? [teacherProfile.subjects] : [];

    const totalQuestionMarks = questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);

    const handleAddOrUpdateQuestion = () => {
        const options = [qDraft.optionA.trim(), qDraft.optionB.trim(), qDraft.optionC.trim(), qDraft.optionD.trim()];
        if (!qDraft.questionText.trim()) return toast.error('Enter question text');
        if (options.some(o => !o)) return toast.error('All four answer options (A, B, C, D) are required');
        const marks = Number(qDraft.marks);
        if (!Number.isFinite(marks) || marks <= 0) return toast.error('Question marks must be greater than 0');

        const newItem = {
            questionText: qDraft.questionText.trim(),
            options,
            correctAnswer: Number(qDraft.correctAnswer),
            marks
        };

        if (editQIdx !== null) {
            setQuestions(prev => prev.map((item, idx) => idx === editQIdx ? { ...item, ...newItem } : item));
            setEditQIdx(null);
            toast.success('Question updated');
        } else {
            setQuestions(prev => [...prev, newItem]);
            toast.success('Question added');
        }
        setQDraft(emptyQuestion);
    };

    const handleSkipQuestion = () => {
        setQDraft(emptyQuestion);
        setEditQIdx(null);
    };

    const handleEditQuestion = (idx) => {
        const q = questions[idx];
        setEditQIdx(idx);
        setQDraft({
            questionText: q.questionText,
            optionA: q.options[0] || '',
            optionB: q.options[1] || '',
            optionC: q.options[2] || '',
            optionD: q.options[3] || '',
            correctAnswer: String(q.correctAnswer ?? 0),
            marks: String(q.marks ?? 1)
        });
    };

    const handleDeleteQuestion = (idx) => {
        setQuestions(prev => prev.filter((_, i) => i !== idx));
        if (editQIdx === idx) handleSkipQuestion();
    };

    const persistQuiz = async (targetStatus) => {
        if (!form.title.trim()) return toast.error('Quiz title is required');
        if (!form.subject) return toast.error('Subject is required');

        const payload = {
            title: form.title.trim(),
            branch: form.branch,
            semester: Number(form.semester),
            className: 'ALL',
            section: 'ALL',
            subject: form.subject,
            totalMarks: Number(form.totalMarks),
            passMarks: Number(form.passMarks),
            duration: Number(form.duration),
            startDate: form.startDate,
            endDate: form.endDate,
            startTime: form.startTime,
            instructions: form.instructions,
            questions,
            status: 'Draft',
            allowRetake: form.allowRetake,
            showResults: form.showResults
        };

        setSaving(true);
        try {
            let quizId = id;
            if (isEdit) {
                await api.put(`/quizzes/${id}`, payload);
            } else {
                const res = await api.post('/quizzes', payload);
                quizId = res.data.data._id;
            }

            if (targetStatus === 'Published') {
                await api.post(`/quizzes/${quizId}/publish`);
                toast.success('Quiz published successfully');
            } else {
                toast.success('Quiz saved as draft');
            }
            navigate('/teacher-quizzes');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save quiz');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    return (
        <div className="page">
            <div className="page-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem' }}>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => navigate('/teacher-quizzes')}>
                        <ArrowLeft size={16} /> Back
                    </button>
                    <div>
                        <h1 className="page-title">{isEdit ? 'Edit Quiz' : 'Create Online Quiz'}</h1>
                        <p className="page-subtitle">{teacherProfile?.branch?.name}</p>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn-secondary" onClick={() => setShowPreview(true)}>
                        <Eye size={16} /> Preview
                    </button>
                    <button type="button" className="btn-secondary" disabled={saving} onClick={() => persistQuiz('Draft')}>
                        <Save size={16} /> Save
                    </button>
                    <button type="button" className="btn-primary" disabled={saving} onClick={() => persistQuiz('Published')}>
                        <Send size={16} /> Submit / Publish Quiz
                    </button>
                </div>
            </div>

            {/* Quiz Details Card */}
            <div className="card">
                <h2 className="card-title" style={{ marginBottom: '1rem' }}>Quiz Configuration</h2>
                <div className="form-grid-2">
                    <div className="form-group">
                        <label>Quiz Title *</label>
                        <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Unit 1 DBMS Quiz" />
                    </div>
                    <div className="form-group">
                        <label>Branch</label>
                        <input value={teacherProfile?.branch?.name || ''} disabled />
                    </div>
                    <div className="form-group">
                        <label>Semester *</label>
                        <select value={form.semester} onChange={e => setForm({ ...form, semester: e.target.value })}>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map(s => <option key={s} value={s}>Semester {s}</option>)}
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Subject Name *</label>
                        {subjects.length > 0 ? (
                            <select value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}>
                                <option value="">Select Subject</option>
                                {subjects.map((s, i) => <option key={i} value={s}>{s}</option>)}
                            </select>
                        ) : (
                            <input value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="Subject name" />
                        )}
                    </div>
                    <div className="form-group">
                        <label>Total Marks *</label>
                        <input type="number" min="1" value={form.totalMarks} onChange={e => setForm({ ...form, totalMarks: e.target.value })} />
                    </div>
                    <div className="form-group">
                        <label>Pass Marks *</label>
                        <input type="number" min="0" value={form.passMarks} onChange={e => setForm({ ...form, passMarks: e.target.value })} />
                    </div>
                    <div className="form-group">
                        <label>Duration (minutes) *</label>
                        <input type="number" min="1" max="300" value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} />
                    </div>
                    <div className="form-group">
                        <label>Start Time *</label>
                        <input type="time" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} />
                    </div>
                    <div className="form-group">
                        <label>Start Date *</label>
                        <input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
                    </div>
                    <div className="form-group">
                        <label>End Date *</label>
                        <input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
                    </div>
                </div>
                <div className="form-group" style={{ marginTop: '.75rem' }}>
                    <label>Instructions (Optional)</label>
                    <textarea rows={2} value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })} placeholder="Guidelines for students..." />
                </div>
                <div style={{ display: 'flex', gap: '1.5rem', marginTop: '.75rem', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: 'auto', cursor: 'pointer' }}>
                        <input type="checkbox" style={{ width: 'auto' }} checked={form.showResults} onChange={e => setForm({ ...form, showResults: e.target.checked })} />
                        Show Results to Students
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: 'auto', cursor: 'pointer' }}>
                        <input type="checkbox" style={{ width: 'auto' }} checked={form.allowRetake} onChange={e => setForm({ ...form, allowRetake: e.target.checked })} />
                        Allow Retakes
                    </label>
                </div>
            </div>

            {/* Question Builder */}
            <div className="card">
                <div className="card-header-row" style={{ marginBottom: '1rem' }}>
                    <h2 className="card-title">{editQIdx !== null ? `Edit Question #${editQIdx + 1}` : 'Add Question'}</h2>
                    <span
                        className="badge badge-sm"
                        style={{
                            background: totalQuestionMarks === Number(form.totalMarks) ? '#d1fae5' : '#fef9c3',
                            color: totalQuestionMarks === Number(form.totalMarks) ? '#065f46' : '#854d0e'
                        }}
                    >
                        Question Marks: {totalQuestionMarks} / {form.totalMarks}
                    </span>
                </div>

                <div className="form-group" style={{ marginBottom: '.75rem' }}>
                    <label>Question Text *</label>
                    <textarea
                        rows={2}
                        value={qDraft.questionText}
                        onChange={e => setQDraft({ ...qDraft, questionText: e.target.value })}
                        placeholder="Enter the question..."
                    />
                </div>
                <div className="form-grid-2">
                    <div className="form-group">
                        <label>Option A *</label>
                        <input value={qDraft.optionA} onChange={e => setQDraft({ ...qDraft, optionA: e.target.value })} placeholder="Option A" />
                    </div>
                    <div className="form-group">
                        <label>Option B *</label>
                        <input value={qDraft.optionB} onChange={e => setQDraft({ ...qDraft, optionB: e.target.value })} placeholder="Option B" />
                    </div>
                    <div className="form-group">
                        <label>Option C *</label>
                        <input value={qDraft.optionC} onChange={e => setQDraft({ ...qDraft, optionC: e.target.value })} placeholder="Option C" />
                    </div>
                    <div className="form-group">
                        <label>Option D *</label>
                        <input value={qDraft.optionD} onChange={e => setQDraft({ ...qDraft, optionD: e.target.value })} placeholder="Option D" />
                    </div>
                    <div className="form-group">
                        <label>Correct Answer *</label>
                        <select value={qDraft.correctAnswer} onChange={e => setQDraft({ ...qDraft, correctAnswer: e.target.value })}>
                            <option value="0">Option A</option>
                            <option value="1">Option B</option>
                            <option value="2">Option C</option>
                            <option value="3">Option D</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Marks *</label>
                        <input type="number" min="0.5" step="0.5" value={qDraft.marks} onChange={e => setQDraft({ ...qDraft, marks: e.target.value })} />
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn-primary" onClick={handleAddOrUpdateQuestion}>
                        <Plus size={16} /> {editQIdx !== null ? 'Update Question' : 'Add Question'}
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleSkipQuestion}>
                        <SkipForward size={16} /> Skip
                    </button>
                </div>
            </div>

            {/* Question List */}
            <div className="card">
                <h2 className="card-title" style={{ marginBottom: '1rem' }}>Questions ({questions.length})</h2>
                {questions.length === 0 ? (
                    <p className="text-muted-sm">No questions added yet. Add questions above before publishing.</p>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
                        {questions.map((q, idx) => (
                            <div key={idx} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '.85rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                    <div>
                                        <strong>Q{idx + 1}. {q.questionText}</strong>{' '}
                                        <span className="text-muted-sm">({q.marks} marks · Correct: Option {String.fromCharCode(65 + q.correctAnswer)})</span>
                                    </div>
                                    <div className="action-btns">
                                        <button type="button" className="btn-icon btn-edit" onClick={() => handleEditQuestion(idx)}><Edit2 size={14} /></button>
                                        <button type="button" className="btn-icon btn-delete" onClick={() => handleDeleteQuestion(idx)}><Trash2 size={14} /></button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Preview Modal */}
            {showPreview && (
                <div className="modal-overlay" onClick={() => setShowPreview(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 680 }}>
                        <div className="modal-header">
                            <h2>Quiz Preview — {form.title || 'Untitled Quiz'}</h2>
                            <button className="modal-close" onClick={() => setShowPreview(false)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <p className="text-muted-sm">
                                {form.subject} · Sem {form.semester} · {form.duration} mins · Total {form.totalMarks} marks
                            </p>
                            <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
                                {questions.map((q, idx) => (
                                    <div key={idx} style={{ padding: '.75rem', border: '1px solid var(--border)', borderRadius: 8 }}>
                                        <div style={{ fontWeight: 600 }}>Q{idx + 1}. {q.questionText} ({q.marks}m)</div>
                                        <div className="form-grid-2" style={{ gap: '.35rem', marginTop: '.4rem' }}>
                                            {q.options.map((opt, oi) => (
                                                <div key={oi} style={{ fontSize: '.85rem', padding: '.35rem .5rem', borderRadius: 6, background: oi === q.correctAnswer ? '#d1fae5' : '#f8fafc' }}>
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
