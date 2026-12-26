import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/useAuth';
import toast from 'react-hot-toast';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';
import {
    Plus, Search, X, Copy, CheckCircle,
    Shield, Eye, EyeOff, Key, RefreshCw, Trash2, Lock, Clock, AlertTriangle
} from 'lucide-react';

const ROLE_STYLES = {
    admin: { bg: '#ede9fe', color: '#5b21b6', label: 'Admin' },
};

const PASSWORD_STATUS_STYLES = {
    'Password Set': { bg: '#d1fae5', color: '#065f46', Icon: CheckCircle },
    'Temporary Password Active': { bg: '#fef3c7', color: '#92400e', Icon: Clock },
    'Reset Required': { bg: '#fee2e2', color: '#991b1b', Icon: AlertTriangle },
};

function getPasswordStatusLabel(u) {
    if (u.passwordStatus && PASSWORD_STATUS_STYLES[u.passwordStatus]) {
        return u.passwordStatus;
    }
    return u.mustChangePassword ? 'Temporary Password Active' : 'Password Set';
}

export default function AdminConsole() {
    const { user, updateUser } = useAuth();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    // Create Admin Modal
    const [createModal, setCreateModal] = useState(false);
    const [createForm, setCreateForm] = useState({ name: '', loginId: '', password: '' });
    const [showCreatePw, setShowCreatePw] = useState(false);
    const [saving, setSaving] = useState(false);

    // Reset Password Modal (for other accounts)
    const [resetTarget, setResetTarget] = useState(null);
    const [newPassword, setNewPassword] = useState('');
    const [showNewPw, setShowNewPw] = useState(false);

    // Change Own Password Modal (for currently logged-in Admin, direct update without old password)
    const [selfPwModal, setSelfPwModal] = useState(false);
    const [selfPwForm, setSelfPwForm] = useState({ newPassword: '', confirmPassword: '' });
    const [showSelfNew, setShowSelfNew] = useState(false);
    const [savingSelfPw, setSavingSelfPw] = useState(false);

    // One-time Temporary Password Reveal Modal (shown once after creation/reset)
    const [revealedCreds, setRevealedCreds] = useState(null);
    const [showRevealedPw, setShowRevealedPw] = useState(true);
    // Session-only in-memory passwords (never persisted; cleared on unmount or refresh)
    const [sessionPasswords, setSessionPasswords] = useState({});
    const [visibleSessionPw, setVisibleSessionPw] = useState({});
    const [deletingId, setDeletingId] = useState('');
    const [copied, setCopied] = useState('');

    const fetchUsers = async () => {
        try {
            const res = await api.get('/admins');
            setUsers((res.data?.data || []).filter((u) => u.role === 'admin'));
        } catch {
            toast.error('Failed to load admin accounts');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
        return () => {
            setSessionPasswords({});
            setVisibleSessionPw({});
            setRevealedCreds(null);
        };
    }, []);

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 2000);
    };

    const handleCreateAdmin = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const payload = {
                name: createForm.name.trim(),
                loginId: createForm.loginId.trim(),
                ...(createForm.password ? { password: createForm.password } : {}),
            };
            const res = await api.post('/admins', payload);
            const createdAdmin = res.data?.data;
            const creds = res.data?.credentials;

            toast.success('Admin account created');
            setCreateModal(false);
            setCreateForm({ name: '', loginId: '', password: '' });
            setShowCreatePw(false);
            if (creds?.password) {
                if (createdAdmin?._id) {
                    setSessionPasswords((prev) => ({ ...prev, [createdAdmin._id]: creds.password }));
                    setVisibleSessionPw((prev) => ({ ...prev, [createdAdmin._id]: false }));
                }
                setShowRevealedPw(true);
                setRevealedCreds({
                    name: createdAdmin?.name || payload.name,
                    role: 'admin',
                    title: 'Admin Account Created',
                    ...creds,
                });
            }
            fetchUsers();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create admin');
        } finally {
            setSaving(false);
        }
    };

    const handleResetPasswordSubmit = async (e, generateRandom = false) => {
        if (e) e.preventDefault();
        if (!resetTarget) return;
        if (String(resetTarget._id) === String(user?.id)) {
            toast.error('Use Change Password for your own account');
            setResetTarget(null);
            return;
        }
        setSaving(true);
        try {
            const body = generateRandom ? {} : { password: newPassword };
            const res = await api.post(`/admins/${resetTarget._id}/credentials`, body);
            const creds = res.data?.credentials;
            if (creds?.password) {
                setSessionPasswords((prev) => ({ ...prev, [resetTarget._id]: creds.password }));
                setVisibleSessionPw((prev) => ({ ...prev, [resetTarget._id]: false }));
                setShowRevealedPw(true);
                setRevealedCreds({
                    name: resetTarget.name,
                    role: resetTarget.role,
                    title: 'Temporary Password Issued',
                    ...creds,
                });
            }
            toast.success(res.data?.message || 'Temporary password generated');
            setResetTarget(null);
            setNewPassword('');
            setShowNewPw(false);
            fetchUsers();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to reset password');
        } finally {
            setSaving(false);
        }
    };

    const handleSelfPasswordSubmit = async (e) => {
        e.preventDefault();
        if (selfPwForm.newPassword !== selfPwForm.confirmPassword) {
            return toast.error('New password and confirmation do not match');
        }
        if (selfPwForm.newPassword.length < 8) {
            return toast.error('Password must be at least 8 characters');
        }
        if (!/[A-Z]/.test(selfPwForm.newPassword) || !/[a-z]/.test(selfPwForm.newPassword) || !/[0-9]/.test(selfPwForm.newPassword) || !/[^A-Za-z0-9]/.test(selfPwForm.newPassword)) {
            return toast.error('Password must include uppercase, lowercase, number, and special character');
        }
        setSavingSelfPw(true);
        try {
            const res = await api.put('/admins/me/password', {
                newPassword: selfPwForm.newPassword,
            });
            const updatedUserId = res.data?.user?.id || user?.id;
            if (updatedUserId) {
                setSessionPasswords((prev) => ({ ...prev, [updatedUserId]: selfPwForm.newPassword }));
                setVisibleSessionPw((prev) => ({ ...prev, [updatedUserId]: false }));
            }
            if (res.data?.user) {
                updateUser(res.data.user);
            }
            toast.success('Your password has been updated');
            setSelfPwModal(false);
            setSelfPwForm({ newPassword: '', confirmPassword: '' });
            setShowSelfNew(false);
            fetchUsers();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update password');
        } finally {
            setSavingSelfPw(false);
        }
    };

    const handleDeleteUser = async (target) => {
        if (String(target._id) === String(user?.id)) return;
        if (!window.confirm(`Delete ${target.role} account "${target.loginId}"? This action cannot be undone.`)) return;
        setDeletingId(target._id);
        try {
            const res = await api.delete(`/admins/${target._id}`);
            setUsers((prev) => prev.filter((item) => item._id !== target._id));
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
            <div className="page-header" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                <div>
                    <h1 className="page-title">Admin Console</h1>
                    <p className="page-subtitle">
                        Manage administrator accounts and credentials — {users.length} admin(s)
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                            setSelfPwForm({ newPassword: '', confirmPassword: '' });
                            setShowSelfNew(false);
                            setSelfPwModal(true);
                        }}
                    >
                        <Lock size={16} /> Change My Password
                    </button>
                    <button className="btn-primary" onClick={() => setCreateModal(true)}>
                        <Plus size={18} />Create Admin
                    </button>
                </div>
            </div>

            <div className="card admin-table-card">
                <div className="table-toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', alignItems: 'center' }}>
                    <div className="search-box" style={{ flex: '1 1 260px' }}>
                        <Search size={16} />
                        <input
                            placeholder="Search by admin name or email..."
                            value={search}
                            onChange={(e) => { setSearch(e.target.value); pagination.resetPage(); }}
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
                                    <th>User Name</th>
                                    <th>Email</th>
                                    <th>Role</th>
                                    <th>Status</th>
                                    <th>Password Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.length === 0 ? (
                                    <tr><td colSpan={6} className="empty-row">No admin accounts found</td></tr>
                                ) : (
                                    pagination.paginatedItems.map((u) => {
                                        const isSelf = String(u._id) === String(user?.id);
                                        const roleMeta = ROLE_STYLES.admin;
                                        const pwStatusLabel = getPasswordStatusLabel(u);
                                        const pwMeta = PASSWORD_STATUS_STYLES[pwStatusLabel] || PASSWORD_STATUS_STYLES['Password Set'];
                                        const StatusIcon = pwMeta.Icon;

                                        return (
                                            <tr key={u._id}>
                                                <td>
                                                    <div className="cell-with-avatar">
                                                        <div className="avatar">
                                                            {u.role === 'admin' ? <Shield size={14} /> : (u.name?.charAt(0) || 'U')}
                                                        </div>
                                                        <div>
                                                            <div>
                                                                {u.name}{' '}
                                                                {isSelf && (
                                                                    <span className="badge badge-sm" style={{ background: '#dbeafe', color: '#1e40af', marginLeft: 4 }}>
                                                                        You
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {u.branch?.name && (
                                                                <div className="text-muted-sm">{u.branch.name}</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                        <span>{u.loginId}</span>
                                                        <button
                                                            type="button"
                                                            className="btn-icon btn-edit"
                                                            title="Copy Email"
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
                                                            color: u.isActive ? '#065f46' : '#991b1b',
                                                        }}
                                                    >
                                                        {u.isActive ? 'Active' : 'Disabled'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span
                                                        className="badge badge-sm"
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: 4,
                                                            background: pwMeta.bg,
                                                            color: pwMeta.color,
                                                        }}
                                                    >
                                                        <StatusIcon size={11} />
                                                        {pwStatusLabel}
                                                    </span>
                                                    {sessionPasswords[u._id] && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                                            <span style={{ fontFamily: 'monospace', fontSize: '.82rem', fontWeight: 700, color: '#1e293b' }}>
                                                                {visibleSessionPw[u._id] ? sessionPasswords[u._id] : '••••••••••••'}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                className="btn-icon btn-edit"
                                                                title={visibleSessionPw[u._id] ? 'Hide Password' : 'Show Password'}
                                                                onClick={() => setVisibleSessionPw((prev) => ({ ...prev, [u._id]: !prev[u._id] }))}
                                                            >
                                                                {visibleSessionPw[u._id] ? <EyeOff size={13} /> : <Eye size={13} />}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn-icon btn-edit"
                                                                title="Copy Password"
                                                                onClick={() => copyText(sessionPasswords[u._id], `spw-${u._id}`)}
                                                            >
                                                                {copied === `spw-${u._id}` ? <CheckCircle size={13} color="#059669" /> : <Copy size={13} />}
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                                <td>
                                                    <div className="action-btns">
                                                        {isSelf ? (
                                                            <button
                                                                type="button"
                                                                className="btn-secondary btn-xs"
                                                                title="Update your own password directly without logging out"
                                                                onClick={() => {
                                                                    setSelfPwForm({ newPassword: '', confirmPassword: '' });
                                                                    setShowSelfNew(false);
                                                                    setSelfPwModal(true);
                                                                }}
                                                            >
                                                                <Lock size={13} /> Change Password
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="btn-secondary btn-xs"
                                                                title="Reset password with a one-time temporary password"
                                                                onClick={() => {
                                                                    setResetTarget(u);
                                                                    setNewPassword('');
                                                                    setShowNewPw(false);
                                                                }}
                                                            >
                                                                <Key size={13} /> Reset Password
                                                            </button>
                                                        )}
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
                                <label>Temporary Password (Optional)</label>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type={showCreatePw ? 'text' : 'password'}
                                        placeholder="Leave blank to auto-generate"
                                        value={createForm.password}
                                        onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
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
                                <small className="text-muted-sm">Share the generated password securely with the new administrator.</small>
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

            {/* Reset Password Modal (for another user) */}
            {resetTarget && (
                <div className="modal-overlay" onClick={() => setResetTarget(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Reset User Password</h2>
                            <button className="modal-close" onClick={() => setResetTarget(null)}><X size={20} /></button>
                        </div>
                        <form onSubmit={(e) => handleResetPasswordSubmit(e, false)} className="modal-form">
                            <p className="cred-note">
                                Confirm password reset for <strong>{resetTarget.name}</strong> ({resetTarget.loginId} · {resetTarget.role}).
                                That user&apos;s existing sessions will be revoked while your Admin session stays active.
                            </p>
                            <div className="form-group">
                                <label>Temporary Password</label>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type={showNewPw ? 'text' : 'password'}
                                        placeholder="Enter temporary strong password"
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
                                <small className="text-muted-sm">Min 8 chars, uppercase, lowercase, number, and symbol — or click Generate Password below.</small>
                            </div>
                            <div className="modal-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={saving}
                                    onClick={() => handleResetPasswordSubmit(null, true)}
                                >
                                    <RefreshCw size={14} /> {saving ? 'Generating...' : 'Generate Password'}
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

            {/* Change My Password Modal (self, direct update) */}
            {selfPwModal && (
                <div className="modal-overlay" onClick={() => !savingSelfPw && setSelfPwModal(false)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Change My Password</h2>
                            <button className="modal-close" onClick={() => !savingSelfPw && setSelfPwModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSelfPasswordSubmit} className="modal-form">
                            <div className="form-group">
                                <label>New Strong Password *</label>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type={showSelfNew ? 'text' : 'password'}
                                        placeholder="Min 8 chars, upper, lower, number, symbol"
                                        value={selfPwForm.newPassword}
                                        onChange={(e) => setSelfPwForm({ ...selfPwForm, newPassword: e.target.value })}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="btn-icon btn-edit"
                                        onClick={() => setShowSelfNew((v) => !v)}
                                    >
                                        {showSelfNew ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Confirm New Password *</label>
                                <input
                                    type={showSelfNew ? 'text' : 'password'}
                                    placeholder="Re-enter new password"
                                    value={selfPwForm.confirmPassword}
                                    onChange={(e) => setSelfPwForm({ ...selfPwForm, confirmPassword: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" disabled={savingSelfPw} onClick={() => setSelfPwModal(false)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={savingSelfPw}>
                                    {savingSelfPw ? 'Updating...' : 'Update Password'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* One-Time Temporary Password Reveal Modal */}
            {revealedCreds && (
                <div className="modal-overlay" onClick={() => setRevealedCreds(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{revealedCreds.title || 'Temporary Password Issued'}</h2>
                            <button className="modal-close" onClick={() => setRevealedCreds(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <p className="cred-note">
                                This password is shown <strong>only once</strong> for <strong>{revealedCreds.name}</strong> and is never stored in recoverable form. Keep a copy before closing or refreshing.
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
                                        <div className="cred-label">Temporary Password (Shown Once)</div>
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
                                            title="Copy Temporary Password"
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
