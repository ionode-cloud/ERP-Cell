import BookStackLoader from '../../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import TimetableGrid from '../../components/TimetableGrid';
import { Calendar, Clock, MapPin, BookOpen, Grid, LayoutGrid } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function TeacherTimetable() {
    const [entries, setEntries] = useState([]);
    const [todayDay, setTodayDay] = useState('');
    const [todayClasses, setTodayClasses] = useState([]);
    const [upcomingClasses, setUpcomingClasses] = useState([]);
    const [filterDay, setFilterDay] = useState('');
    const [filterWeek, setFilterWeek] = useState('current');
    const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'cards'
    const [loading, setLoading] = useState(true);

    const loadTimetable = useCallback((silent = false) => {
        api.get(`/timetable/me?_t=${Date.now()}`)
            .then((res) => {
                setEntries(res.data.data || []);
                setTodayDay(res.data.todayDay || '');
                setTodayClasses(res.data.todayClasses || []);
                setUpcomingClasses(res.data.upcomingClasses || []);
            })
            .catch(() => {
                if (!silent) toast.error('Failed to load your timetable');
            })
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadTimetable();
        const onFocus = () => loadTimetable(true);
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, [loadTimetable]);

    const visibleDays = filterDay ? [filterDay] : DAYS;

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">My Timetable</h1>
                    <p className="page-subtitle">Weekly schedule assigned to you ({todayDay || 'Today'})</p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem' }}>
                    <button
                        className="btn-secondary"
                        onClick={() => setViewMode(v => v === 'grid' ? 'cards' : 'grid')}
                    >
                        {viewMode === 'grid' ? <LayoutGrid size={16} /> : <Grid size={16} />}
                        {viewMode === 'grid' ? 'Card View' : 'Grid View'}
                    </button>
                    <select value={filterDay} onChange={e => setFilterDay(e.target.value)} style={{ width: 'auto' }}>
                        <option value="">All Days</option>
                        {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                    <select value={filterWeek} onChange={e => setFilterWeek(e.target.value)} style={{ width: 'auto' }}>
                        <option value="current">Current Week</option>
                        <option value="all">Full Semester Weekly</option>
                    </select>
                </div>
            </div>

            {/* Today & Upcoming Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div className="card" style={{ marginBottom: 0 }}>
                    <div className="card-header-row" style={{ marginBottom: '.85rem' }}>
                        <h2 className="card-title"><Calendar size={18} /> Today's Classes ({todayDay})</h2>
                        <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af' }}>{todayClasses.length}</span>
                    </div>
                    {todayClasses.length === 0 ? (
                        <p className="text-muted-sm">No classes scheduled for today.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                            {todayClasses.map(c => (
                                <div key={c._id} style={{ padding: '.7rem', borderRadius: 10, border: '1px solid #c7d2fe', background: '#eef2ff' }}>
                                    <div style={{ fontWeight: 600 }}>{c.subject}</div>
                                    <div className="text-muted-sm">
                                        {c.branch?.code || c.branch?.name} · Sem {c.semester} · {c.className}-{c.section}
                                    </div>
                                    <div className="text-muted-sm" style={{ display: 'flex', gap: '1rem', marginTop: 4 }}>
                                        <span><Clock size={13} /> {c.startTime} - {c.endTime}</span>
                                        <span><MapPin size={13} /> Room {c.roomNumber}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="card" style={{ marginBottom: 0 }}>
                    <div className="card-header-row" style={{ marginBottom: '.85rem' }}>
                        <h2 className="card-title"><Clock size={18} /> Upcoming Today</h2>
                        <span className="badge badge-sm" style={{ background: '#d1fae5', color: '#065f46' }}>{upcomingClasses.length}</span>
                    </div>
                    {upcomingClasses.length === 0 ? (
                        <p className="text-muted-sm">No remaining classes scheduled for today.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                            {upcomingClasses.map(c => (
                                <div key={c._id} style={{ padding: '.7rem', borderRadius: 10, border: '1px solid var(--border)', background: '#f8fafc' }}>
                                    <div style={{ fontWeight: 600 }}>{c.subject}</div>
                                    <div className="text-muted-sm">
                                        {c.branch?.code || c.branch?.name} · Sem {c.semester} · {c.className}-{c.section}
                                    </div>
                                    <div className="text-muted-sm" style={{ display: 'flex', gap: '1rem', marginTop: 4 }}>
                                        <span><Clock size={13} /> {c.startTime} - {c.endTime}</span>
                                        <span><MapPin size={13} /> Room {c.roomNumber}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Weekly Timetable */}
            {viewMode === 'grid' ? (
                <TimetableGrid
                    entries={entries}
                    visibleDays={visibleDays}
                    title="My Weekly Teaching Timetable"
                    subtitle={todayDay ? `Today is ${todayDay}` : ''}
                    todayDay={todayDay}
                    highlightToday
                    showClassMeta
                />
            ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
                {visibleDays.map(day => {
                    const isToday = day === todayDay;
                    const dayItems = entries
                        .filter(e => e.dayOfWeek === day)
                        .sort((a, b) => a.startTime.localeCompare(b.startTime));
                    return (
                        <div
                            key={day}
                            className="card"
                            style={{
                                marginBottom: 0,
                                borderColor: isToday ? 'var(--primary)' : 'var(--border)',
                                boxShadow: isToday ? '0 0 0 2px rgba(79,70,229,0.12)' : undefined
                            }}
                        >
                            <div className="card-header-row" style={{ marginBottom: '.85rem' }}>
                                <h3 className="card-title">
                                    <BookOpen size={16} /> {day}
                                    {isToday && (
                                        <span className="badge badge-sm" style={{ marginLeft: 8, background: '#4f46e5', color: '#fff' }}>
                                            Today
                                        </span>
                                    )}
                                </h3>
                                <span className="text-muted-sm">{dayItems.length} class(es)</span>
                            </div>
                            {dayItems.length === 0 ? (
                                <p className="text-muted-sm">No classes scheduled</p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                                    {dayItems.map(item => (
                                        <div key={item._id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '.7rem', background: '#f8fafc' }}>
                                            <div style={{ fontWeight: 600 }}>{item.subject}</div>
                                            <div className="text-muted-sm">
                                                {item.branch?.code || item.branch?.name} · Sem {item.semester} · {item.className}-{item.section}
                                            </div>
                                            <div className="text-muted-sm" style={{ display: 'flex', gap: '1rem', marginTop: 4 }}>
                                                <span><Clock size={13} /> {item.startTime} - {item.endTime}</span>
                                                <span><MapPin size={13} /> Room {item.roomNumber}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            )}
        </div>
    );
}
