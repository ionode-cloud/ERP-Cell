import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import {
    LayoutDashboard, Users, GraduationCap, BookOpen,
    IndianRupee, ClipboardCheck, LogOut, Menu, X, ChevronRight,
    PenLine, Award, Shield, CalendarDays, FileQuestion, Megaphone
} from 'lucide-react';
import { useEffect, useState } from 'react';
import api from '../api/axios';

const adminNav = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/students', icon: GraduationCap, label: 'Students' },
    { to: '/teachers', icon: Users, label: 'Teachers' },
    { to: '/branches', icon: BookOpen, label: 'Branches' },
    { to: '/fees', icon: IndianRupee, label: 'Fees' },
    { to: '/attendance', icon: ClipboardCheck, label: 'Attendance' },
    { to: '/timetable', icon: CalendarDays, label: 'Timetable' },
    { to: '/notice-board', icon: Megaphone, label: 'Notice Board' },
    { to: '/certificates', icon: Award, label: 'Certificates' },
    { to: '/admin-console', icon: Shield, label: 'Admin Console' },
];

const teacherNav = [
    { to: '/teacher-dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/notice-board', icon: Megaphone, label: 'Notice Board' },
    { to: '/teacher-timetable', icon: CalendarDays, label: 'Timetable' },
    { to: '/teacher-quizzes', icon: FileQuestion, label: 'Online Quiz' },
    { to: '/create-class', icon: PenLine, label: 'Today Class' },
    { to: '/marks', icon: Award, label: 'Marks' },
    { to: '/students', icon: GraduationCap, label: 'Students' },
    { to: '/attendance', icon: ClipboardCheck, label: 'Attendance' },
];

const studentNav = [
    { to: '/student-dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/notice-board', icon: Megaphone, label: 'Notice Board' },
    { to: '/student-timetable', icon: CalendarDays, label: 'Timetable' },
    { to: '/student-quizzes', icon: FileQuestion, label: 'Online Quiz' },
    { to: '/certificates-marks', icon: Award, label: 'Certificate & Marks' },
    { to: '/my-fees', icon: IndianRupee, label: 'My Fees' },
    { to: '/my-attendance', icon: ClipboardCheck, label: 'My Attendance' },
];

export default function Layout() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [open, setOpen] = useState(true);
    const [openPath, setOpenPath] = useState(null);
    const [unreadNotices, setUnreadNotices] = useState(0);
    const mobileOpen = openPath === location.pathname;

    const navItems = user?.role === 'admin' ? adminNav
        : user?.role === 'teacher' ? teacherNav
            : studentNav;

    // Fetch unread notice count for Teacher/Student so the sidebar blinks red on new notices
    useEffect(() => {
        if (!user || user.role === 'admin') {
            return undefined;
        }
        let cancelled = false;
        const loadUnread = () => {
            api.get('/notices/unread-count')
                .then((res) => {
                    if (!cancelled) setUnreadNotices(res.data?.unreadCount || 0);
                })
                .catch(() => {});
        };
        loadUnread();
        const onUpdate = (e) => {
            if (typeof e?.detail?.unreadCount === 'number') {
                setUnreadNotices(e.detail.unreadCount);
            } else {
                loadUnread();
            }
        };
        const interval = setInterval(loadUnread, 30000);
        window.addEventListener('notices-updated', onUpdate);
        window.addEventListener('focus', loadUnread);
        return () => {
            cancelled = true;
            clearInterval(interval);
            window.removeEventListener('notices-updated', onUpdate);
            window.removeEventListener('focus', loadUnread);
        };
    }, [user, location.pathname]);

    // Prevent background scrolling when mobile drawer is open & close if resized to desktop
    useEffect(() => {
        if (!mobileOpen) return undefined;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onResize = () => {
            if (window.innerWidth > 1023) setOpenPath(null);
        };
        window.addEventListener('resize', onResize);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('resize', onResize);
        };
    }, [mobileOpen]);

    const handleLogout = () => {
        setOpenPath(null);
        logout();
        navigate('/login');
    };

    const handleSidebarToggle = () => {
        if (window.innerWidth <= 1023) {
            setOpenPath(null);
        } else {
            setOpen(!open);
        }
    };

    return (
        <div className="layout">
            {/* Mobile / Tablet Top Header */}
            <header className="mobile-topbar no-print">
                <button
                    type="button"
                    className="mobile-hamburger-btn"
                    aria-label="Open navigation menu"
                    aria-expanded={mobileOpen}
                    onClick={() => setOpenPath(location.pathname)}
                >
                    <Menu size={22} />
                </button>
                <span className="mobile-topbar-logo">🎓 College ERP</span>
                {user && (
                    <div className="mobile-topbar-user">
                        <div className="user-avatar mobile-user-avatar">{user.name?.charAt(0).toUpperCase()}</div>
                        <span className="mobile-role-badge">{user.role}</span>
                    </div>
                )}
            </header>

            {/* Mobile Semi-Transparent Backdrop */}
            {mobileOpen && (
                <div
                    className="sidebar-backdrop no-print"
                    aria-hidden="true"
                    onClick={() => setOpenPath(null)}
                />
            )}

            <aside className={`sidebar ${open ? 'sidebar-open' : 'sidebar-closed'} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
                <div className="sidebar-header">
                    {(open || mobileOpen) && <span className="sidebar-logo">🎓 College ERP</span>}
                    <button
                        type="button"
                        className="sidebar-toggle"
                        aria-label={mobileOpen ? 'Close navigation menu' : (open ? 'Collapse sidebar' : 'Expand sidebar')}
                        onClick={handleSidebarToggle}
                    >
                        {(open || mobileOpen) ? <X size={20} /> : <Menu size={20} />}
                    </button>
                </div>

                {(open || mobileOpen) && user && (
                    <div className="sidebar-user">
                        <div className="user-avatar">{user.name?.charAt(0).toUpperCase()}</div>
                        <div className="sidebar-user-meta">
                            <div className="user-name">{user.name}</div>
                            <div className="user-role">{user.role}</div>
                        </div>
                    </div>
                )}

                <nav className="sidebar-nav">
                    {navItems.map(({ to, icon, label }) => {
                        const NavIcon = icon;
                        const showBlink = to === '/notice-board' && user?.role && user.role !== 'admin' && unreadNotices > 0;
                        return (
                            <NavLink
                                key={to}
                                to={to}
                                onClick={() => setOpenPath(null)}
                                className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
                            >
                                <NavIcon size={20} className="nav-link-icon" />
                                {(open || mobileOpen) && <span className="nav-link-label">{label}</span>}
                                {showBlink && (
                                    (open || mobileOpen)
                                        ? <span className="notice-blink-pill ml-auto">New Notice</span>
                                        : <span className="notice-blink-dot ml-auto" title="New Notice" />
                                )}
                                {(!showBlink && (open || mobileOpen)) && <ChevronRight size={14} className="ml-auto nav-link-arrow" />}
                            </NavLink>
                        );
                    })}
                </nav>

                <button type="button" className="logout-btn" onClick={handleLogout}>
                    <LogOut size={20} />
                    {(open || mobileOpen) && <span>Logout</span>}
                </button>
            </aside>

            <main className="main-content">
                <Outlet />
            </main>
        </div>
    );
}
