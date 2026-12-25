import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/useAuth';
import toast from 'react-hot-toast';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';
import {
    Plus, Search, X, Copy, CheckCircle,
    Shield, Eye, EyeOff, Key, RefreshCw, Trash2
} from 'lucide-react';

const ROLE_STYLES = {
    admin: { bg: '#ede9fe', color: '#5b21b6', label: 'Admin' },
    teacher: { bg: '#dbeafe', color: '#1e40af', label: 'Teacher' },
    student: { bg: '#d1fae5', color: '#065f46', label: 'Student' }
};

export default function AdminConsole() {
    const { user } = useAuth();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    // In-memory only map of passwords entered/generated during this session (never persisted or stored in DB)
    const [sessionPasswords, setSessionPasswords] = useState({});
    const [visiblePwIds, setVisiblePwIds] = useState({});

    // Create Admin Modal (manual password entry)
    const [createModal, setCreateModal] = useState(false);
    const [createForm, setCreateForm] = useState({ name: '', loginId: '', password: '' });
    const [showCreatePw, setShowCreatePw] = useState(false);
    const [saving, setSaving] = useState(false);

    // Custom Reset Password Modal
    const [resetTarget, setResetTarget] = useState(null);
    const [newPassword, setNewPassword] = useState('');
    const [showNewPw, setShowNewPw] = useState(false);

    // Immediate Reveal Modal after Generate / Reset
    const [revealedCreds, setRevealedCreds] = useState(null);
    const [showRevealedPw, setShowRevealedPw] = useState(true);
    const [generatingId, setGeneratingId] = useState('');
    const [deletingId, setDeletingId] = useState('');

    const [copied, setCopied] = useState('');

    const fetchUsers = async () => {
        try {
            const res = await api.get('/admins');
            setUsers((res.data.data || []).filter((u) => u.role === 'admin'));
        } catch {
            toast.error('Failed to load admin accounts');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchUsers(); }, []);

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 2000);
    };

    const toggleRowPassword = (userId) => {
        setVisiblePwIds((prev) => ({ ...prev, [userId]: !prev[userId] }));
    };

    const handleCreateAdmin = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const payload = {
                name: createForm.name.trim(),
                loginId: createForm.loginId.trim(),
                password: createForm.password
            };
            const res = await api.post('/admins', payload);
            const createdAdmin = res.data?.data;

            if (createdAdmin?._id) {
                setSessionPasswords((prev) => ({ ...prev, [createdAdmin._id]: createForm.password }));
            }

            toast.success('Admin account created');
            setCreateModal(false);
            setCreateForm({ name: '', loginId: '', password: '' });
            setShowCreatePw(false);
            fetchUsers();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create admin');
        } finally {
            setSaving(false);
        }
    };

    const handleGeneratePassword = async (target) => {
        setGeneratingId(target._id);
        try {
            const res = await api.post(`/admins/${target._id}/credentials`, {});
            const creds = res.data?.credentials;
            if (creds?.password) {
                setSessionPasswords((prev) => ({ ...prev, [target._id]: creds.password }));
                setVisiblePwIds((prev) => ({ ...prev, [target._id]: true }));
                setShowRevealedPw(true);
                setRevealedCreds({ name: target.name, role: 'admin', ...creds });
            }
            toast.success(res.data?.message || `New strong password generated for ${target.loginId}`);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to generate password');
        } finally {
            setGeneratingId('');
        }
    };

    const handleResetPasswordSubmit = async (e, generateRandom = false) => {
        if (e) e.preventDefault();
        if (!resetTarget) return;
        setSaving(true);
        try {
            const body = generateRandom ? {} : { password: newPassword };
            const res = await api.post(`/admins/${resetTarget._id}/credentials`, body);
            const creds = res.data?.credentials;
            if (creds?.password) {
                setSessionPasswords((prev) => ({ ...prev, [resetTarget._id]: creds.password }));
                setVisiblePwIds((prev) => ({ ...prev, [resetTarget._id]: true }));
                setShowRevealedPw(true);
                setRevealedCreds({ name: resetTarget.name, role: 'admin', ...creds });
            }
            toast.success(res.data?.message || 'Password reset successfully');
            setResetTarget(null);
            setNewPassword('');
            setShowNewPw(false);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to reset password');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteUser = async (target) => {
        if (String(target._id) === String(user?.id)) return;
        if (!window.confirm(`Delete admin account "${target.loginId}"? This action cannot be undone.`)) return;
        setDeletingId(target._id);
        try {
            const res = await api.delete(`/admins/${target._id}`);
            setUsers((prev) => prev.filter((item) => item._id !== target._id));
            setSessionPasswords((prev) => {
                const next = { ...prev };
                delete next[target._id];
                return next;
            });
            setVisiblePwIds((prev) => {
                const next = { ...prev };
                delete next[target._id];
                return next;
            });
            toast.success(res.data?.message || 'Admin account deleted successfully');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to delete admin account');
        } finally {
            setDeletingId('');
        }
    };

    const filtered = users.filter((u) => {
        const q = search.trim().toLowerCase();
        return !q ||
            u.name?.toLowerCase().includes(q) ||
            u.loginId?.toLowerCase().includes(q);
    });
    const pagination = usePagination(filtered, 10);

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Admin Console</h1>
                    <p className="page-subtitle">
                        Manage administrator accounts and credentials — {users.length} admin(s)
                    </p>
                </div>
                <button className="btn-primary" onClick={() => setCreateModal(true)}>
                    <Plus size={18} />Create Admin
                </button>
            </div>

            <div className="card admin-table-card">
                <div className="table-toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', alignItems: 'center' }}>
                    <div className="search-box" style={{ flex: '1 1 260px' }}>
                        <Search size={16} />
                        <input
                            placeholder="Search by admin name or login ID..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                </div>

                {loading ? (
                    <div className="table-loading"><BookStackLoader /></div>
                ) : (
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Username</th>
                                    <th>Login ID</th>
                                    <th>Role</th>
                                    <th>Status</th>
                                    <th>Password</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.length === 0 ? (
                                    <tr><td colSpan={6} className="empty-row">No admin accounts found</td></tr>
                                ) : (
                                    pagination.paginatedItems.map((u) => {
                                        const isSelf = String(u._id) === String(user?.id);
                                        const isVisible = Boolean(visiblePwIds[u._id]);
                                        const sessionPw = sessionPasswords[u._id];
                                        const roleMeta = ROLE_STYLES.admin;

                                        return (
                                            <tr key={u._id}>
                                                <td>
                                                    <div className="cell-with-avatar">
                                                        <div className="avatar"><Shield size={14} /></div>
                                                        <span>
                                                            {u.name}{' '}
                                                            {isSelf && (
                                                                <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af', marginLeft: 4 }}>
                                                                    You
                                                                </span>
                                                            )}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                        <span>{u.loginId}</span>
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-edit"
                                                            title="Copy Login ID"
                                                            onClick={() => copyText(u.loginId, `id-${u._id}`)}
                                                        >
                                                            {copied === `id-${u._id}` ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                                        </button>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span
                                                        className="badge badge-sm"
                                                        style={{ background: roleMeta.bg, color: roleMeta.color }}
                                                    >
                                                        {roleMeta.label}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span
                                                        className="badge badge-sm"
                                                        style={{
                                                            background: u.isActive ? '#d1fae5' : '#fee2e2',
                                                            color: u.isActive ? '#065f46' : '#991b1b'
                                                        }}
                                                    >
                                                        {u.isActive ? 'Active' : 'Disabled'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                        <span className={isVisible && sessionPw ? 'cred-password' : 'text-muted-sm'}>
                                                            {isVisible
                                                                ? (sessionPw || 'Hashed (not recoverable)')
                                                                : '••••••••••••'}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-edit"
                                                            title={isVisible ? 'Hide password' : 'Show password'}
                                                            onClick={() => toggleRowPassword(u._id)}
                                                        >
                                                            {isVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                                                        </button>
                                                        {sessionPw && (
                                                            <button
                                                                type="button"
                                                                className="btn-icon btn-edit"
                                                                title="Copy Password"
                                                                onClick={() => copyText(sessionPw, `pw-${u._id}`)}
                                                            >
                                                                {copied === `pw-${u._id}` ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div className="action-btns">
                                                        <button
                                                            type="button"
                                                            className="btn-secondary btn-xs"
                                                            title="Generate strong random password"
                                                            disabled={generatingId === u._id}
                                                            onClick={() => handleGeneratePassword(u)}
                                                        >
                                                            <RefreshCw size={13} />
                                                            {generatingId === u._id ? 'Generating...' : 'Generate'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-secondary btn-xs"
                                                            title="Set or reset password"
                                                            onClick={() => {
                                                                setResetTarget(u);
                                                                setNewPassword('');
                                                                setShowNewPw(false);
                                                            }}
                                                        >
                                                            <Key size={13} /> Reset
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-delete"
                                                            title={isSelf ? 'Cannot delete your own account' : 'Delete account'}
                                                            disabled={isSelf || deletingId === u._id}
                                                            onClick={() => handleDeleteUser(u)}
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && <TablePagination pagination={pagination} />}
            </div>

            {/* Create Admin Modal */}
            {createModal && (
                <div className="modal-overlay" onClick={() => setCreateModal(false)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Create Admin Account</h2>
                            <button className="modal-close" onClick={() => setCreateModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleCreateAdmin} className="modal-form">
                            <div className="form-group">
                                <label>Admin Name *</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Registrar Admin"
                                    value={createForm.name}
                                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label>Admin Login ID / Email *</label>
                                <input
                                    type="email"
                                    placeholder="e.g. admin2@college.edu"
                                    value={createForm.loginId}
                                    onChange={(e) => setCreateForm({ ...createForm, loginId: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label>Password *</label>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type={showCreatePw ? 'text' : 'password'}
                                        placeholder="Enter strong password"
                                        value={createForm.password}
                                        onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="btn-icon btn-edit"
                                        title={showCreatePw ? 'Hide password' : 'Show password'}
                                        onClick={() => setShowCreatePw(!showCreatePw)}
                                    >
                                        {showCreatePw ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                                <small className="text-muted-sm">Min 8 chars, uppercase, lowercase, number, and symbol</small>
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Creating...' : 'Create Admin'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Reset Password Modal */}
            {resetTarget && (
                <div className="modal-overlay" onClick={() => setResetTarget(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Reset User Password</h2>
                            <button className="modal-close" onClick={() => setResetTarget(null)}><X size={20} /></button>
                        </div>
                        <form onSubmit={(e) => handleResetPasswordSubmit(e, false)} className="modal-form">
                            <p className="cred-note">
                                Reset password for <strong>{resetTarget.name}</strong> ({resetTarget.loginId} · {resetTarget.role}).
                                All active sessions will be revoked immediately.
                            </p>
                            <div className="form-group">
                                <label>New Password *</label>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type={showNewPw ? 'text' : 'password'}
                                        placeholder="Enter strong password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="btn-icon btn-edit"
                                        title={showNewPw ? 'Hide password' : 'Show password'}
                                        onClick={() => setShowNewPw(!showNewPw)}
                                    >
                                        {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                                <small className="text-muted-sm">Min 8 chars, uppercase, lowercase, number, and symbol</small>
                            </div>
                            <div className="modal-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={saving}
                                    onClick={() => handleResetPasswordSubmit(null, true)}
                                >
                                    <RefreshCw size={14} /> Auto-Generate
                                </button>
                                <button type="button" className="btn-secondary" onClick={() => setResetTarget(null)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Resetting...' : 'Reset Password'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Newly Generated / Reset Password Reveal Modal */}
            {revealedCreds && (
                <div className="modal-overlay" onClick={() => setRevealedCreds(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Password Reset Complete</h2>
                            <button className="modal-close" onClick={() => setRevealedCreds(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <p className="cred-note">
                                Copy and share this password with <strong>{revealedCreds.name}</strong>.
                                All previous sessions were revoked; the user must log in again with this password.
                            </p>
                            <div className="cred-box">
                                <div className="cred-row">
                                    <div>
                                        <div className="cred-label">Login ID ({revealedCreds.role})</div>
                                        <div className="cred-value">{revealedCreds.loginId}</div>
                                    </div>
                                    <button
                                        type="button"
                                        className="btn-icon btn-edit"
                                        title="Copy Login ID"
                                        onClick={() => copyText(revealedCreds.loginId, 'rev-id')}
                                    >
                                        {copied === 'rev-id' ? <CheckCircle size={16} color="#059669" /> : <Copy size={16} />}
                                    </button>
                                </div>
                                <div className="cred-row">
                                    <div>
                                        <div className="cred-label">New Password</div>
                                        <div className="cred-value cred-password">
                                            {showRevealedPw ? revealedCreds.password : '••••••••••••'}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                            type="button"
                                            className="btn-icon btn-edit"
                                            title={showRevealedPw ? 'Hide Password' : 'Show Password'}
                                            onClick={() => setShowRevealedPw(!showRevealedPw)}
                                        >
                                            {showRevealedPw ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-icon btn-edit"
                                            title="Copy Password"
                                            onClick={() => copyText(revealedCreds.password, 'rev-pw')}
                                        >
                                            {copied === 'rev-pw' ? <CheckCircle size={16} color="#059669" /> : <Copy size={16} />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="btn-primary"
                                    style={{ width: '100%', justifyContent: 'center' }}
                                    onClick={() => setRevealedCreds(null)}
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
