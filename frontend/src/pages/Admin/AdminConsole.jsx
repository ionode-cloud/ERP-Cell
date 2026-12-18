import { PacmanLoader } from 'react-spinners';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import { useAuth } from '../../context/useAuth';
import toast from 'react-hot-toast';
import {
    Plus, Search, X, Copy, CheckCircle,
    Shield, Eye, EyeOff
} from 'lucide-react';

export default function AdminConsole() {
    const { user } = useAuth();
    const [admins, setAdmins] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    // In-memory only map of passwords entered/updated during this session (never persisted or stored in DB)
    const [sessionPasswords, setSessionPasswords] = useState({});
    const [visiblePwIds, setVisiblePwIds] = useState({});

    // Create Admin Modal (manual password entry, no auto-generate)
    const [createModal, setCreateModal] = useState(false);
    const [createForm, setCreateForm] = useState({ name: '', loginId: '', password: '' });
    const [showCreatePw, setShowCreatePw] = useState(false);
    const [saving, setSaving] = useState(false);

    // Set Password Modal for pre-existing bcrypt-hashed admins
    const [setPwTarget, setSetPwTarget] = useState(null);
    const [newPassword, setNewPassword] = useState('');
    const [showNewPw, setShowNewPw] = useState(false);

    const [copied, setCopied] = useState('');

    const fetchAdmins = async () => {
        try {
            const res = await api.get('/admins');
            setAdmins(res.data.data || []);
        } catch {
            toast.error('Failed to load admin accounts');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchAdmins(); }, []);

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 2000);
    };

    const toggleRowPassword = (adminId) => {
        setVisiblePwIds((prev) => ({ ...prev, [adminId]: !prev[adminId] }));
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
            fetchAdmins();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create admin');
        } finally {
            setSaving(false);
        }
    };

    const handleSetPassword = async (e) => {
        e.preventDefault();
        if (!setPwTarget) return;
        setSaving(true);
        try {
            await api.post(`/admins/${setPwTarget._id}/credentials`, { password: newPassword });
            setSessionPasswords((prev) => ({ ...prev, [setPwTarget._id]: newPassword }));
            setVisiblePwIds((prev) => ({ ...prev, [setPwTarget._id]: true }));
            toast.success('Admin password updated');
            setSetPwTarget(null);
            setNewPassword('');
            setShowNewPw(false);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update password');
        } finally {
            setSaving(false);
        }
    };

    const filtered = admins.filter((a) =>
        a.name?.toLowerCase().includes(search.toLowerCase()) ||
        a.loginId?.toLowerCase().includes(search.toLowerCase())
    );

    const activeCount = admins.filter((a) => a.isActive).length;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Admin Console</h1>
                    <p className="page-subtitle">
                        {admins.length} total admin account(s) ({activeCount} active) — create and view multiple administrator accounts
                    </p>
                </div>
                <button className="btn-primary" onClick={() => setCreateModal(true)}>
                    <Plus size={18} />Create Admin
                </button>
            </div>

            <div className="card">
                <div className="table-toolbar">
                    <div className="search-box">
                        <Search size={16} />
                        <input
                            placeholder="Search by admin name or login ID..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                </div>

                {loading ? (
                    <div className="table-loading"><PacmanLoader color="#3ecec9" /></div>
                ) : (
                    <div className="table-wrapper">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Admin</th>
                                    <th>Login ID</th>
                                    <th>Password</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.length === 0 ? (
                                    <tr><td colSpan={5} className="empty-row">No admin accounts found</td></tr>
                                ) : (
                                    filtered.map((a) => {
                                        const isSelf = String(a._id) === String(user?.id);
                                        const isVisible = Boolean(visiblePwIds[a._id]);
                                        const sessionPw = sessionPasswords[a._id];

                                        return (
                                            <tr key={a._id}>
                                                <td>
                                                    <div className="cell-with-avatar">
                                                        <div className="avatar"><Shield size={14} /></div>
                                                        <span>
                                                            {a.name}{' '}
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
                                                        <span>{a.loginId}</span>
                                                        <button
                                                            className="btn-icon btn-edit"
                                                            title="Copy Login ID"
                                                            onClick={() => copyText(a.loginId, `id-${a._id}`)}
                                                        >
                                                            {copied === `id-${a._id}` ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                                        </button>
                                                    </div>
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
                                                            onClick={() => toggleRowPassword(a._id)}
                                                        >
                                                            {isVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                                                        </button>
                                                        {isVisible && sessionPw && (
                                                            <button
                                                                type="button"
                                                                className="btn-icon btn-edit"
                                                                title="Copy Password"
                                                                onClick={() => copyText(sessionPw, `pw-${a._id}`)}
                                                            >
                                                                {copied === `pw-${a._id}` ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                                            </button>
                                                        )}
                                                        {isVisible && !sessionPw && (
                                                            <button
                                                                type="button"
                                                                className="btn-secondary btn-sm"
                                                                onClick={() => {
                                                                    setSetPwTarget(a);
                                                                    setNewPassword('');
                                                                    setShowNewPw(false);
                                                                }}
                                                            >
                                                                Set Password
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span
                                                        className="badge badge-sm"
                                                        style={{
                                                            background: a.isActive ? '#d1fae5' : '#fee2e2',
                                                            color: a.isActive ? '#065f46' : '#991b1b'
                                                        }}
                                                    >
                                                        {a.isActive ? 'Active' : 'Disabled'}
                                                    </span>
                                                </td>
                                                <td className="text-muted-sm">
                                                    {a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—'}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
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

            {/* Set Password Modal for existing bcrypt-hashed accounts */}
            {setPwTarget && (
                <div className="modal-overlay" onClick={() => setSetPwTarget(null)}>
                    <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Set Password</h2>
                            <button className="modal-close" onClick={() => setSetPwTarget(null)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSetPassword} className="modal-form">
                            <p className="cred-note">
                                Set a new password for <strong>{setPwTarget.loginId}</strong>. Existing passwords cannot be recovered from bcrypt hashes.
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
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setSetPwTarget(null)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : 'Save Password'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
