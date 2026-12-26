import BookStackLoader from '../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { CheckCircle, XCircle, Clock, Calendar, BookOpen, ClipboardCheck, AlertTriangle } from 'lucide-react';
import TablePagination from '../components/TablePagination';
import { usePagination } from '../hooks/usePagination';

const STATUS_BADGE = {
    Present: { bg: '#d1fae5', color: '#059669' },
    Absent: { bg: '#fee2e2', color: '#dc2626' },
    Late: { bg: '#fef3c7', color: '#d97706' },
};

export default function MyAttendance() {
    const [records, setRecords] = useState([]);
    const [summary, setSummary] = useState({ total: 0, present: 0, absent: 0, late: 0, percentage: 0, bySubject: [] });
    const [loading, setLoading] = useState(true);

    // Filters
    const [subjectFilter, setSubjectFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [dateFilter, setDateFilter] = useState('');

    useEffect(() => {
        api.get('/attendance/me')
            .then((res) => {
                const data = res.data?.data;
                const list = Array.isArray(data) ? data : (data?.records || []);
                setRecords(list);

                const present = list.filter((r) => r.status === 'Present').length;
                const absent = list.filter((r) => r.status === 'Absent').length;
                const late = list.filter((r) => r.status === 'Late').length;
                const total = list.length || data?.total || 0;
                const fallbackPresent = list.length > 0 ? present : (data?.present || 0);
                const percentage = total > 0 ? Math.round((fallbackPresent / total) * 100) : (data?.percentage || 0);

                setSummary({
                    total,
                    present: fallbackPresent,
                    absent: list.length > 0 ? absent : Math.max(0, total - fallbackPresent),
                    late,
                    percentage,
                    bySubject: Array.isArray(data?.bySubject) ? data.bySubject : [],
                });
            })
            .catch(() => toast.error('Failed to load attendance'))
            .finally(() => setLoading(false));
    }, []);

    const subjectStats = (() => {
        if (records.length > 0) {
            const map = {};
            records.forEach((r) => {
                const subj = r.subject || 'General';
                if (!map[subj]) map[subj] = { subject: subj, total: 0, present: 0, absent: 0, late: 0 };
                map[subj].total += 1;
                if (r.status === 'Present') map[subj].present += 1;
                else if (r.status === 'Absent') map[subj].absent += 1;
                else if (r.status === 'Late') map[subj].late += 1;
            });
            return Object.values(map)
                .map((s) => ({
                    ...s,
                    percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0,
                }))
                .sort((a, b) => a.subject.localeCompare(b.subject));
        }
        return summary.bySubject;
    })();

    const filteredRecords = records.filter((r) => {
        if (subjectFilter && (r.subject || 'General') !== subjectFilter) return false;
        if (statusFilter && r.status !== statusFilter) return false;
        if (dateFilter) {
            const rIso = r.date ? new Date(r.date).toISOString().split('T')[0] : '';
            if (rIso !== dateFilter) return false;
        }
        return true;
    });
    const pagination = usePagination(filteredRecords, 10);

    const applySubjectFilter = (subj) => {
        setSubjectFilter((prev) => (prev === subj ? '' : subj));
        pagination.resetPage();
    };

    const handleStatusFilter = (st) => {
        setStatusFilter(st);
        pagination.resetPage();
    };

    const handleDateFilter = (val) => {
        setDateFilter(val);
        pagination.resetPage();
    };

    const statusIcon = (s) => {
        if (s === 'Present') return <CheckCircle size={15} color="#059669" />;
        if (s === 'Absent') return <XCircle size={15} color="#dc2626" />;
        return <Clock size={15} color="#d97706" />;
    };

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    const { total, present, absent, late, percentage: pct } = summary;
    const isShortage = total > 0 && pct < 75;

    return (
        <div className="page">
            <div className="page-header" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                <div>
                    <h1 className="page-title">My Attendance</h1>
                    <p className="page-subtitle">
                        {total} class session{total === 1 ? '' : 's'} recorded across {subjectStats.length} subject{subjectStats.length === 1 ? '' : 's'}
                    </p>
                </div>
                {total > 0 && (
                    <span className={`badge ${isShortage ? 'badge-error' : 'badge-success'}`}>
                        {isShortage ? `Shortage (${pct}% < 75%)` : `Eligible (${pct}% ≥ 75%)`}
                    </span>
                )}
            </div>

            {isShortage && (
                <div className="alert-banner alert-warning" style={{ marginBottom: '1rem' }}>
                    <AlertTriangle size={20} color="#d97706" />
                    <div>
                        <strong>Attendance Shortage Warning</strong>
                        <p style={{ margin: '2px 0 0', fontSize: '.85rem' }}>
                            Your overall attendance is <strong>{pct}%</strong>. At least <strong>75%</strong> attendance is required for exam eligibility.
                        </p>
                    </div>
                </div>
            )}

            {/* ── Summary Stat Cards ── */}
            <div className="my-att-stats-grid">
                <div className="std-stat-card">
                    <div className="std-stat-icon" style={{ background: '#eef2ff' }}><Calendar size={20} color="#4f46e5" /></div>
                    <div className="std-stat-body">
                        <div className="std-stat-value" style={{ color: '#4f46e5' }}>{total}</div>
                        <div className="std-stat-label">Total Classes</div>
                    </div>
                </div>
                <div className="std-stat-card">
                    <div className="std-stat-icon" style={{ background: '#d1fae5' }}><CheckCircle size={20} color="#059669" /></div>
                    <div className="std-stat-body">
                        <div className="std-stat-value" style={{ color: '#059669' }}>{present}</div>
                        <div className="std-stat-label">Present</div>
                    </div>
                </div>
                <div className="std-stat-card">
                    <div className="std-stat-icon" style={{ background: '#fee2e2' }}><XCircle size={20} color="#dc2626" /></div>
                    <div className="std-stat-body">
                        <div className="std-stat-value" style={{ color: '#dc2626' }}>{absent}</div>
                        <div className="std-stat-label">Absent</div>
                    </div>
                </div>
                <div className="std-stat-card">
                    <div className="std-stat-icon" style={{ background: '#fef3c7' }}><Clock size={20} color="#d97706" /></div>
                    <div className="std-stat-body">
                        <div className="std-stat-value" style={{ color: '#d97706' }}>{late}</div>
                        <div className="std-stat-label">Late</div>
                    </div>
                </div>
                <div className="std-stat-card">
                    <div className="std-stat-icon" style={{ background: isShortage ? '#fee2e2' : '#dbeafe' }}>
                        <ClipboardCheck size={20} color={isShortage ? '#dc2626' : '#2563eb'} />
                    </div>
                    <div className="std-stat-body">
                        <div className="std-stat-value" style={{ color: isShortage ? '#dc2626' : '#1e40af' }}>{pct}%</div>
                        <div className="std-stat-label">Attendance</div>
                    </div>
                </div>
            </div>

            {/* ── Overall Progress + Subject Breakdown ── */}
            {subjectStats.length > 0 && (
                <div className="card" style={{ marginBottom: '1.25rem' }}>
                    <div className="card-header-row" style={{ marginBottom: '1rem', flexWrap: 'wrap', gap: '.5rem' }}>
                        <h2 className="card-title"><BookOpen size={18} />Subject-wise Attendance</h2>
                        {subjectFilter && (
                            <button type="button" className="btn-secondary btn-xs" onClick={() => applySubjectFilter(subjectFilter)}>
                                Show All Subjects
                            </button>
                        )}
                    </div>
                    <div className="my-att-subjects-grid">
                        {subjectStats.map((s) => {
                            const barColor = s.percentage >= 75 ? '#059669' : s.percentage >= 60 ? '#d97706' : '#dc2626';
                            const barBg = s.percentage >= 75 ? '#d1fae5' : s.percentage >= 60 ? '#fef3c7' : '#fee2e2';
                            const isSelected = subjectFilter === s.subject;
                            return (
                                <button
                                    key={s.subject}
                                    type="button"
                                    onClick={() => applySubjectFilter(s.subject)}
                                    className={`my-att-subject-card ${isSelected ? 'active' : ''}`}
                                >
                                    <div className="my-att-subject-head">
                                        <span className="my-att-subject-name" title={s.subject}>{s.subject}</span>
                                        <span className="badge badge-sm" style={{ background: barBg, color: barColor }}>
                                            {s.percentage}%
                                        </span>
                                    </div>
                                    <div className="progress-bar-container" style={{ height: 8, marginBottom: '.45rem' }}>
                                        <div className="progress-bar" style={{ width: `${s.percentage}%`, background: barColor }} />
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.74rem', color: 'var(--text-muted)' }}>
                                        <span>{s.present} present / {s.total} classes</span>
                                        {s.absent > 0 && <span style={{ color: '#dc2626', fontWeight: 600 }}>{s.absent} absent</span>}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ── Attendance History Table ── */}
            {records.length > 0 ? (
                <div className="card admin-table-card">
                    <div className="card-header-row" style={{ marginBottom: '.85rem', flexWrap: 'wrap', gap: '.75rem' }}>
                        <h2 className="card-title" style={{ margin: 0 }}>
                            <ClipboardCheck size={18} />Attendance Log
                            <span className="text-muted-sm" style={{ marginLeft: '.45rem', fontWeight: 500 }}>({filteredRecords.length})</span>
                        </h2>
                        <div className="my-filter-pills">
                            {['', 'Present', 'Absent', 'Late'].map((st) => (
                                <button
                                    key={st || 'all'}
                                    type="button"
                                    className={`my-filter-pill ${statusFilter === st ? 'active' : ''}`}
                                    onClick={() => handleStatusFilter(st)}
                                >
                                    {st || 'All'}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                        <select
                            value={subjectFilter}
                            onChange={(e) => { setSubjectFilter(e.target.value); pagination.resetPage(); }}
                            style={{ flex: '1 1 180px', maxWidth: 260 }}
                        >
                            <option value="">All Subjects</option>
                            {subjectStats.map((s) => (
                                <option key={s.subject} value={s.subject}>{s.subject}</option>
                            ))}
                        </select>
                        <input
                            type="date"
                            value={dateFilter}
                            onChange={(e) => handleDateFilter(e.target.value)}
                            max={new Date().toISOString().split('T')[0]}
                            aria-label="Filter attendance by date"
                            style={{ flex: '0 1 170px' }}
                        />
                        {(subjectFilter || statusFilter || dateFilter) && (
                            <button
                                type="button"
                                className="btn-secondary btn-xs"
                                onClick={() => {
                                    setSubjectFilter('');
                                    setStatusFilter('');
                                    setDateFilter('');
                                    pagination.resetPage();
                                }}
                            >
                                Clear Filters
                            </button>
                        )}
                    </div>

                    {filteredRecords.length === 0 ? (
                        <div className="empty-state-sm">No attendance records match the selected filters.</div>
                    ) : (
                        <>
                            <div className="table-wrapper">
                                <table className="data-table admin-modern-table">
                                    <thead>
                                        <tr>
                                            <th>Subject</th>
                                            <th>Date</th>
                                            <th>Class Time</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pagination.paginatedItems.map((r, i) => {
                                            const badgeStyle = STATUS_BADGE[r.status] || { bg: '#f1f5f9', color: '#475569' };
                                            const timeLabel = r.startTime && r.endTime
                                                ? `${r.startTime} – ${r.endTime}`
                                                : (r.startTime || '—');
                                            return (
                                                <tr key={r._id || i}>
                                                    <td style={{ fontWeight: 600 }}>{r.subject || '—'}</td>
                                                    <td>
                                                        {r.date
                                                            ? new Date(r.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                                                            : '—'}
                                                    </td>
                                                    <td className="text-muted-sm">{timeLabel}</td>
                                                    <td>
                                                        <span
                                                            className="badge badge-sm"
                                                            style={{
                                                                background: badgeStyle.bg,
                                                                color: badgeStyle.color,
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: 5,
                                                            }}
                                                        >
                                                            {statusIcon(r.status)}
                                                            {r.status}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <TablePagination pagination={pagination} />
                        </>
                    )}
                </div>
            ) : (
                <div className="card">
                    <div className="empty-state" style={{ padding: '2.5rem' }}>No attendance records available.</div>
                </div>
            )}
        </div>
    );
}
