import BookStackLoader from '../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/useAuth';
import toast from 'react-hot-toast';
import TablePagination from '../components/TablePagination';
import { usePagination } from '../hooks/usePagination';
import {
    Award, Send, CheckCircle, Filter, Users, History,
    Search, Edit2, Trash2, X, Save, Lock
} from 'lucide-react';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function canEditMarkRecord(mark, isTeacher) {
    if (!mark || mark.quiz) return false;
    if (typeof mark.canEdit === 'boolean') return mark.canEdit;
    if (!isTeacher) return true;
    const baseTime = mark.createdAt || mark.date;
    const baseMs = baseTime ? new Date(baseTime).getTime() : 0;
    return Boolean(baseMs && !Number.isNaN(baseMs) && (Date.now() - baseMs) <= TWENTY_FOUR_HOURS_MS);
}

const EXAM_TYPES = ['Assignment', 'Mid-Term', 'Final', 'Quiz', 'Practical', 'Other'];

// ── Helper: group marks into exam sessions ──
function buildMarksHistory(marks) {
    const map = {};
    marks.forEach((m) => {
        const isoDate = m.date ? new Date(m.date).toISOString().split('T')[0] : 'unknown';
        const dateStr = m.date
            ? new Date(m.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
            : '—';
        const key = `${isoDate}||${m.subject}||${m.examType}||${m.maxMarks || 100}`;
        if (!map[key]) {
            map[key] = {
                isoDate: isoDate === 'unknown' ? '' : isoDate,
                date: dateStr,
                rawDate: m.date,
                subject: m.subject,
                examType: m.examType,
                maxMarks: Number(m.maxMarks) || 100,
                count: 0,
                totalMarks: 0,
                passed: 0,
            };
        }
        map[key].count++;
        map[key].totalMarks += Number(m.marks) || 0;
        if (Number(m.marks) >= (Number(m.maxMarks) || 100) * 0.4) map[key].passed++;
    });
    return Object.values(map).sort((a, b) => new Date(b.rawDate || 0) - new Date(a.rawDate || 0));
}

const EXAM_COLORS = {
    'Final': '#dc2626',
    'Mid-Term': '#d97706',
    'Assignment': '#2563eb',
    'Quiz': '#7c3aed',
    'Practical': '#059669',
    'Other': '#6b7280',
};

export default function Marks() {
    const { user } = useAuth();
    const isTeacher = user?.role === 'teacher';
    const isAdmin = user?.role === 'admin';

    const [tab, setTab] = useState('entry'); // 'entry' | 'exam-history'
    const [profile, setProfile] = useState(null);
    const [branches, setBranches] = useState([]);
    const [selectedBranchId, setSelectedBranchId] = useState('');
    const [allStudents, setAllStudents] = useState([]);
    const [students, setStudents] = useState([]);
    const [existingMarks, setExistingMarks] = useState([]);
    const [loading, setLoading] = useState(true);

    // Form state
    const [subject, setSubject] = useState('');
    const [examType, setExamType] = useState('Assignment');
    const [maxMarks, setMaxMarks] = useState(100);
    const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
    const [rows, setRows] = useState([]);
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);

    // Entry semester filter
    const [filterSemester, setFilterSemester] = useState('');

    // Marks log filters
    const [searchLog, setSearchLog] = useState('');
    const [filterSubject, setFilterSubject] = useState('');
    const [filterExamType, setFilterExamType] = useState('');
    const [filterLogSemester, setFilterLogSemester] = useState('');
    const [filterDate, setFilterDate] = useState('');

    // Edit mark modal
    const [editTarget, setEditTarget] = useState(null);
    const [editForm, setEditForm] = useState({ marks: '', maxMarks: 100, examType: 'Assignment', date: '', remarks: '' });
    const [savingEdit, setSavingEdit] = useState(false);

    // Exam History tab filters
    const [examSearch, setExamSearch] = useState('');
    const [examTypeFilter, setExamTypeFilter] = useState('');
    const [examDateFilter, setExamDateFilter] = useState('');

    const loadBranchData = useCallback(async (branchId) => {
        if (!branchId) {
            setAllStudents([]);
            setStudents([]);
            setExistingMarks([]);
            setRows([]);
            return;
        }
        const [stuRes, markRes] = await Promise.all([
            api.get(`/students?branch=${branchId}&limit=200`),
            api.get(`/marks/branch/${branchId}`),
        ]);
        const stuList = stuRes.data.data || [];
        setAllStudents(stuList);
        setStudents(stuList);
        setExistingMarks(markRes.data.data || []);
        setRows(stuList.map((s) => ({
            studentId: s._id,
            name: s.name,
            rollNo: s.rollNo,
            semester: s.semester,
            marks: '',
            remarks: ''
        })));
    }, []);

    useEffect(() => {
        const init = async () => {
            try {
                if (isAdmin) {
                    const bRes = await api.get('/branches');
                    const branchList = bRes.data.data || [];
                    setBranches(branchList);
                    if (branchList[0]?._id) {
                        setSelectedBranchId(branchList[0]._id);
                        const initSubj = branchList[0].subjects?.[0] || '';
                        setSubject(initSubj);
                        await loadBranchData(branchList[0]._id);
                    }
                } else {
                    const profRes = await api.get('/teachers/me');
                    const prof = profRes.data.data;
                    setProfile(prof);
                    const bId = prof?.branch?._id || prof?.branch || '';
                    setSelectedBranchId(bId);
                    const availSubjects = (Array.isArray(prof?.subjects) && prof.subjects.length > 0)
                        ? prof.subjects
                        : (prof?.branch?.subjects || []);
                    if (availSubjects[0]) setSubject(availSubjects[0]);
                    if (bId) await loadBranchData(bId);
                }
            } catch {
                toast.error('Failed to load marks data');
            } finally {
                setLoading(false);
            }
        };
        init();
    }, [isAdmin, loadBranchData]);

    const handleAdminBranchChange = async (nextBranchId) => {
        setSelectedBranchId(nextBranchId);
        setFilterSemester('');
        const branchObj = branches.find((b) => b._id === nextBranchId);
        setSubject(branchObj?.subjects?.[0] || '');
        try {
            await loadBranchData(nextBranchId);
        } catch {
            toast.error('Failed to load branch students and marks');
        }
    };

    // Re-filter entry rows on semester change
    useEffect(() => {
        const filtered = filterSemester
            ? allStudents.filter((s) => String(s.semester) === filterSemester)
            : allStudents;
        setStudents(filtered);
        setRows(filtered.map((s) => ({
            studentId: s._id,
            name: s.name,
            rollNo: s.rollNo,
            semester: s.semester,
            marks: '',
            remarks: ''
        })));
        setDone(false);
    }, [filterSemester, allStudents]);

    const activeBranch = isAdmin
        ? branches.find((b) => b._id === selectedBranchId)
        : profile?.branch;

    const subjects = isAdmin
        ? (activeBranch?.subjects || [])
        : ((Array.isArray(profile?.subjects) && profile.subjects.length > 0)
            ? profile.subjects
            : (profile?.branch?.subjects || []));

    const semesters = [...new Set(allStudents.map((s) => s.semester).filter(Boolean))].sort((a, b) => a - b);

    const setRowMarks = (idx, val) => setRows((prev) => prev.map((r, i) => i === idx ? { ...r, marks: val } : r));
    const setRowRemarks = (idx, val) => setRows((prev) => prev.map((r, i) => i === idx ? { ...r, remarks: val } : r));

    const handleSubmit = async () => {
        if (!selectedBranchId) {
            return toast.error('Select a branch first');
        }
        if (!subject || !subject.trim()) {
            return toast.error('Select or enter a subject');
        }
        const parsedMax = Number(maxMarks);
        if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > 1000) {
            return toast.error('Max Marks must be between 1 and 1000');
        }
        if (!date) {
            return toast.error('Select an exam date');
        }

        const validRows = rows.filter((r) => r.marks !== '' && r.marks !== null && r.marks !== undefined);
        if (validRows.length === 0) {
            return toast.error('Enter marks for at least one student');
        }

        for (const r of validRows) {
            const num = Number(r.marks);
            if (!Number.isFinite(num) || num < 0 || num > parsedMax) {
                return toast.error(`Invalid marks for ${r.name}: must be between 0 and ${parsedMax}`);
            }
        }

        setSubmitting(true);
        try {
            await api.post('/marks/bulk', {
                records: validRows.map((r) => ({ studentId: r.studentId, marks: Number(r.marks), remarks: r.remarks })),
                subject: subject.trim(),
                examType,
                maxMarks: parsedMax,
                date,
            });
            toast.success(`Marks saved for ${validRows.length} student${validRows.length === 1 ? '' : 's'}!`);
            setDone(true);
            const markRes = await api.get(`/marks/branch/${selectedBranchId}`);
            setExistingMarks(markRes.data.data || []);
        } catch (e) {
            toast.error(e?.response?.data?.message || 'Failed to save marks');
        } finally {
            setSubmitting(false);
        }
    };

    const resetForm = () => {
        setDone(false);
        setRows(students.map((s) => ({
            studentId: s._id,
            name: s.name,
            rollNo: s.rollNo,
            semester: s.semester,
            marks: '',
            remarks: ''
        })));
        if (!subject && subjects[0]) setSubject(subjects[0]);
    };

    const openEditModal = (m) => {
        setEditTarget(m);
        setEditForm({
            marks: m.marks ?? '',
            maxMarks: m.maxMarks ?? 100,
            examType: m.examType || 'Other',
            date: m.date ? new Date(m.date).toISOString().slice(0, 10) : '',
            remarks: m.remarks || ''
        });
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editTarget) return;
        const nextMax = Number(editForm.maxMarks);
        const nextMarks = Number(editForm.marks);
        if (!Number.isFinite(nextMax) || nextMax < 1 || nextMax > 1000) {
            return toast.error('Max marks must be between 1 and 1000');
        }
        if (!Number.isFinite(nextMarks) || nextMarks < 0 || nextMarks > nextMax) {
            return toast.error(`Marks must be between 0 and ${nextMax}`);
        }
        setSavingEdit(true);
        try {
            await api.put(`/marks/${editTarget._id}`, {
                marks: nextMarks,
                maxMarks: nextMax,
                examType: editForm.examType,
                date: editForm.date || undefined,
                remarks: editForm.remarks
            });
            toast.success('Mark updated');
            setEditTarget(null);
            const markRes = await api.get(`/marks/branch/${selectedBranchId}`);
            setExistingMarks(markRes.data.data || []);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update mark');
        } finally {
            setSavingEdit(false);
        }
    };

    const handleDeleteMark = async (m) => {
        if (!window.confirm(`Delete ${m.subject} (${m.examType}) marks for ${m.student?.name || 'this student'}?`)) return;
        try {
            await api.delete(`/marks/${m._id}`);
            toast.success('Mark record deleted');
            setExistingMarks((prev) => prev.filter((item) => item._id !== m._id));
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to delete mark');
        }
    };

    const filteredMarks = existingMarks.filter((m) => {
        if (filterSubject && m.subject !== filterSubject) return false;
        if (filterExamType && m.examType !== filterExamType) return false;
        if (filterLogSemester && String(m.semester ?? m.student?.semester ?? '') !== filterLogSemester) return false;
        if (filterDate) {
            const mIso = m.date ? new Date(m.date).toISOString().split('T')[0] : '';
            if (mIso !== filterDate) return false;
        }
        if (searchLog.trim()) {
            const q = searchLog.trim().toLowerCase();
            const nameMatch = (m.student?.name || '').toLowerCase().includes(q);
            const rollMatch = (m.student?.rollNo || '').toLowerCase().includes(q);
            const subjMatch = (m.subject || '').toLowerCase().includes(q);
            if (!nameMatch && !rollMatch && !subjMatch) return false;
        }
        return true;
    });
    const marksPagination = usePagination(filteredMarks, 10);

    const uniqueSubjects = [...new Set(existingMarks.map((m) => m.subject).filter(Boolean))];
    const marksHistory = buildMarksHistory(existingMarks);
    const filteredExamHistory = marksHistory.filter((session) => {
        if (examTypeFilter && session.examType !== examTypeFilter) return false;
        if (examDateFilter && session.isoDate !== examDateFilter) return false;
        if (examSearch.trim()) {
            const q = examSearch.trim().toLowerCase();
            if (!(session.subject || '').toLowerCase().includes(q) && !(session.examType || '').toLowerCase().includes(q)) {
                return false;
            }
        }
        return true;
    });
    const examHistoryPagination = usePagination(filteredExamHistory, 10);

    const openSessionInMarksHistory = (session) => {
        setFilterSubject(session.subject || '');
        setFilterExamType(session.examType || '');
        setFilterDate(session.isoDate || '');
        setSearchLog('');
        setFilterLogSemester('');
        setTab('marks-history');
    };

    const TABS = [
        { key: 'entry', label: '✏️ Enter Marks' },
        { key: 'marks-history', label: `📝 Marks History (${existingMarks.length})` },
        { key: 'exam-history', label: `📋 Exam History (${marksHistory.length})` },
    ];

    if (loading) return <div className="page-loader"><BookStackLoader /><p>Loading...</p></div>;

    return (
        <div className="page">
            <div className="page-header" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                <div>
                    <h1 className="page-title">Marks</h1>
                    <p className="page-subtitle">{activeBranch?.name || 'Select a branch'} · Enter, filter, and manage student marks</p>
                </div>
                {isAdmin && branches.length > 0 && (
                    <select
                        value={selectedBranchId}
                        onChange={(e) => handleAdminBranchChange(e.target.value)}
                        style={{ padding: '.5rem .85rem', borderRadius: 10, border: '1.5px solid var(--border)', fontWeight: 600 }}
                    >
                        {branches.map((b) => (
                            <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
                        ))}
                    </select>
                )}
            </div>

            {/* Tab Toggle */}
            <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                {TABS.map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        onClick={() => setTab(t.key)}
                        style={{
                            padding: '.55rem 1.25rem',
                            borderRadius: 10,
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontSize: '.875rem',
                            background: tab === t.key ? 'var(--primary)' : 'var(--surface)',
                            color: tab === t.key ? '#fff' : 'var(--text-muted)',
                            border: tab === t.key ? 'none' : '1.5px solid var(--border)',
                            boxShadow: tab === t.key ? '0 2px 8px rgba(79,70,229,.3)' : '0 1px 3px rgba(0,0,0,.07)',
                        }}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {/* ── TAB 2: EXAM HISTORY ── */}
            {tab === 'exam-history' && (
                <div className="card">
                    <div className="card-header-row" style={{ marginBottom: '1rem', flexWrap: 'wrap', gap: '.75rem' }}>
                        <h2 className="card-title" style={{ margin: 0 }}>
                            <History size={18} />Exam History
                            <span className="badge badge-sm" style={{ marginLeft: '.4rem', background: '#dbeafe', color: '#1e40af' }}>
                                {filteredExamHistory.length} sessions
                            </span>
                        </h2>
                        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <div className="search-box" style={{ minWidth: 200 }}>
                                <Search size={15} />
                                <input
                                    placeholder="Search subject or exam type..."
                                    value={examSearch}
                                    onChange={(e) => setExamSearch(e.target.value)}
                                />
                            </div>
                            <select value={examTypeFilter} onChange={(e) => setExamTypeFilter(e.target.value)}>
                                <option value="">All Exam Types</option>
                                {EXAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <input
                                type="date"
                                value={examDateFilter}
                                onChange={(e) => setExamDateFilter(e.target.value)}
                                max={new Date().toISOString().slice(0, 10)}
                                aria-label="Filter exam history by date"
                                style={{ padding: '.45rem .75rem', borderRadius: 9, border: '1px solid var(--border)', fontSize: '.84rem', background: 'var(--surface)' }}
                            />
                            {examDateFilter && (
                                <button type="button" className="btn-secondary btn-xs" onClick={() => setExamDateFilter('')}>
                                    Clear Date
                                </button>
                            )}
                        </div>
                    </div>

                    {filteredExamHistory.length === 0 ? (
                        <div className="empty-state-sm" style={{ marginTop: '.75rem' }}>No exams conducted yet</div>
                    ) : (
                        <>
                            <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                                {[
                                    { label: 'Exam Sessions', value: filteredExamHistory.length, color: '#4f46e5', bg: '#eef2ff' },
                                    { label: 'Total Entries', value: filteredExamHistory.reduce((s, x) => s + x.count, 0), color: '#2563eb', bg: '#dbeafe' },
                                    { label: 'Passed Entries', value: filteredExamHistory.reduce((s, x) => s + x.passed, 0), color: '#059669', bg: '#d1fae5' },
                                ].map((c, idx) => (
                                    <div key={idx} style={{ padding: '.45rem 1rem', borderRadius: 10, background: c.bg, display: 'flex', gap: '.5rem', alignItems: 'center' }}>
                                        <span style={{ fontWeight: 700, fontSize: '1.05rem', color: c.color }}>{c.value}</span>
                                        <span style={{ fontSize: '.78rem', color: c.color }}>{c.label}</span>
                                    </div>
                                ))}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
                                {examHistoryPagination.paginatedItems.map((session, i) => {
                                    const avg = session.count > 0 ? Math.round(session.totalMarks / session.count) : 0;
                                    const col = EXAM_COLORS[session.examType] || '#6b7280';
                                    return (
                                        <div key={`${session.date}-${session.subject}-${session.examType}-${i}`} style={{
                                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                            padding: '.75rem 1rem', borderRadius: 10,
                                            background: 'var(--bg-soft, #f8fafc)', border: '1px solid var(--border)',
                                            gap: '.75rem', flexWrap: 'wrap'
                                        }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem', flex: '1 1 200px', minWidth: 0 }}>
                                                <div style={{ width: 38, height: 38, borderRadius: 8, background: `${col}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                    <Award size={17} color={col} />
                                                </div>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 600, fontSize: '.88rem', color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {session.subject}
                                                    </div>
                                                    <div style={{ fontSize: '.74rem', color: 'var(--text-muted)', display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                                                        <span>{session.date}</span>
                                                        <span>·</span>
                                                        <span style={{ color: col, fontWeight: 600 }}>{session.examType}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: 99, background: '#ede9fe', color: '#7c3aed' }}>
                                                    Avg {avg}/{session.maxMarks}
                                                </span>
                                                <span style={{ fontSize: '.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: 99, background: '#d1fae5', color: '#059669' }}>
                                                    ✓ {session.passed}/{session.count}
                                                </span>
                                                <span style={{ fontSize: '.72rem', color: 'var(--text-muted)' }}>{session.count} students</span>
                                                <button
                                                    type="button"
                                                    className="btn-secondary btn-xs"
                                                    onClick={() => openSessionInMarksHistory(session)}
                                                >
                                                    View Marks
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <TablePagination pagination={examHistoryPagination} />
                        </>
                    )}
                </div>
            )}

            {/* ── TAB 1: ENTER MARKS ── */}
            {tab === 'entry' && (
                <div>
                    {done ? (
                        <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
                            <CheckCircle size={52} color="#059669" style={{ margin: '0 auto 1rem' }} />
                            <h2 style={{ marginBottom: '.35rem' }}>Marks Saved!</h2>
                            <p className="text-muted-sm"><strong>{subject}</strong> · {examType} · /{maxMarks}</p>
                            {filterSemester && <p className="text-muted-sm">Semester {filterSemester}</p>}
                            <div style={{ display: 'flex', gap: '.75rem', justifyContent: 'center', flexWrap: 'wrap', marginTop: '1.25rem' }}>
                                <button className="btn-primary" onClick={resetForm}>
                                    <Award size={16} /> Enter More Marks
                                </button>
                                <button type="button" className="btn-secondary" onClick={() => setTab('marks-history')}>
                                    <Filter size={16} /> View Marks History
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="card">
                            <h2 className="card-title" style={{ marginBottom: '1.25rem' }}><Award size={18} />Enter Marks</h2>

                            {/* Semester filter */}
                            <div style={{
                                display: 'flex', alignItems: 'center', gap: '.75rem',
                                padding: '.75rem 1rem', borderRadius: 10, marginBottom: '1.25rem',
                                background: 'var(--bg-soft, #f8fafc)', border: '1px solid var(--border)',
                                flexWrap: 'wrap'
                            }}>
                                <Users size={16} color="#2563eb" style={{ flexShrink: 0 }} />
                                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                                    <label
                                        htmlFor="marks-entry-semester-filter"
                                        style={{ display: 'block', fontSize: '.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '.35rem' }}
                                    >
                                        FILTER BY SEMESTER — {activeBranch?.name || 'Branch'}
                                    </label>
                                    <select
                                        id="marks-entry-semester-filter"
                                        value={filterSemester}
                                        onChange={(e) => setFilterSemester(e.target.value)}
                                        style={{
                                            width: '100%',
                                            maxWidth: 320,
                                            padding: '.45rem .75rem',
                                            borderRadius: 9,
                                            border: '1.5px solid var(--border)',
                                            background: 'var(--surface, #fff)',
                                            fontSize: '.85rem',
                                            fontWeight: 600,
                                            color: 'var(--text)'
                                        }}
                                    >
                                        <option value="">All Semesters ({allStudents.length})</option>
                                        {semesters.map((sem) => {
                                            const count = allStudents.filter((s) => String(s.semester) === String(sem)).length;
                                            return (
                                                <option key={sem} value={String(sem)}>
                                                    Semester {sem} ({count})
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>
                                <span style={{ fontSize: '.8rem', fontWeight: 700, color: '#2563eb', flexShrink: 0 }}>
                                    {students.length} students
                                </span>
                            </div>

                            {/* Config row */}
                            <div className="form-grid" style={{ marginBottom: '1rem' }}>
                                <div className="form-group">
                                    <label>Subject *</label>
                                    {subjects.length > 0 ? (
                                        <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                                            <option value="">— Select —</option>
                                            {subjects.map((s, i) => <option key={i} value={s}>{s}</option>)}
                                        </select>
                                    ) : (
                                        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject name" />
                                    )}
                                </div>
                                <div className="form-group">
                                    <label>Exam Type</label>
                                    <select value={examType} onChange={(e) => setExamType(e.target.value)}>
                                        {EXAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Max Marks</label>
                                    <input type="number" min="1" max="1000" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
                                </div>
                                <div className="form-group">
                                    <label>Date</label>
                                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
                                </div>
                            </div>

                            {students.length === 0 ? (
                                <div className="empty-state-sm">No students match the selected semester</div>
                            ) : (
                                <div className="marks-entry-list">
                                    <div className="marks-entry-header">
                                        <span>Student</span>
                                        <span style={{ textAlign: 'center' }}>Marks /{maxMarks}</span>
                                        <span>Remarks</span>
                                    </div>
                                    {rows.map((r, idx) => (
                                        <div key={r.studentId} className="marks-entry-row">
                                            <div className="att-student-info">
                                                <div className="avatar avatar-sm">{r.name?.charAt(0)}</div>
                                                <div>
                                                    <div className="att-student-name">{r.name}</div>
                                                    <div className="att-student-roll">{r.rollNo}{r.semester ? ` · Sem ${r.semester}` : ''}</div>
                                                </div>
                                            </div>
                                            <input
                                                className="marks-input"
                                                type="number"
                                                min="0"
                                                max={maxMarks}
                                                placeholder="—"
                                                value={r.marks}
                                                onChange={(e) => setRowMarks(idx, e.target.value)}
                                            />
                                            <input
                                                className="remarks-input"
                                                type="text"
                                                placeholder="Optional note"
                                                value={r.remarks}
                                                onChange={(e) => setRowRemarks(idx, e.target.value)}
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="att-submit-bar">
                                <span className="text-muted-sm">{rows.filter((r) => r.marks !== '').length} of {rows.length} filled</span>
                                <button type="button" className="btn-primary" disabled={submitting || students.length === 0} onClick={handleSubmit}>
                                    <Send size={15} /> {submitting ? 'Saving...' : 'Save Marks'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ── TAB 2: MARKS HISTORY ── */}
            {tab === 'marks-history' && (
                <div className="card admin-table-card">
                    <div className="card-header-row" style={{ marginBottom: '.85rem' }}>
                        <h2 className="card-title"><Filter size={16} />Marks History</h2>
                        <span className="text-muted-sm">{filteredMarks.length} records</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem', marginBottom: '1rem' }}>
                        <div className="search-box">
                            <Search size={15} />
                            <input
                                placeholder="Search student name, roll no, or subject..."
                                value={searchLog}
                                onChange={(e) => setSearchLog(e.target.value)}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                            <select style={{ flex: '1 1 130px' }} value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)}>
                                <option value="">All Subjects</option>
                                {uniqueSubjects.map((s, i) => <option key={i} value={s}>{s}</option>)}
                            </select>
                            <select style={{ flex: '1 1 120px' }} value={filterExamType} onChange={(e) => setFilterExamType(e.target.value)}>
                                <option value="">All Exam Types</option>
                                {EXAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <select style={{ flex: '1 1 110px' }} value={filterLogSemester} onChange={(e) => setFilterLogSemester(e.target.value)}>
                                <option value="">All Semesters</option>
                                {semesters.map((sem) => <option key={sem} value={String(sem)}>Sem {sem}</option>)}
                            </select>
                            <input
                                type="date"
                                value={filterDate}
                                onChange={(e) => setFilterDate(e.target.value)}
                                max={new Date().toISOString().slice(0, 10)}
                                aria-label="Filter marks by date"
                                style={{ flex: '1 1 130px' }}
                            />
                            {filterDate && (
                                <button type="button" className="btn-secondary btn-xs" onClick={() => setFilterDate('')}>
                                    Clear Date
                                </button>
                            )}
                        </div>
                    </div>

                    {filteredMarks.length === 0 ? (
                        <div className="empty-state-sm">No marks recorded yet</div>
                    ) : (
                        <div className="table-wrapper">
                            <table className="mini-table admin-modern-table">
                                <thead>
                                    <tr>
                                        <th>Student</th>
                                        <th>Subject</th>
                                        <th>Type</th>
                                        <th>Marks</th>
                                        <th>Date</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {marksPagination.paginatedItems.map((m) => (
                                        <tr key={m._id}>
                                            <td>
                                                <div className="cell-with-avatar">
                                                    <div className="avatar avatar-sm">{m.student?.name?.charAt(0)}</div>
                                                    <div>
                                                        <div style={{ fontWeight: 600, fontSize: '.85rem' }}>{m.student?.name || '—'}</div>
                                                        <div style={{ fontSize: '.72rem', color: 'var(--text-muted)' }}>
                                                            {m.student?.rollNo || '—'}{(m.semester ?? m.student?.semester) ? ` · Sem ${m.semester ?? m.student?.semester}` : ''}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ fontSize: '.85rem' }}>
                                                <div>{m.subject}</div>
                                                {m.remarks && <div className="text-muted-sm">{m.remarks}</div>}
                                            </td>
                                            <td>
                                                <span className="marks-chip" style={{ background: `${EXAM_COLORS[m.examType] || '#6b7280'}15`, color: EXAM_COLORS[m.examType] || '#6b7280' }}>
                                                    {m.examType}
                                                </span>
                                            </td>
                                            <td>
                                                <span style={{ fontWeight: 700, fontSize: '.9rem', color: m.marks >= (m.maxMarks * 0.4) ? '#059669' : '#dc2626' }}>
                                                    {m.marks}
                                                </span>
                                                <span className="text-muted-sm">/{m.maxMarks}</span>
                                            </td>
                                            <td className="text-muted-sm">{m.date ? new Date(m.date).toLocaleDateString() : '—'}</td>
                                            <td>
                                                {m.quiz ? (
                                                    <span className="badge badge-sm" style={{ background: '#ede9fe', color: '#5b21b6' }}>Quiz Sync</span>
                                                ) : canEditMarkRecord(m, isTeacher) ? (
                                                    <div className="action-btns">
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-edit"
                                                            title={isTeacher ? 'Edit mark (within 24h)' : 'Edit mark'}
                                                            onClick={() => openEditModal(m)}
                                                        >
                                                            <Edit2 size={14} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-delete"
                                                            title={isTeacher ? 'Delete mark (within 24h)' : 'Delete mark'}
                                                            onClick={() => handleDeleteMark(m)}
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                        <Lock size={12} /> Locked (&gt;24h)
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {filteredMarks.length > 0 && <TablePagination pagination={marksPagination} />}
                </div>
            )}

            {/* ── Edit Mark Modal ── */}
            {editTarget && (
                <div className="modal-overlay" onClick={() => !savingEdit && setEditTarget(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Edit Mark — {editTarget.student?.name}</h2>
                            <button className="modal-close" onClick={() => !savingEdit && setEditTarget(null)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSaveEdit} className="modal-form">
                            <p className="text-muted-sm" style={{ marginBottom: '.75rem' }}>
                                {editTarget.subject} · {editTarget.student?.rollNo}
                            </p>
                            <div className="form-grid-2">
                                <div className="form-group">
                                    <label>Marks *</label>
                                    <input
                                        type="number"
                                        min="0"
                                        max={editForm.maxMarks}
                                        value={editForm.marks}
                                        onChange={(e) => setEditForm({ ...editForm, marks: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Max Marks *</label>
                                    <input
                                        type="number"
                                        min="1"
                                        max="1000"
                                        value={editForm.maxMarks}
                                        onChange={(e) => setEditForm({ ...editForm, maxMarks: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Exam Type</label>
                                    <select value={editForm.examType} onChange={(e) => setEditForm({ ...editForm, examType: e.target.value })}>
                                        {EXAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Date</label>
                                    <input
                                        type="date"
                                        value={editForm.date}
                                        max={new Date().toISOString().slice(0, 10)}
                                        onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Remarks</label>
                                <input
                                    value={editForm.remarks}
                                    onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
                                    placeholder="Optional note"
                                    maxLength={500}
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" disabled={savingEdit} onClick={() => setEditTarget(null)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={savingEdit}>
                                    <Save size={15} /> {savingEdit ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
