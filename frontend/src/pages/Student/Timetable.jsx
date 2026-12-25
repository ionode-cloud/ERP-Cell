import BookStackLoader from '../../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import TimetableGrid from '../../components/TimetableGrid';
import { CalendarDays, Printer, RefreshCw } from 'lucide-react';

export default function StudentTimetable() {
    const [entries, setEntries] = useState([]);
    const [branch, setBranch] = useState(null);
    const [studentInfo, setStudentInfo] = useState(null);
    const [todayDay, setTodayDay] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const fetchLatest = useCallback(() => {
        return api.get(`/timetable/me?_t=${Date.now()}`)
            .then((res) => {
                setEntries(res.data.data || []);
                setBranch(res.data.branch || null);
                setStudentInfo(res.data.studentInfo || null);
                setTodayDay(res.data.todayDay || '');
            });
    }, []);

    useEffect(() => {
        let active = true;
        fetchLatest()
            .catch(() => {
                if (active) toast.error('Failed to load your class timetable');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        const onFocus = () => { fetchLatest().catch(() => {}); };
        window.addEventListener('focus', onFocus);
        return () => {
            active = false;
            window.removeEventListener('focus', onFocus);
        };
    }, [fetchLatest]);

    const handleRefresh = () => {
        setRefreshing(true);
        fetchLatest()
            .catch(() => toast.error('Failed to load your class timetable'))
            .finally(() => setRefreshing(false));
    };

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    const titleParts = [];
    if (branch?.code || branch?.name) titleParts.push(branch.code || branch.name);
    if (studentInfo?.academicYear) titleParts.push(studentInfo.academicYear);
    if (studentInfo?.semester) titleParts.push(`Sem ${studentInfo.semester}`);
    if (studentInfo?.className || studentInfo?.section) {
        const clsSec = [studentInfo.className, studentInfo.section].filter(Boolean).join('-');
        if (clsSec) titleParts.push(clsSec);
    }
    const gridTitle = `${titleParts.length ? titleParts.join(' / ') : 'Class'} Timetable`;

    return (
        <div className="page">
            <div className="page-header no-print">
                <div>
                    <h1 className="page-title"><CalendarDays size={22} style={{ verticalAlign: 'middle', marginRight: 8 }} />Class Timetable</h1>
                    <p className="page-subtitle">
                        {branch?.name ? `${branch.name} (${branch.code})` : 'Your registered branch weekly schedule'}
                        {todayDay ? ` · Today is ${todayDay}` : ''}
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '.6rem' }}>
                    <button className="btn-secondary" onClick={handleRefresh} disabled={refreshing}>
                        <RefreshCw size={16} /> {refreshing ? 'Refreshing...' : 'Refresh'}
                    </button>
                    <button className="btn-secondary" onClick={() => window.print()}>
                        <Printer size={16} /> Print Timetable
                    </button>
                </div>
            </div>

            {entries.length === 0 ? (
                <div className="card">
                    <div className="empty-state">
                        No timetable has been published for your branch ({branch?.name || 'your branch'}) yet. Please check back later or contact admin.
                    </div>
                </div>
            ) : (
                <TimetableGrid
                    entries={entries}
                    title={gridTitle}
                    subtitle={branch?.name ? `${branch.name} — Weekly Schedule` : ''}
                    todayDay={todayDay}
                    highlightToday
                />
            )}
        </div>
    );
}
