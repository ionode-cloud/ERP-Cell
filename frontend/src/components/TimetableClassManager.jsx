import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import BookStackLoader from './BookStackLoader';
import TablePagination from './TablePagination';
import { usePagination } from '../hooks/usePagination';
import {
    Calendar, Clock, Users, MapPin, CheckCircle, XCircle,
    RefreshCw, History, Eye, X, Send, BookOpen, AlertCircle, CheckSquare, Edit2, Save, Lock
} from 'lucide-react';

const CLASS_STATUS_STYLES = {
    'Upcoming': { bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' },
    'Ongoing': { bg: '#d1fae5', color: '#065f46', border: '#6ee7b7' },
    'Attendance Pending': { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' },
    'Attendance Submitted': { bg: '#dcfce7', color: '#166534', border: '#86efac' },
    'Completed': { bg: '#e2e8f0', color: '#334155', border: '#cbd5e1' }
};

const ATT_STATUS_STYLES = {
    Present: { bg: '#d1fae5', color: '#065f46', border: '#10b981' },
    Absent: { bg: '#fee2e2', color: '#991b1b', border: '#ef4444' },
    Late: { bg: '#fef3c7', color: '#92400e', border: '#f59e0b' }
};

export default function TimetableClassManager({ onSubmitted }) {
    const [scheduleData, setScheduleData] = useState({
        timezone: 'Asia/Kolkata',
        todayDay: '',
        todayDate: '',
        currentTime: '',
        activeClasses: [],
        submittedToday: [],
        upcomingWeekClasses: []
    });
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [sectionTab, setSectionTab] = useState('today'); // 'today' | 'weekly' | 'history'

    // Active class marking modal
    const [activeModal, setActiveModal] = useState(null); // { timetable, scheduledDate, status, alreadySubmitted, students }
    const [modalLoading, setModalLoading] = useState(false);
    const [marksMap, setMarksMap] = useState({});
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // History date filter + detail/24h-edit modal
    const [histDate, setHistDate] = useState('');
    const [historyDetail, setHistoryDetail] = useState(null);
    const [editMode, setEditMode] = useState(false);
    const [editRows, setEditRows] = useState([]);
    const [savingEdit, setSavingEdit] = useState(false);

    const filteredHistory = histDate
        ? history.filter((h) => h.isoDate === histDate)
        : history;
    const historyPagination = usePagination(filteredHistory, 8);

    const fetchData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [clsRes, histRes] = await Promise.all([
                api.get('/attendance/teacher/classes'),
                api.get('/attendance/teacher/history')
            ]);
            setScheduleData(clsRes.data?.data || {
                timezone: 'Asia/Kolkata',
                todayDay: '',
                todayDate: '',
                currentTime: '',
                activeClasses: [],
                submittedToday: [],
                upcomingWeekClasses: []
            });
            setHistory(histRes.data?.data || []);
        } catch (err) {
            if (!silent) {
                toast.error(err?.response?.data?.message || 'Failed to load assigned classes');
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
        const timer = setInterval(() => fetchData(true), 60000);
        const onFocus = () => fetchData(true);
        window.addEventListener('focus', onFocus);
        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', onFocus);
        };
    }, [fetchData]);

    const openClassCard = async (card) => {
        setModalLoading(true);
        setConfirmOpen(false);
        try {
            const res = await api.get(`/attendance/teacher/classes/${card.timetableId}/students`);
            const detail = res.data?.data;
            const studentsList = detail?.students || [];
            const existingMap = {};
            if (Array.isArray(detail?.existingRecords) && detail.existingRecords.length > 0) {
                for (const rec of detail.existingRecords) {
                    existingMap[String(rec.student)] = rec.status;
                }
            } else {
                for (const stu of studentsList) {
                    existingMap[String(stu._id)] = 'Present';
                }
            }
            setMarksMap(existingMap);
            setActiveModal(detail);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Unable to load class students');
        } finally {
            setModalLoading(false);
        }
    };

    const setStudentStatus = (studentId, status) => {
        setMarksMap((prev) => ({ ...prev, [String(studentId)]: status }));
    };

    const selectAllStatus = (status) => {
        if (!activeModal?.students) return;
        const next = {};
        for (const s of activeModal.students) {
            next[String(s._id)] = status;
        }
        setMarksMap(next);
    };

    const rosterStudents = activeModal?.students || [];
    const totalStudentsCount = rosterStudents.length;
    const presentCount = rosterStudents.filter((s) => marksMap[String(s._id)] === 'Present').length;
    const absentCount = rosterStudents.filter((s) => marksMap[String(s._id)] === 'Absent').length;
    const lateCount = rosterStudents.filter((s) => marksMap[String(s._id)] === 'Late').length;
    const markedCount = presentCount + absentCount + lateCount;
    const attendancePct = totalStudentsCount > 0 ? Math.round((presentCount / totalStudentsCount) * 100) : 0;

    const handlePreSubmit = () => {
        if (totalStudentsCount === 0) {
            return toast.error('No students enrolled in this class');
        }
        if (markedCount !== totalStudentsCount) {
            return toast.error('Please mark Present, Absent, or Late for every student');
        }
        setConfirmOpen(true);
    };

    const handleConfirmSubmit = async () => {
        if (!activeModal?.timetable?._id) return;
        setSubmitting(true);
        try {
            const records = rosterStudents.map((s) => ({
                studentId: s._id,
                status: marksMap[String(s._id)]
            }));
            const res = await api.post(`/attendance/teacher/classes/${activeModal.timetable._id}/submit`, { records });
            toast.success(res.data?.message || 'Attendance submitted successfully');
            setConfirmOpen(false);
            setActiveModal(null);
            await fetchData(true);
            onSubmitted?.();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit attendance. Please retry.');
            setConfirmOpen(false);
        } finally {
            setSubmitting(false);
        }
    };

    const openHistoryModal = (sessionRow, startEditing = false) => {
        setHistoryDetail(sessionRow);
        setEditRows((sessionRow.students || []).map((s) => ({ ...s })));
        setEditMode(Boolean(startEditing && sessionRow.canEdit));
    };

    const handleSaveHistoryEdit = async () => {
        if (!historyDetail?.canEdit) return;
        const branchId = historyDetail.branch?._id || historyDetail.branch;
        if (!branchId) {
            return toast.error('Branch information missing for this session');
        }
        setSavingEdit(true);
        try {
            await api.put('/attendance/session', {
                timetableId: historyDetail.timetableId || undefined,
                branchId,
                subject: historyDetail.subject,
                date: historyDetail.isoDate,
                records: editRows.map((r) => ({ studentId: r.studentId, status: r.status }))
            });
            toast.success('Attendance updated within 24-hour window');
            setHistoryDetail(null);
            setEditMode(false);
            await fetchData(true);
            onSubmitted?.();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update attendance');
        } finally {
            setSavingEdit(false);
        }
    };

    if (loading) {
        return <div className="table-loading"><BookStackLoader /></div>;
    }

    const { todayDay, todayDate, currentTime, activeClasses, submittedToday, upcomingWeekClasses } = scheduleData;

    return (
        <div className="tt-class-manager">
            {/* Schedule Status Top Bar */}
            <div className="tt-schedule-topbar">
                <div className="tt-schedule-meta">
                    <span className="badge badge-sm" style={{ background: '#ede9fe', color: '#5b21b6' }}>
                        <Clock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        IST ({todayDay || '—'} · {todayDate || '—'}{currentTime ? ` · ${currentTime}` : ''})
                    </span>
                    <span className="text-muted-sm">
                        {activeClasses.length} pending class{activeClasses.length === 1 ? '' : 'es'} today
                        {submittedToday.length > 0 ? ` · ${submittedToday.length} submitted today` : ''}
                    </span>
                </div>
                <button type="button" className="btn-secondary btn-xs" onClick={() => fetchData(true)}>
                    <RefreshCw size={13} /> Refresh
                </button>
            </div>

            {/* Section Sub-Tabs */}
            <div className="std-tab-nav" style={{ marginBottom: '1rem' }}>
                <button
                    type="button"
                    className={`std-tab-btn ${sectionTab === 'today' ? 'active' : ''}`}
                    onClick={() => setSectionTab('today')}
                >
                    Today&apos;s Classes ({activeClasses.length})
                </button>
                <button
                    type="button"
                    className={`std-tab-btn ${sectionTab === 'weekly' ? 'active' : ''}`}
                    onClick={() => setSectionTab('weekly')}
                >
                    Upcoming Week ({upcomingWeekClasses.length})
                </button>
                <button
                    type="button"
                    className={`std-tab-btn ${sectionTab === 'history' ? 'active' : ''}`}
                    onClick={() => setSectionTab('history')}
                >
                    Attendance History ({history.length})
                </button>
            </div>

            {/* ── TAB 1: TODAY'S ACTIVE / PENDING CLASSES ── */}
            {sectionTab === 'today' && (
                <>
                    {activeClasses.length === 0 ? (
                        <div className="card tt-empty-card">
                            <CheckCircle size={40} color={submittedToday.length > 0 ? '#059669' : '#64748b'} style={{ margin: '0 auto .75rem' }} />
                            <h3>
                                {submittedToday.length > 0
                                    ? "All Today's Assigned Classes Submitted!"
                                    : 'No Scheduled Classes for Today'}
                            </h3>
                            <p className="text-muted-sm">
                                {submittedToday.length > 0
                                    ? 'Completed sessions have moved to Attendance History. Check Upcoming Week for future classes.'
                                    : 'Classes assigned to you in the Admin Timetable for today will appear here automatically.'}
                            </p>
                        </div>
                    ) : (
                        <div className="tt-class-grid">
                            {activeClasses.map((cls) => {
                                const stStyle = CLASS_STATUS_STYLES[cls.status] || CLASS_STATUS_STYLES['Upcoming'];
                                return (
                                    <div
                                        key={cls.timetableId}
                                        className="tt-class-card"
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => openClassCard(cls)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openClassCard(cls); }}
                                    >
                                        <div className="tt-class-card-head">
                                            <div>
                                                <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#475569', textTransform: 'uppercase', marginBottom: 6, display: 'inline-block' }}>
                                                    {cls.entryType === 'lab' ? 'Lab Session' : 'Theory Class'}
                                                </span>
                                                <h3 className="tt-class-subject">{cls.subject}</h3>
                                            </div>
                                            <span
                                                className="badge badge-sm"
                                                style={{ background: stStyle.bg, color: stStyle.color, border: `1px solid ${stStyle.border}` }}
                                            >
                                                {cls.status}
                                            </span>
                                        </div>

                                        <div className="tt-class-details">
                                            <div><BookOpen size={14} /> <span>{cls.branch?.name || '—'} · {cls.semester ? `Sem ${cls.semester}` : 'All Semesters'}</span></div>
                                            <div><MapPin size={14} /> <span>Room: {cls.roomNumber || '—'}</span></div>
                                            <div><Calendar size={14} /> <span>{cls.scheduledDate} ({cls.dayOfWeek})</span></div>
                                            <div><Clock size={14} /> <span>{cls.startTime} – {cls.endTime} IST</span></div>
                                            <div><Users size={14} /> <span>{cls.totalStudents} Enrolled Student{cls.totalStudents === 1 ? '' : 's'}</span></div>
                                        </div>

                                        <div className="tt-class-card-footer">
                                            <span className="btn-primary btn-xs" style={{ width: '100%', justifyContent: 'center' }}>
                                                {cls.status === 'Upcoming' ? 'Preview Class & Students' : 'Mark Attendance'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {submittedToday.length > 0 && (
                        <div style={{ marginTop: '1.5rem' }}>
                            <h3 className="card-title" style={{ marginBottom: '.75rem', fontSize: '.95rem' }}>
                                <CheckCircle size={16} color="#059669" /> Submitted Today ({submittedToday.length})
                            </h3>
                            <div className="tt-class-grid">
                                {submittedToday.map((cls) => {
                                    const stStyle = CLASS_STATUS_STYLES[cls.status] || CLASS_STATUS_STYLES['Attendance Submitted'];
                                    return (
                                        <div
                                            key={cls.timetableId}
                                            className="tt-class-card tt-class-card-done"
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => openClassCard(cls)}
                                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openClassCard(cls); }}
                                        >
                                            <div className="tt-class-card-head">
                                                <h3 className="tt-class-subject">{cls.subject}</h3>
                                                <span className="badge badge-sm" style={{ background: stStyle.bg, color: stStyle.color }}>
                                                    {cls.status}
                                                </span>
                                            </div>
                                            <div className="tt-class-details">
                                                <div><BookOpen size={14} /> <span>{cls.branch?.name || '—'} · {cls.semester ? `Sem ${cls.semester}` : 'All Semesters'}</span></div>
                                                <div><Clock size={14} /> <span>{cls.startTime} – {cls.endTime} IST · {cls.scheduledDate}</span></div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* ── TAB 2: UPCOMING WEEKLY SCHEDULE ── */}
            {sectionTab === 'weekly' && (
                upcomingWeekClasses.length === 0 ? (
                    <div className="card tt-empty-card">
                        <Calendar size={36} color="#64748b" style={{ margin: '0 auto .6rem' }} />
                        <h3>No Additional Weekly Classes</h3>
                        <p className="text-muted-sm">All assigned classes are either scheduled for today or not yet assigned.</p>
                    </div>
                ) : (
                    <div className="tt-class-grid">
                        {upcomingWeekClasses.map((cls) => (
                            <div key={`${cls.timetableId}-${cls.dayOfWeek}`} className="tt-class-card">
                                <div className="tt-class-card-head">
                                    <div>
                                        <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#475569', textTransform: 'uppercase', marginBottom: 6, display: 'inline-block' }}>
                                            {cls.dayOfWeek}
                                        </span>
                                        <h3 className="tt-class-subject">{cls.subject}</h3>
                                    </div>
                                    <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af' }}>
                                        Upcoming
                                    </span>
                                </div>
                                <div className="tt-class-details">
                                    <div><BookOpen size={14} /> <span>{cls.branch?.name || '—'} · {cls.semester ? `Sem ${cls.semester}` : 'All Semesters'}</span></div>
                                    <div><MapPin size={14} /> <span>Room: {cls.roomNumber || '—'}</span></div>
                                    <div><Calendar size={14} /> <span>Next Date: {cls.scheduledDate}</span></div>
                                    <div><Clock size={14} /> <span>{cls.startTime} – {cls.endTime} IST</span></div>
                                    <div><Users size={14} /> <span>{cls.totalStudents} Students</span></div>
                                </div>
                            </div>
                        ))}
                    </div>
                )
            )}

            {/* ── TAB 3: ATTENDANCE HISTORY (24H EDIT WINDOW + DATE FILTER) ── */}
            {sectionTab === 'history' && (
                <div className="card admin-table-card" style={{ marginBottom: 0 }}>
                    <div className="card-header-row" style={{ marginBottom: '.85rem', flexWrap: 'wrap', gap: '.75rem' }}>
                        <div>
                            <h3 className="card-title"><History size={18} /> Attendance History</h3>
                            <span className="text-muted-sm">Editable within 24 hours of submission; locked afterwards</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                            <input
                                type="date"
                                value={histDate}
                                onChange={(e) => setHistDate(e.target.value)}
                                max={todayDate || undefined}
                                aria-label="Filter history by date"
                                style={{ padding: '.4rem .65rem', borderRadius: 8, border: '1px solid var(--border)', fontSize: '.82rem' }}
                            />
                            {histDate && (
                                <button type="button" className="btn-secondary btn-xs" onClick={() => setHistDate('')}>
                                    Clear
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Subject</th>
                                    <th>Branch &amp; Sem</th>
                                    <th>Total</th>
                                    <th>Present</th>
                                    <th>Absent</th>
                                    <th>Late</th>
                                    <th>Attendance %</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredHistory.length === 0 ? (
                                    <tr><td colSpan={9} className="empty-row">{histDate ? 'No attendance records found for selected date' : 'No attendance sessions submitted yet'}</td></tr>
                                ) : (
                                    historyPagination.paginatedItems.map((h) => (
                                        <tr key={h.sessionKey}>
                                            <td>
                                                <div>{h.date}</div>
                                                {h.startTime && <div className="text-muted-sm">{h.startTime} – {h.endTime}</div>}
                                            </td>
                                            <td style={{ fontWeight: 600 }}>{h.subject}</td>
                                            <td>
                                                <div>{h.branch?.name || '—'}</div>
                                                <div className="text-muted-sm">{h.semester ? `Sem ${h.semester}` : 'All Sem'}</div>
                                            </td>
                                            <td>{h.totalStudents}</td>
                                            <td style={{ color: '#059669', fontWeight: 600 }}>{h.presentCount}</td>
                                            <td style={{ color: '#dc2626', fontWeight: 600 }}>{h.absentCount}</td>
                                            <td style={{ color: '#d97706', fontWeight: 600 }}>{h.lateCount}</td>
                                            <td>
                                                <span className="badge badge-sm" style={{ background: h.attendancePercentage >= 75 ? '#d1fae5' : '#fef3c7', color: h.attendancePercentage >= 75 ? '#065f46' : '#92400e' }}>
                                                    {h.attendancePercentage}%
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <button
                                                        type="button"
                                                        className="btn-secondary btn-xs"
                                                        onClick={() => openHistoryModal(h, false)}
                                                    >
                                                        <Eye size={13} /> View
                                                    </button>
                                                    {h.canEdit ? (
                                                        <button
                                                            type="button"
                                                            className="btn-secondary btn-xs"
                                                            style={{ color: '#2563eb', borderColor: '#93c5fd' }}
                                                            title="Modify attendance (within 24 hours)"
                                                            onClick={() => openHistoryModal(h, true)}
                                                        >
                                                            <Edit2 size={13} /> Edit
                                                        </button>
                                                    ) : (
                                                        <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                                            <Lock size={11} /> Locked
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <TablePagination pagination={historyPagination} />
                </div>
            )}

            {/* ── CLASS LOADING OVERLAY ── */}
            {modalLoading && (
                <div className="modal-overlay">
                    <div className="modal modal-sm" style={{ textAlign: 'center', padding: '2rem' }}>
                        <BookStackLoader />
                    </div>
                </div>
            )}

            {/* ── CLASS DETAILS & ATTENDANCE MARKING MODAL ── */}
            {activeModal && (
                <div className="modal-overlay" onClick={() => !submitting && setActiveModal(null)}>
                    <div className="modal tt-attendance-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h2 style={{ marginBottom: 4 }}>{activeModal.timetable?.subject}</h2>
                                <p className="text-muted-sm">
                                    {activeModal.timetable?.branch?.name} · {activeModal.timetable?.semester ? `Semester ${activeModal.timetable.semester}` : 'All Semesters'}
                                    {activeModal.timetable?.roomNumber ? ` · Room ${activeModal.timetable.roomNumber}` : ''}
                                    {` · ${activeModal.scheduledDate} (${activeModal.timetable?.startTime} – ${activeModal.timetable?.endTime} IST)`}
                                </p>
                            </div>
                            <button className="modal-close" onClick={() => !submitting && setActiveModal(null)}><X size={20} /></button>
                        </div>

                        <div className="modal-form">
                            {activeModal.alreadySubmitted && (
                                <div className="alert-banner" style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#065f46', marginBottom: '1rem' }}>
                                    <CheckCircle size={18} />
                                    <div>
                                        <strong>Attendance Already Submitted</strong>
                                        <p>Attendance for this scheduled session ({activeModal.scheduledDate}) has already been recorded and cannot be re-submitted.</p>
                                    </div>
                                </div>
                            )}

                            {!activeModal.alreadySubmitted && activeModal.status === 'Upcoming' && (
                                <div className="alert-banner" style={{ background: '#eff6ff', border: '1px solid #93c5fd', color: '#1e40af', marginBottom: '1rem' }}>
                                    <AlertCircle size={18} />
                                    <div>
                                        <strong>Scheduled Class Not Started Yet</strong>
                                        <p>This class is scheduled for {activeModal.timetable?.startTime} IST on {activeModal.scheduledDate}. Attendance submission unlocks once the class begins.</p>
                                    </div>
                                </div>
                            )}

                            {/* Live Summary Bar & Select All */}
                            <div className="tt-roster-controls">
                                <div className="tt-summary-chips">
                                    <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>Total: {totalStudentsCount}</span>
                                    <span className="badge badge-sm" style={{ background: '#d1fae5', color: '#065f46' }}>Present: {presentCount}</span>
                                    <span className="badge badge-sm" style={{ background: '#fee2e2', color: '#991b1b' }}>Absent: {absentCount}</span>
                                    <span className="badge badge-sm" style={{ background: '#fef3c7', color: '#92400e' }}>Late: {lateCount}</span>
                                    <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af' }}>{attendancePct}%</span>
                                </div>
                                {!activeModal.alreadySubmitted && totalStudentsCount > 0 && (
                                    <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                                        <button type="button" className="btn-secondary btn-xs" onClick={() => selectAllStatus('Present')}>
                                            <CheckSquare size={13} /> Select All Present
                                        </button>
                                        <button type="button" className="btn-secondary btn-xs" onClick={() => selectAllStatus('Absent')}>
                                            <XCircle size={13} /> All Absent
                                        </button>
                                    </div>
                                )}
                            </div>

                            {totalStudentsCount === 0 ? (
                                <div className="empty-state" style={{ padding: '2rem 1rem', textAlign: 'center' }}>
                                    No active students found matching this class&apos;s branch, semester, and academic year.
                                </div>
                            ) : (
                                <div className="table-wrapper" style={{ maxHeight: 360, overflowY: 'auto' }}>
                                    <table className="data-table admin-modern-table">
                                        <thead>
                                            <tr>
                                                <th>Student ID</th>
                                                <th>Student Name</th>
                                                <th>Branch</th>
                                                <th>Semester</th>
                                                <th>Attendance</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rosterStudents.map((stu) => {
                                                const currentStatus = marksMap[String(stu._id)] || '';
                                                return (
                                                    <tr key={stu._id}>
                                                        <td style={{ fontWeight: 600 }}>{stu.rollNo || stu.admissionNo || '—'}</td>
                                                        <td>{stu.name}</td>
                                                        <td>{stu.branch?.name || activeModal.timetable?.branch?.name || '—'}</td>
                                                        <td>Sem {stu.semester}</td>
                                                        <td>
                                                            <div className="tt-att-btn-group">
                                                                {['Present', 'Absent', 'Late'].map((opt) => {
                                                                    const selected = currentStatus === opt;
                                                                    const st = ATT_STATUS_STYLES[opt];
                                                                    return (
                                                                        <button
                                                                            key={opt}
                                                                            type="button"
                                                                            disabled={activeModal.alreadySubmitted}
                                                                            onClick={() => setStudentStatus(stu._id, opt)}
                                                                            className="tt-att-pill-btn"
                                                                            style={{
                                                                                background: selected ? st.bg : '#ffffff',
                                                                                color: selected ? st.color : '#64748b',
                                                                                borderColor: selected ? st.border : '#cbd5e1',
                                                                                fontWeight: selected ? 700 : 500
                                                                            }}
                                                                        >
                                                                            {opt}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* Confirmation Box */}
                            {confirmOpen && !activeModal.alreadySubmitted && (
                                <div className="alert-banner" style={{ background: '#fefce8', border: '1px solid #fde047', color: '#713f12', marginTop: '1rem' }}>
                                    <AlertCircle size={18} />
                                    <div style={{ flex: 1 }}>
                                        <strong>Confirm Attendance Submission</strong>
                                        <p>
                                            Submit attendance for <strong>{activeModal.timetable?.subject}</strong> ({totalStudentsCount} students: {presentCount} Present, {absentCount} Absent, {lateCount} Late · {attendancePct}%)?
                                        </p>
                                        <div style={{ display: 'flex', gap: '.5rem', marginTop: '.6rem', flexWrap: 'wrap' }}>
                                            <button type="button" className="btn-secondary btn-xs" disabled={submitting} onClick={() => setConfirmOpen(false)}>
                                                Review Again
                                            </button>
                                            <button type="button" className="btn-primary btn-xs" disabled={submitting} onClick={handleConfirmSubmit}>
                                                <Send size={13} /> {submitting ? 'Submitting...' : 'Confirm & Submit'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="modal-actions" style={{ marginTop: '1rem' }}>
                                <button type="button" className="btn-secondary" disabled={submitting} onClick={() => setActiveModal(null)}>
                                    Close
                                </button>
                                {!activeModal.alreadySubmitted && activeModal.status !== 'Upcoming' && totalStudentsCount > 0 && !confirmOpen && (
                                    <button type="button" className="btn-primary" onClick={handlePreSubmit}>
                                        <Send size={15} /> Submit Attendance
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── HISTORY DETAIL & 24H EDIT MODAL ── */}
            {historyDetail && (
                <div className="modal-overlay" onClick={() => !savingEdit && setHistoryDetail(null)}>
                    <div className="modal tt-attendance-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h2>{historyDetail.subject} — {editMode ? 'Edit Attendance (24h Window)' : 'Attendance Record'}</h2>
                                <p className="text-muted-sm">
                                    {historyDetail.date}
                                    {historyDetail.startTime ? ` · ${historyDetail.startTime} – ${historyDetail.endTime} IST` : ''}
                                    {historyDetail.branch?.name ? ` · ${historyDetail.branch.name}` : ''}
                                    {historyDetail.semester ? ` · Sem ${historyDetail.semester}` : ''}
                                </p>
                            </div>
                            <button className="modal-close" onClick={() => !savingEdit && setHistoryDetail(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <div className="tt-roster-controls">
                                <div className="tt-summary-chips">
                                    <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>Total: {editRows.length}</span>
                                    <span className="badge badge-sm" style={{ background: '#d1fae5', color: '#065f46' }}>Present: {editRows.filter(s => s.status === 'Present').length}</span>
                                    <span className="badge badge-sm" style={{ background: '#fee2e2', color: '#991b1b' }}>Absent: {editRows.filter(s => s.status === 'Absent').length}</span>
                                    <span className="badge badge-sm" style={{ background: '#fef3c7', color: '#92400e' }}>Late: {editRows.filter(s => s.status === 'Late').length}</span>
                                </div>
                                {historyDetail.canEdit && !editMode && (
                                    <button type="button" className="btn-secondary btn-xs" onClick={() => setEditMode(true)}>
                                        <Edit2 size={13} /> Edit Attendance
                                    </button>
                                )}
                            </div>
                            <div className="table-wrapper" style={{ maxHeight: 360, overflowY: 'auto' }}>
                                <table className="data-table admin-modern-table">
                                    <thead>
                                        <tr>
                                            <th>Student ID</th>
                                            <th>Student Name</th>
                                            <th>Semester</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {editRows.map((s, idx) => {
                                            const st = ATT_STATUS_STYLES[s.status] || ATT_STATUS_STYLES.Present;
                                            return (
                                                <tr key={s.studentId || idx}>
                                                    <td style={{ fontWeight: 600 }}>{s.rollNo}</td>
                                                    <td>{s.name}</td>
                                                    <td>{s.semester ? `Sem ${s.semester}` : '—'}</td>
                                                    <td>
                                                        {editMode ? (
                                                            <div className="tt-att-btn-group">
                                                                {['Present', 'Absent', 'Late'].map((opt) => {
                                                                    const selected = s.status === opt;
                                                                    const optStyle = ATT_STATUS_STYLES[opt];
                                                                    return (
                                                                        <button
                                                                            key={opt}
                                                                            type="button"
                                                                            onClick={() => setEditRows((prev) => prev.map((r, i) => i === idx ? { ...r, status: opt } : r))}
                                                                            className="tt-att-pill-btn"
                                                                            style={{
                                                                                background: selected ? optStyle.bg : '#ffffff',
                                                                                color: selected ? optStyle.color : '#64748b',
                                                                                borderColor: selected ? optStyle.border : '#cbd5e1',
                                                                                fontWeight: selected ? 700 : 500
                                                                            }}
                                                                        >
                                                                            {opt}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        ) : (
                                                            <span className="badge badge-sm" style={{ background: st.bg, color: st.color }}>
                                                                {s.status}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <div className="modal-actions" style={{ marginTop: '1rem' }}>
                                <button type="button" className="btn-secondary" disabled={savingEdit} onClick={() => setHistoryDetail(null)}>Close</button>
                                {editMode && (
                                    <button type="button" className="btn-primary" disabled={savingEdit} onClick={handleSaveHistoryEdit}>
                                        <Save size={15} /> {savingEdit ? 'Saving...' : 'Save Changes'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
