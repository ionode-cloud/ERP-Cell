import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/useAuth';
import toast from 'react-hot-toast';
import { Lock, Eye, EyeOff, Copy, CheckCircle, KeyRound } from 'lucide-react';

/**
 * Shared Credentials tab for Student and Teacher dashboards.
 */
export default function CredentialsTab({ loginId }) {
    const { updateUser } = useAuth();
    const [oldPassword, setOldPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [showOldPw, setShowOldPw] = useState(false);
    const [showNewPw, setShowNewPw] = useState(false);
    const [showSavedPw, setShowSavedPw] = useState(false);
    const [sessionPassword, setSessionPassword] = useState('');
    const [copied, setCopied] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        return () => {
            setSessionPassword('');
            setShowSavedPw(false);
        };
    }, []);

    const copyText = (text, key) => {
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 2000);
    };

    const handleUpdatePassword = async (e) => {
        e.preventDefault();
        if (!oldPassword || !newPassword) {
            return toast.error('Please enter both old and new passwords');
        }
        if (newPassword.length < 8) {
            return toast.error('New password must be at least 8 characters');
        }
        if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
            return toast.error('New password must include uppercase, lowercase, number, and symbol');
        }

        setSaving(true);
        try {
            const res = await api.put('/auth/change-password', { oldPassword, newPassword });
            if (res.data?.user) {
                updateUser(res.data.user);
            }
            setSessionPassword(newPassword);
            setOldPassword('');
            setNewPassword('');
            setShowOldPw(false);
            setShowNewPw(false);
            toast.success('Password updated successfully');
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to update password');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="std-two-col">
            {/* Current Login Credentials */}
            <div className="card" style={{ marginBottom: 0 }}>
                <div className="card-header-row" style={{ marginBottom: '1rem' }}>
                    <h2 className="card-title"><Lock size={18} /> Login Credentials</h2>
                </div>
                <div className="login-detail-box">
                    <div className="login-detail-row">
                        <div className="login-detail-label">Login ID (Email)</div>
                        <div className="login-detail-value-row">
                            <span className="login-detail-value">{loginId || '—'}</span>
                            {loginId && (
                                <button type="button" className="btn-icon btn-edit" title="Copy Login ID" onClick={() => copyText(loginId, 'lid')}>
                                    {copied === 'lid' ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="login-detail-row">
                        <div className="login-detail-label">Current Password</div>
                        <div className="login-detail-value-row">
                            <span className="login-detail-value login-pw">
                                {showSavedPw
                                    ? (sessionPassword || 'Protected (bcrypt hashed)')
                                    : '••••••••••••'}
                            </span>
                            <button
                                type="button"
                                className="btn-icon btn-edit"
                                title={showSavedPw ? 'Hide' : 'Show'}
                                onClick={() => setShowSavedPw(v => !v)}
                            >
                                {showSavedPw ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                            {showSavedPw && sessionPassword && (
                                <button
                                    type="button"
                                    className="btn-icon btn-edit"
                                    title="Copy Password"
                                    onClick={() => copyText(sessionPassword, 'pw')}
                                >
                                    {copied === 'pw' ? <CheckCircle size={14} color="#059669" /> : <Copy size={14} />}
                                </button>
                            )}
                        </div>
                    </div>
                    <p className="login-detail-hint">
                        Passwords are encrypted using one-way bcrypt hashing. Use the form beside to change your password anytime.
                    </p>
                </div>
            </div>

            {/* Update Password Form */}
            <div className="card" style={{ marginBottom: 0 }}>
                <div className="card-header-row" style={{ marginBottom: '1rem' }}>
                    <h2 className="card-title"><KeyRound size={18} /> Update Password</h2>
                </div>
                <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div className="form-group">
                        <label>Old Password *</label>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                                type={showOldPw ? 'text' : 'password'}
                                placeholder="Enter current password"
                                value={oldPassword}
                                onChange={e => setOldPassword(e.target.value)}
                                autoComplete="current-password"
                                required
                            />
                            <button
                                type="button"
                                className="btn-icon btn-edit"
                                title={showOldPw ? 'Hide old password' : 'Show old password'}
                                onClick={() => setShowOldPw(v => !v)}
                            >
                                {showOldPw ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                    </div>

                    <div className="form-group">
                        <label>New Password *</label>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                                type={showNewPw ? 'text' : 'password'}
                                placeholder="Enter new password"
                                value={newPassword}
                                onChange={e => setNewPassword(e.target.value)}
                                autoComplete="new-password"
                                required
                            />
                            <button
                                type="button"
                                className="btn-icon btn-edit"
                                title={showNewPw ? 'Hide new password' : 'Show new password'}
                                onClick={() => setShowNewPw(v => !v)}
                            >
                                {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                        <small className="text-muted-sm">Min 8 chars, uppercase, lowercase, number, and symbol</small>
                    </div>

                    <button type="submit" className="btn-primary" disabled={saving} style={{ justifyContent: 'center' }}>
                        {saving ? 'Updating...' : 'Update Password'}
                    </button>
                </form>
            </div>
        </div>
    );
}
