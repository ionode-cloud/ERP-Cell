import BookStackLoader from '../components/BookStackLoader';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/useAuth';
import CredentialsTab from '../components/CredentialsTab';
import ProfileAvatar from '../components/ProfileAvatar';
import TimetableClassManager from '../components/TimetableClassManager';
import TablePagination from '../components/TablePagination';
import { usePagination } from '../hooks/usePagination';
import toast from 'react-hot-toast';
import {
    Users, ClipboardCheck, GraduationCap, BookOpen, Mail, Phone, Award,
    CheckCircle, PenLine, X, Calendar, Key, Copy,
    Heart, Landmark, School, Home, FileText, User, Briefcase,
    Megaphone, ArrowRight
} from 'lucide-react';

const STATUS_COLORS = { Present: '#059669', Absent: '#dc2626', Late: '#d97706' };
const STATUS_BG = { Present: '#d1fae5', Absent: '#fee2e2', Late: '#fef9c3' };

// ─── Detail UI Helpers ───
function DetailRow({ label, value }) {
    return (
        <div className="detail-row">
            <span className="detail-label">{label}</span>
            <span className="detail-value">{value || <span style={{ color: '#94a3b8' }}>—</span>}</span>
        </div>
    );
}

function DetailCard({ icon, title, color = '#4f46e5', children }) {
    const SectionIcon = icon;
    return (
        <div className="card" style={{ marginBottom: 0 }}>
            <div className="card-header-row" style={{ marginBottom: '1rem' }}>
                <h2 className="card-title">
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 8, background: color + '18', color, marginRight: 8 }}>
                        <SectionIcon size={16} />
                    </span>
                    {title}
                </h2>
            </div>
            {children}
        </div>
    );
}

// ─── MAIN TEACHER DASHBOARD ───
export default function TeacherDashboard() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [students, setStudents] = useState([]);
    const [attendance, setAttendance] = useState([]);
    const [noticeAlert, setNoticeAlert] = useState({ unreadCount: 0, latestNotice: null });
    const [loading, setLoading] = useState(true);
    const [credModal, setCredModal] = useState(null); // { studentId, name, loginId }
    const [copied, setCopied] = useState('');
    const [activeTab, setActiveTab] = useState('overview');
    const studentsPagination = usePagination(students, 10);

    const TABS = [
        { id: 'overview', label: 'Overview' },
        { id: 'create-class', label: 'Today Class' },
        { id: 'details', label: 'My Details' },
        { id: 'credentials', label: 'Credentials' },
    ];

    const fetchAll = async () => {
        try {
            const [profRes, noticeRes] = await Promise.all([
                api.get('/teachers/me'),
                api.get('/notices/unread-count').catch(() => ({ data: { unreadCount: 0, latestNotice: null } }))
            ]);
            const prof = profRes.data.data;
            setProfile(prof);
            setNoticeAlert({
                unreadCount: noticeRes.data?.unreadCount || 0,
                latestNotice: noticeRes.data?.latestNotice || null
            });
            const branchId = prof?.branch?._id || prof?.branch;
            if (branchId) {
                const stuRes = await api.get(`/students?branch=${branchId}&limit=200`);
                setStudents(stuRes.data.data || []);
                try {
                    const attRes = await api.get(`/attendance/branch/${branchId}`);
                    setAttendance(attRes.data.data || []);
                } catch {
                    setAttendance([]);
                }
            }
        } catch (e) {
            console.error(e);
            toast.error('Failed to load profile');
        } finally { setLoading(false); }
    };

    const refreshAttendance = async () => {
        if (!profile) return;
        const branchId = profile.branch?._id || profile.branch;
        if (!branchId) return;
        try {
            const res = await api.get(`/attendance/branch/${branchId}`);
            setAttendance(res.data.data || []);
        } catch {
            toast.error('Failed to refresh attendance');
        }
    };

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 2000);
    };

    const openCredModal = (student) => {
        const loginId = (student.userId?.loginId || student.email || '').toLowerCase();
        setCredModal({
            studentId: student._id,
            name: student.name,
            loginId,
        });
    };

    useEffect(() => { fetchAll(); }, []);

    if (loading) return <div className="page-loader"><BookStackLoader /><p>Loading your dashboard...</p></div>;
    if (!profile) return <div className="page"><p style={{ padding: '2rem' }}>Profile not found. Please contact admin.</p></div>;

    const recentAtt = [...attendance].slice(0, 8);
    const presentCount = attendance.filter(a => a.status === 'Present').length;
    const totalAtt = attendance.length;
    const attPct = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 0;

    return (
        <div className="page">
            {/* Credential Modal */}
            {credModal && (
                <div className="modal-overlay" onClick={() => setCredModal(null)}>
                    <div className="modal modal-sm" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>🔑 {credModal.name}'s Credentials</h2>
                            <button className="modal-close" onClick={() => setCredModal(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <p className="cred-note">
                                Passwords are encrypted and can only be reset by an Administrator. Share the Login ID below with the student.
                            </p>
                            <div className="cred-box">
                                <div className="cred-row">
                                    <div><div className="cred-label">Login ID</div><div className="cred-value">{credModal.loginId}</div></div>
                                    <button className="btn-icon btn-edit" onClick={() => copyText(credModal.loginId, 'id')}>
                                        {copied === 'id' ? <CheckCircle size={16} color="#059669" /> : <Copy size={16} />}
                                    </button>
                                </div>
                                <div className="cred-row">
                                    <div>
                                        <div className="cred-label">Password</div>
                                        <div className="text-muted-sm">Protected (bcrypt hashed)</div>
                                    </div>
                                </div>
                            </div>
                            <div className="modal-actions" style={{ display: 'flex', gap: '.6rem' }}>
                                <button className="btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setCredModal(null)}>Done</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Profile Header */}
            <div className="std-profile-header" style={{ background: 'linear-gradient(135deg, #064e3b 0%, #065f46 100%)' }}>
                <ProfileAvatar
                    photoUrl={profile.photoUrl}
                    name={profile.name}
                    style={{ background: '#d1fae5', color: '#065f46' }}
                />
                <div className="std-profile-info">
                    <h1>{profile.name}</h1>
                    <p className="std-profile-sub">
                        <span>ID: {profile.employeeId}</span>
                        <span className="divider">|</span>
                        <span>{profile.branch?.name}</span>
                        {profile.qualification && <><span className="divider">|</span><span>{profile.qualification}</span></>}
                    </p>
                </div>
                <div className="std-profile-meta">
                    <div className="meta-item"><Mail size={14} /><span className="meta-value">{user?.loginId}</span></div>
                    {profile.phone && <div className="meta-item"><Phone size={14} /><span className="meta-value">{profile.phone}</span></div>}
                    {profile.experience && <div className="meta-item"><Award size={14} /><span className="meta-value">{profile.experience} exp</span></div>}
                </div>
            </div>

            {/* Tab Nav */}
            {noticeAlert.unreadCount > 0 && (
                <div
                    className="alert-banner notice-blink-banner"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate('/notice-board')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/notice-board'); }}
                    style={{ marginBottom: '1rem', cursor: 'pointer' }}
                >
                    <Megaphone size={20} color="#dc2626" />
                    <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="notice-blink-pill">New Notice</span>
                            <strong>
                                {noticeAlert.latestNotice?.title || `${noticeAlert.unreadCount} unread announcement(s)`}
                            </strong>
                        </div>
                        <p style={{ margin: '3px 0 0', fontSize: '.84rem' }}>
                            {noticeAlert.unreadCount > 1
                                ? `You have ${noticeAlert.unreadCount} new notices on the Notice Board.`
                                : 'A new official notice has been posted. Click to view Notice Board.'}
                        </p>
                    </div>
                    <span className="notice-banner-cta">
                        View <ArrowRight size={14} />
                    </span>
                </div>
            )}

            <div className="std-tab-nav">
                {TABS.map(t => (
                    <button key={t.id} className={`std-tab-btn ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
                        {t.label}
                    </button>
                ))}
            </div>

            {/* ═══════════ OVERVIEW TAB ═══════════ */}
            {activeTab === 'overview' && (
                <>
                    {/* Stats */}
                    <div className="std-stats-grid">
                        <div className="std-stat-card">
                            <div className="std-stat-icon" style={{ background: '#dbeafe' }}><Users size={22} color="#2563eb" /></div>
                            <div className="std-stat-body">
                                <div className="std-stat-value" style={{ color: '#1e40af' }}>{students.length}</div>
                                <div className="std-stat-label">My Students</div>
                                <div className="std-stat-sub">{profile.branch?.name?.split(' ').slice(0, 2).join(' ')}</div>
                            </div>
                        </div>
                        <div className="std-stat-card">
                            <div className="std-stat-icon" style={{ background: '#d1fae5' }}><ClipboardCheck size={22} color="#059669" /></div>
                            <div className="std-stat-body">
                                <div className="std-stat-value" style={{ color: '#059669' }}>{totalAtt}</div>
                                <div className="std-stat-label">Records Logged</div>
                                <div className="std-stat-sub">{attPct}% overall present</div>
                            </div>
                        </div>
                        <div className="std-stat-card">
                            <div className="std-stat-icon" style={{ background: '#ede9fe' }}><BookOpen size={22} color="#7c3aed" /></div>
                            <div className="std-stat-body">
                                <div className="std-stat-value" style={{ color: '#7c3aed', fontSize: '1rem' }}>
                                    {Array.isArray(profile.subjects) ? profile.subjects.length : 1}
                                </div>
                                <div className="std-stat-label">Subjects</div>
                                <div className="std-stat-sub">
                                    {Array.isArray(profile.subjects) ? profile.subjects.slice(0, 2).join(', ') : (profile.subjects || '—')}
                                </div>
                            </div>
                        </div>
                        <div className="std-stat-card">
                            <div className="std-stat-icon" style={{ background: '#fce7f3' }}><GraduationCap size={22} color="#db2777" /></div>
                            <div className="std-stat-body">
                                <div className="std-stat-value" style={{ color: '#db2777', fontSize: '1rem' }}>{profile.branch?.code || '—'}</div>
                                <div className="std-stat-label">Department</div>
                                <div className="std-stat-sub">{profile.branch?.duration || '4 Years'}</div>
                            </div>
                        </div>
                    </div>

                    {/* Create Class / Timetable Scheduled Classes CTA */}
                    <div className="create-class-cta card">
                        <div className="cta-left">
                            <div className="cta-icon"><PenLine size={28} color="#2563eb" /></div>
                            <div>
                                <div className="cta-title">Assigned Timetable Classes</div>
                                <div className="cta-sub">Open your scheduled classes from the Admin Timetable, mark student attendance, and review history</div>
                            </div>
                        </div>
                        <button className="btn-primary" onClick={() => setActiveTab('create-class')}>
                            <Calendar size={16} /> Open Today Class
                        </button>
                    </div>

                    <div className="std-two-col">
                        {/* Students List — with credentials button */}
                        <div className="card admin-table-card">
                            <div className="card-header-row">
                                <h2 className="card-title"><Users size={18} />My Students — {profile.branch?.name}</h2>
                            </div>
                            {students.length === 0 ? (
                                <div className="empty-state-sm">No students in your branch</div>
                            ) : (
                                <>
                                    <div className="table-wrapper" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                                    <table className="mini-table admin-modern-table">
                                        <thead><tr><th>Name</th><th>Roll No</th><th>Sem</th><th>Login ID</th><th>Creds</th></tr></thead>
                                        <tbody>
                                            {studentsPagination.paginatedItems.map(s => (
                                                <tr key={s._id}>
                                                    <td><div className="cell-with-avatar"><div className="avatar avatar-sm">{s.name?.charAt(0)}</div>{s.name}</div></td>
                                                    <td>{s.rollNo}</td>
                                                    <td>Sem {s.semester}</td>
                                                    <td style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>{s.userId?.loginId || s.email || '—'}</td>
                                                    <td>
                                                        <button
                                                            title="View Student Credentials"
                                                            onClick={() => openCredModal(s)}
                                                            style={{ padding: '3px 8px', borderRadius: 6, border: 'none', cursor: 'pointer', background: '#fef9c3', color: '#d97706', display: 'flex', alignItems: 'center', gap: 3, fontSize: '.72rem', fontWeight: 600 }}
                                                        >
                                                            <Key size={12} />View
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <TablePagination pagination={studentsPagination} />
                                </>
                            )}
                        </div>

                        {/* Recent Attendance Log + Subjects */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                            <div className="card">
                                <div className="card-header-row">
                                    <h2 className="card-title"><ClipboardCheck size={18} />Recent Attendance Log</h2>
                                    <span className="text-muted-sm">{totalAtt} total</span>
                                </div>
                                {recentAtt.length === 0 ? (
                                    <div className="empty-state-sm">No records yet — create a class above</div>
                                ) : (
                                    recentAtt.map((a, i) => (
                                        <div key={i} className="att-row">
                                            <div className="att-row-left">
                                                <Calendar size={13} />
                                                <span className="att-subject">{a.subject}</span>
                                                <span className="text-muted-sm">{a.student?.name || '—'}</span>
                                            </div>
                                            <span
                                                className="badge badge-sm"
                                                style={{ background: STATUS_BG[a.status], color: STATUS_COLORS[a.status] }}
                                            >{a.status}</span>
                                        </div>
                                    ))
                                )}
                            </div>

                            {Array.isArray(profile.subjects) && profile.subjects.length > 0 && (
                                <div className="card">
                                    <h2 className="card-title"><BookOpen size={18} />My Subjects</h2>
                                    <div className="subjects-grid">
                                        {profile.subjects.map((s, i) => <div key={i} className="subject-chip subject-chip-green">{s}</div>)}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}

            {/* ═══════════ CREATE CLASS TAB (TIMETABLE-DRIVEN) ═══════════ */}
            {activeTab === 'create-class' && (
                <TimetableClassManager onSubmitted={refreshAttendance} />
            )}

            {/* ═══════════ MY DETAILS TAB ═══════════ */}
            {activeTab === 'details' && (
                <div className="std-details-grid">

                    {/* 👤 Base Info */}
                    <DetailCard icon={User} title="Professional & Personal Info" color="#4f46e5">
                        <div className="detail-grid">
                            <DetailRow label="Full Name" value={profile.name} />
                            <DetailRow label="Teacher ID" value={profile.employeeId} />
                            <DetailRow label="Branch" value={profile.branch?.name} />
                            <DetailRow label="Subject" value={profile.subjects?.join(', ')} />
                            <DetailRow label="Class" value={profile.className} />
                            <DetailRow label="Gender" value={profile.gender} />
                            <DetailRow label="Date of Birth" value={profile.dob ? new Date(profile.dob).toLocaleDateString() : null} />
                            <DetailRow label="Father's Name" value={profile.fatherName} />
                            <DetailRow label="Mother's Name" value={profile.motherName} />
                            <DetailRow label="Marital Status" value={profile.maritalStatus} />
                            <DetailRow label="Contract Type" value={profile.contractType} />
                            <DetailRow label="Shift" value={profile.shift} />
                            <DetailRow label="Work Location" value={profile.workLocation} />
                            <DetailRow label="Join Date" value={profile.joiningDate ? new Date(profile.joiningDate).toLocaleDateString() : null} />
                            <DetailRow label="Phone Number" value={profile.phone} />
                            <DetailRow label="Email" value={profile.email} />
                            <DetailRow label="Experience" value={profile.experience} />
                            <DetailRow label="Qualification" value={profile.qualification} />
                            <DetailRow label="Salary" value={profile.salary != null && profile.salary !== 0 ? `₹${profile.salary}` : null} />
                        </div>
                    </DetailCard>

                    {/* ❤️ Medical Details */}
                    <DetailCard icon={Heart} title="Medical Details" color="#dc2626">
                        <div className="detail-grid">
                            <DetailRow label="Blood Group" value={profile.bloodGroup} />
                            <DetailRow label="Height" value={profile.height} />
                            <DetailRow label="Weight" value={profile.weight} />
                        </div>
                    </DetailCard>

                    {/* 🏦 Bank Details */}
                    <DetailCard icon={Landmark} title="Bank Details" color="#059669">
                        <div className="detail-grid">
                            <DetailRow label="Bank Account Number" value={profile.bankAccountNo} />
                            <DetailRow label="Bank Name" value={profile.bankName} />
                            <DetailRow label="IFSC Code" value={profile.ifscCode} />
                            <DetailRow label="National ID" value={profile.nationalId} />
                        </div>
                    </DetailCard>

                    {/* 📄 Documents */}
                    <DetailCard icon={FileText} title="Documents" color="#d97706">
                        <div className="detail-grid">
                            <DetailRow label="Document Name" value={profile.docName} />
                        </div>
                    </DetailCard>

                    {/* 🏫 Previous School Details */}
                    <DetailCard icon={School} title="Previous School" color="#7c3aed">
                        <div className="detail-grid">
                            <DetailRow label="School Name" value={profile.prevSchoolName} />
                            <DetailRow label="Address" value={profile.prevSchoolAddress} />
                        </div>
                    </DetailCard>

                    {/* 🏠 Address */}
                    <DetailCard icon={Home} title="Address" color="#0891b2">
                        <div className="detail-grid">
                            <DetailRow label="Current Address" value={profile.currentAddress} />
                            <DetailRow label="Permanent Address" value={profile.permanentAddress} />
                        </div>
                    </DetailCard>

                    {/* 💬 Teacher Details & Socials */}
                    <DetailCard icon={Briefcase} title="Teacher Details" color="#4f46e5">
                        <div className="detail-grid">
                            <DetailRow label="Teacher Details" value={profile.teacherDetails} />
                            <DetailRow label="Facebook" value={profile.facebook} />
                            <DetailRow label="LinkedIn" value={profile.linkedin} />
                            <DetailRow label="Instagram" value={profile.instagram} />
                            <DetailRow label="YouTube" value={profile.youtube} />
                        </div>
                    </DetailCard>
                </div>
            )}

            {/* ═══════════ CREDENTIALS TAB ═══════════ */}
            {activeTab === 'credentials' && (
                <CredentialsTab loginId={profile.userId?.loginId || profile.email || user?.loginId} />
            )}
        </div>
    );
}
