import BookStackLoader from '../../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import TimetableGrid from '../../components/TimetableGrid';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';
import {
    Plus, Edit2, Trash2, X, Filter,
    Printer, List, Grid, CheckSquare
} from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const ENTRY_TYPES = [
    { id: 'class', label: 'Theory Class' },
    { id: 'lab', label: 'Lab Session' },
    { id: 'break', label: 'Lunch / Break' },
    { id: 'activity', label: 'Library / Club' },
];

const TIME_PRESETS = [
    { label: '08:30–10:30 (2h)', start: '08:30', end: '10:30' },
    { label: '09:00–10:00 (1h)', start: '09:00', end: '10:00' },
    { label: '10:30–11:30 (1h)', start: '10:30', end: '11:30' },
    { label: '11:30–12:30 (1h)', start: '11:30', end: '12:30' },
    { label: '12:30–01:00 (Lunch)', start: '12:30', end: '13:00' },
    { label: '01:00–02:00 (1h)', start: '13:00', end: '14:00' },
    { label: '02:00–04:00 (2h Lab)', start: '14:00', end: '16:00' },
];

const emptyForm = {
    branch: '',
    semester: '',
    entryType: 'class',
    subject: '',
    teacher: '',
    dayOfWeek: 'Monday',
    days: ['Monday'],
    startTime: '09:00',
    endTime: '10:00',
    roomNumber: ''
};

export default function Timetable() {
    const [entries, setEntries] = useState([]);
    const [branches, setBranches] = useState([]);
    const tablePagination = usePagination(entries, 10);
    const [teachers, setTeachers] = useState([]);
    const [loading, setLoading] = useState(true);

    // Filters
    const [filterBranch, setFilterBranch] = useState('');
    const [filterSemester, setFilterSemester] = useState('');
    const [filterTeacher, setFilterTeacher] = useState('');
    const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'

    // Modal
    const [modal, setModal] = useState(false);
    const [editId, setEditId] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    const fetchAll = useCallback(async () => {
        try {
            const params = new URLSearchParams();
            if (filterBranch) params.append('branch', filterBranch);
            if (filterSemester) params.append('semester', filterSemester);
            if (filterTeacher) params.append('teacher', filterTeacher);

            const [ttRes, bRes, tRes] = await Promise.all([
                api.get(`/timetable${params.toString() ? `?${params.toString()}` : ''}`),
                api.get('/branches'),
                api.get('/teachers?limit=200')
            ]);
            const branchList = bRes.data.data || [];
            setEntries(ttRes.data.data || []);
            setBranches(branchList);
            setTeachers(tRes.data.data || []);
        } catch {
            toast.error('Failed to load timetable data');
        } finally {
            setLoading(false);
        }
    }, [filterBranch, filterSemester, filterTeacher]);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    const selectedBranchObj = branches.find(b => b._id === form.branch);
    const activeFilterBranchObj = branches.find(b => b._id === filterBranch);
    const branchSubjects = selectedBranchObj?.subjects || [];
    const isNonAcademic = form.entryType === 'break' || form.entryType === 'activity';

    // Show active teachers belonging to selected branch, sorting subject matches first
    const eligibleTeachers = teachers
        .filter((t) => {
            if (t.isActive === false) return false;
            const tBranchId = t.branch?._id || t.branch;
            if (form.branch && String(tBranchId) !== String(form.branch)) return false;
            return true;
        })
        .map((t) => {
            const tSubjects = (t.subjects || []).map(s => String(s).trim().toLowerCase());
            const subjLower = form.subject.trim().toLowerCase();
            const isMatch = subjLower && tSubjects.some(s => subjLower.includes(s) || s.includes(subjLower));
            return { ...t, isMatch };
        })
        .sort((a, b) => Number(b.isMatch) - Number(a.isMatch));

    const openAdd = (prefill = {}) => {
        setEditId(null);
        const day = prefill.dayOfWeek || 'Monday';
        setForm({
            ...emptyForm,
            branch: filterBranch || branches[0]?._id || '',
            semester: filterSemester || '',
            dayOfWeek: day,
            days: [day],
            startTime: prefill.startTime || '09:00',
            endTime: prefill.endTime || '10:00',
        });
        setModal(true);
    };

    const openEdit = (entry) => {
        setEditId(entry._id);
        setForm({
            branch: entry.branch?._id || entry.branch || '',
            semester: entry.semester ? String(entry.semester) : '',
            entryType: entry.entryType || 'class',
            subject: entry.subject || '',
            teacher: entry.teacher?._id || entry.teacher || '',
            dayOfWeek: entry.dayOfWeek || 'Monday',
            days: [entry.dayOfWeek || 'Monday'],
            startTime: entry.startTime || '09:00',
            endTime: entry.endTime || '10:00',
            roomNumber: entry.roomNumber || ''
        });
        setModal(true);
    };

    const handleTypeSwitch = (typeId) => {
        setForm(prev => {
            const next = { ...prev, entryType: typeId };
            if (typeId === 'break') {
                if (!prev.subject || prev.subject === 'LIBRARY' || prev.subject === 'HOBBY CLUB') {
                    next.subject = 'LUNCH';
                }
                next.startTime = '12:30';
                next.endTime = '13:00';
                if (!editId) next.days = [...DAYS];
                next.teacher = '';
            } else if (typeId === 'activity') {
                if (!prev.subject || prev.subject === 'LUNCH') {
                    next.subject = 'LIBRARY';
                }
                next.teacher = '';
            }
            return next;
        });
    };

    const toggleDaySelection = (day) => {
        setForm(prev => {
            const exists = prev.days.includes(day);
            const nextDays = exists
                ? prev.days.filter(d => d !== day)
                : [...prev.days, day];
            return { ...prev, days: nextDays };
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const basePayload = {
                branch: form.branch,
                semester: form.semester ? Number(form.semester) : null,
                className: 'ALL',
                section: 'ALL',
                academicYear: '',
                entryType: form.entryType,
                subject: form.subject.trim(),
                teacher: form.teacher || null,
                startTime: form.startTime,
                endTime: form.endTime,
                roomNumber: form.roomNumber.trim()
            };

            if (editId) {
                await api.put(`/timetable/${editId}`, {
                    ...basePayload,
                    dayOfWeek: form.dayOfWeek
                });
                toast.success('Timetable entry updated');
            } else {
                const chosenDays = form.days.length > 0 ? form.days : [form.dayOfWeek];
                if (chosenDays.length === 1) {
                    await api.post('/timetable', {
                        ...basePayload,
                        dayOfWeek: chosenDays[0]
                    });
                    toast.success('Timetable slot created');
                } else {
                    const res = await api.post('/timetable/bulk', {
                        ...basePayload,
                        days: chosenDays
                    });
                    toast.success(res.data.message || 'Timetable slots created');
                }
            }
            setModal(false);
            fetchAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save timetable entry');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this timetable entry?')) return;
        try {
            await api.delete(`/timetable/${id}`);
            toast.success('Timetable entry deleted');
            fetchAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to delete entry');
        }
    };

    // Build dynamic timetable header matching the reference image
    const gridTitle = (() => {
        const branchLabel = activeFilterBranchObj
            ? `${activeFilterBranchObj.name} (${activeFilterBranchObj.code})`
            : 'All Branches';
        const parts = [branchLabel];
        if (filterSemester) parts.push(`Sem ${filterSemester}`);
        return `${parts.join(' / ')} Timetable`;
    })();

    return (
        <div className="page">
            <div className="page-header no-print">
                <div>
                    <h1 className="page-title">Timetable Management</h1>
                    <p className="page-subtitle">
                        Create branch-wise weekly timetables — click any empty grid cell to schedule, or edit slots directly
                    </p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem' }}>
                    <button
                        className="btn-secondary"
                        onClick={() => window.print()}
                        title="Print Timetable"
                    >
                        <Printer size={16} /> Print
                    </button>
                    <button
                        className="btn-secondary"
                        onClick={() => setViewMode(v => v === 'grid' ? 'table' : 'grid')}
                    >
                        {viewMode === 'grid' ? <List size={16} /> : <Grid size={16} />}
                        {viewMode === 'grid' ? 'List View' : 'Grid View'}
                    </button>
                    <button className="btn-primary" onClick={() => openAdd()}>
                        <Plus size={18} /> Add Schedule
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="card no-print" style={{ marginBottom: '1.25rem' }}>
                <div className="card-header-row" style={{ marginBottom: '.75rem' }}>
                    <h2 className="card-title"><Filter size={16} /> Filter Timetable</h2>
                    <button
                        className="btn-secondary btn-xs"
                        onClick={() => {
                            setFilterBranch('');
                            setFilterSemester('');
                            setFilterTeacher('');
                        }}
                    >
                        Clear Filters
                    </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.75rem' }}>
                    <select value={filterBranch} onChange={e => setFilterBranch(e.target.value)}>
                        <option value="">All Branches</option>
                        {branches.map(b => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                    </select>
                    <select value={filterSemester} onChange={e => setFilterSemester(e.target.value)}>
                        <option value="">All Semesters</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(s => <option key={s} value={s}>Semester {s}</option>)}
                    </select>
                    <select value={filterTeacher} onChange={e => setFilterTeacher(e.target.value)}>
                        <option value="">All Teachers</option>
                        {teachers.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
                    </select>
                </div>
            </div>

            {loading ? (
                <div className="page-loading"><BookStackLoader /></div>
            ) : viewMode === 'grid' ? (
                <TimetableGrid
                    entries={entries}
                    title={gridTitle}
                    subtitle={activeFilterBranchObj
                        ? `All students registered in ${activeFilterBranchObj.name} (${activeFilterBranchObj.code}) see this timetable in their Student Dashboard`
                        : 'Select a branch above to view or customize a branch timetable · Click any empty slot to schedule'}
                    editable
                    showClassMeta={!filterBranch || !filterSemester}
                    onEmptySlotClick={(dayOfWeek, startTime, endTime) => openAdd({ dayOfWeek, startTime, endTime })}
                    onEditEntry={openEdit}
                    onDeleteEntry={handleDelete}
                />
            ) : (
                <div className="card admin-table-card">
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Day</th>
                                    <th>Time</th>
                                    <th>Branch</th>
                                    <th>Semester</th>
                                    <th>Type</th>
                                    <th>Subject / Label</th>
                                    <th>Teacher</th>
                                    <th>Room</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {entries.length === 0 ? (
                                    <tr><td colSpan={9} className="empty-row">No timetable entries found</td></tr>
                                ) : (
                                    tablePagination.paginatedItems.map(item => (
                                        <tr key={item._id}>
                                            <td style={{ fontWeight: 600 }}>{item.dayOfWeek}</td>
                                            <td>{item.startTime} - {item.endTime}</td>
                                            <td>{item.branch?.code || item.branch?.name}</td>
                                            <td>{item.semester ? `Sem ${item.semester}` : 'All Sem'}</td>
                                            <td><span className="badge badge-sm">{item.entryType || 'class'}</span></td>
                                            <td style={{ fontWeight: 600 }}>{item.subject}</td>
                                            <td>{item.teacher?.name || '—'}</td>
                                            <td>{item.roomNumber ? `Room ${item.roomNumber}` : '—'}</td>
                                            <td>
                                                <div className="action-btns">
                                                    <button className="btn-icon btn-edit" onClick={() => openEdit(item)}><Edit2 size={14} /></button>
                                                    <button className="btn-icon btn-delete" onClick={() => handleDelete(item._id)}><Trash2 size={14} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <TablePagination pagination={tablePagination} />
                </div>
            )}

            {/* Add / Edit Timetable Modal */}
            {modal && (
                <div className="modal-overlay" onClick={() => setModal(false)}>
                    <div className="modal" style={{ maxWidth: 680 }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{editId ? 'Edit Timetable Slot' : 'Add Timetable Slot'}</h2>
                            <button className="modal-close" onClick={() => setModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSubmit} className="modal-form">
                            {/* Slot Type Switcher */}
                            <div className="form-group">
                                <label>Slot Type</label>
                                <div className="tt-day-chip-group">
                                    {ENTRY_TYPES.map(t => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            className={`tt-day-chip ${form.entryType === t.id ? 'active' : ''}`}
                                            onClick={() => handleTypeSwitch(t.id)}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="form-grid-2">
                                <div className="form-group">
                                    <label>Branch *</label>
                                    <select
                                        value={form.branch}
                                        onChange={e => setForm({ ...form, branch: e.target.value, teacher: '' })}
                                        required
                                    >
                                        <option value="">Select Branch</option>
                                        {branches.map(b => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Semester (optional — leave All for whole branch)</label>
                                    <select value={form.semester} onChange={e => setForm({ ...form, semester: e.target.value })}>
                                        <option value="">All Semesters (Branch-wide)</option>
                                        {[1, 2, 3, 4, 5, 6, 7, 8].map(s => <option key={s} value={s}>Semester {s}</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>{isNonAcademic ? 'Slot Label *' : 'Subject Name *'}</label>
                                    <input
                                        list="branch-subject-options"
                                        value={form.subject}
                                        onChange={e => setForm({ ...form, subject: e.target.value })}
                                        placeholder={isNonAcademic ? 'e.g. LUNCH / LIBRARY / HOBBY CLUB' : 'e.g. Comp V Lab(ALL)'}
                                        required
                                    />
                                    <datalist id="branch-subject-options">
                                        {branchSubjects.map((s, i) => <option key={i} value={s} />)}
                                    </datalist>
                                    {!isNonAcademic && branchSubjects.length > 0 && (
                                        <div className="tt-preset-chips">
                                            {branchSubjects.slice(0, 6).map((s, i) => (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    className="tt-preset-chip"
                                                    onClick={() => setForm(f => ({ ...f, subject: s }))}
                                                >
                                                    {s}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {isNonAcademic && (
                                        <div className="tt-preset-chips">
                                            {['LUNCH', 'LIBRARY', 'HOBBY CLUB'].map(lbl => (
                                                <button
                                                    key={lbl}
                                                    type="button"
                                                    className="tt-preset-chip"
                                                    onClick={() => setForm(f => ({ ...f, subject: lbl }))}
                                                >
                                                    {lbl}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {!isNonAcademic && (
                                    <div className="form-group">
                                        <label>Teacher *</label>
                                        <select
                                            value={form.teacher}
                                            onChange={e => setForm({ ...form, teacher: e.target.value })}
                                            required={!isNonAcademic}
                                        >
                                            <option value="">Select Teacher (from Branch)</option>
                                            {eligibleTeachers.map(t => (
                                                <option key={t._id} value={t._id}>
                                                    {t.isMatch ? '★ ' : ''}{t.name} ({t.employeeId})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="form-group">
                                    <label>{isNonAcademic ? 'Classroom Number (optional)' : 'Classroom Number *'}</label>
                                    <input
                                        value={form.roomNumber}
                                        onChange={e => setForm({ ...form, roomNumber: e.target.value })}
                                        placeholder="e.g. 406 or 423"
                                        required={!isNonAcademic}
                                    />
                                </div>
                            </div>

                            {/* Day Selection */}
                            {editId ? (
                                <div className="form-group">
                                    <label>Day of Week *</label>
                                    <select value={form.dayOfWeek} onChange={e => setForm({ ...form, dayOfWeek: e.target.value })} required>
                                        {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
                                    </select>
                                </div>
                            ) : (
                                <div className="form-group">
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                        <label style={{ margin: 0 }}>Apply to Day(s) *</label>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <button
                                                type="button"
                                                className="btn-secondary btn-xs"
                                                onClick={() => setForm(f => ({ ...f, days: [...DAYS] }))}
                                            >
                                                <CheckSquare size={12} /> All Mon–Sat
                                            </button>
                                        </div>
                                    </div>
                                    <div className="tt-day-chip-group">
                                        {DAYS.map(day => (
                                            <button
                                                key={day}
                                                type="button"
                                                className={`tt-day-chip ${form.days.includes(day) ? 'active' : ''}`}
                                                onClick={() => toggleDaySelection(day)}
                                            >
                                                {day.slice(0, 3)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Time Selection + Quick Presets */}
                            <div className="form-group">
                                <label>Quick Time Presets</label>
                                <div className="tt-preset-chips">
                                    {TIME_PRESETS.map(p => (
                                        <button
                                            key={p.label}
                                            type="button"
                                            className="tt-preset-chip"
                                            onClick={() => setForm(f => ({ ...f, startTime: p.start, endTime: p.end }))}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="form-grid-2">
                                <div className="form-group">
                                    <label>Start Time *</label>
                                    <input type="time" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} required />
                                </div>
                                <div className="form-group">
                                    <label>End Time *</label>
                                    <input type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} required />
                                </div>
                            </div>

                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : (editId ? 'Update Schedule' : 'Save Schedule')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
