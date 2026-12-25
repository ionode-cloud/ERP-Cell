import BookStackLoader from '../components/BookStackLoader';
import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/useAuth';
import FileDropZone from '../components/FileDropZone';
import TablePagination from '../components/TablePagination';
import { usePagination } from '../hooks/usePagination';
import toast from 'react-hot-toast';
import {
    Megaphone, Plus, Edit2, Trash2, Eye, X, Pin, Search,
    Calendar, Users, Paperclip, Download
} from 'lucide-react';

const CATEGORIES = ['Announcement', 'Academic', 'Exam', 'Event', 'Holiday', 'Urgent', 'Other'];
const AUDIENCES = ['All', 'Students', 'Teachers'];

const CATEGORY_STYLES = {
    Announcement: { bg: '#dbeafe', color: '#1d4ed8' },
    Academic: { bg: '#ede9fe', color: '#6d28d9' },
    Exam: { bg: '#fef3c7', color: '#b45309' },
    Event: { bg: '#d1fae5', color: '#047857' },
    Holiday: { bg: '#e0f2fe', color: '#0369a1' },
    Urgent: { bg: '#fee2e2', color: '#b91c1c' },
    Other: { bg: '#f1f5f9', color: '#475569' }
};

const emptyForm = {
    title: '',
    content: '',
    category: 'Announcement',
    targetAudience: 'All',
    branch: '',
    isPinned: false,
    expiresAt: '',
    attachmentUrl: ''
};

export default function NoticeBoard() {
    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';

    const [notices, setNotices] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [filterCategory, setFilterCategory] = useState('');
    const [filterAudience, setFilterAudience] = useState('');
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [viewNotice, setViewNotice] = useState(null);

    const fetchNotices = useCallback(async () => {
        try {
            const requests = [api.get('/notices')];
            if (isAdmin) requests.push(api.get('/branches'));
            const [nRes, bRes] = await Promise.all(requests);
            const items = nRes.data?.data || [];
            setNotices(items);
            if (bRes) setBranches(bRes.data?.data || []);

            if (!isAdmin && (nRes.data?.unreadCount || 0) > 0) {
                api.post('/notices/mark-read')
                    .then(() => {
                        window.dispatchEvent(new CustomEvent('notices-updated', { detail: { unreadCount: 0 } }));
                    })
                    .catch(() => {});
            }
        } catch {
            toast.error('Failed to load notice board');
        } finally {
            setLoading(false);
        }
    }, [isAdmin]);

    useEffect(() => {
        fetchNotices();
    }, [fetchNotices]);

    const openCreateModal = () => {
        setEditingId(null);
        setForm(emptyForm);
        setModalOpen(true);
    };

    const openEditModal = (notice) => {
        setEditingId(notice._id);
        setForm({
            title: notice.title || '',
            content: notice.content || '',
            category: notice.category || 'Announcement',
            targetAudience: notice.targetAudience || 'All',
            branch: notice.branch?._id || notice.branch || '',
            isPinned: Boolean(notice.isPinned),
            expiresAt: notice.expiresAt ? new Date(notice.expiresAt).toISOString().slice(0, 10) : '',
            attachmentUrl: notice.attachmentUrl || ''
        });
        setModalOpen(true);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!form.title.trim() || !form.content.trim()) {
            return toast.error('Title and notice message are required');
        }
        setSaving(true);
        try {
            const payload = {
                title: form.title.trim(),
                content: form.content.trim(),
                category: form.category,
                targetAudience: form.targetAudience,
                branch: form.branch || null,
                isPinned: Boolean(form.isPinned),
                expiresAt: form.expiresAt || null,
                attachmentUrl: form.attachmentUrl || ''
            };

            if (editingId) {
                await api.put(`/notices/${editingId}`, payload);
                toast.success('Notice updated');
            } else {
                await api.post('/notices', payload);
                toast.success('Notice published');
            }
            setModalOpen(false);
            setEditingId(null);
            setForm(emptyForm);
            fetchNotices();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save notice');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this notice?')) return;
        try {
            await api.delete(`/notices/${id}`);
            toast.success('Notice deleted');
            if (viewNotice?._id === id) setViewNotice(null);
            fetchNotices();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to delete notice');
        }
    };

    const handleDownloadAttachment = async (notice) => {
        if (!notice?.attachmentUrl) return;
        try {
            const requestPath = notice.attachmentUrl.replace(/^\/api/, '');
            const res = await api.get(requestPath, { responseType: 'blob' });
            const blobUrl = URL.createObjectURL(res.data);
            const contentType = res.headers['content-type'] || '';
            const ext = contentType.includes('pdf') ? '.pdf' : contentType.includes('png') ? '.png' : contentType.includes('webp') ? '.webp' : '.jpg';
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = `${(notice.title || 'notice').replace(/[^a-z0-9_-]/gi, '_').slice(0, 40)}${ext}`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
        } catch {
            toast.error('Unable to download attachment');
        }
    };

    const filtered = notices.filter((n) => {
        if (filterCategory && n.category !== filterCategory) return false;
        if (isAdmin && filterAudience && n.targetAudience !== filterAudience) return false;
        if (search.trim()) {
            const q = search.trim().toLowerCase();
            return (
                (n.title || '').toLowerCase().includes(q) ||
                (n.content || '').toLowerCase().includes(q) ||
                (n.category || '').toLowerCase().includes(q)
            );
        }
        return true;
    });

    const pagination = usePagination(filtered, 10);

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Notice Board</h1>
                    <p className="page-subtitle">
                        {isAdmin
                            ? 'Publish, modify, and manage all campus announcements and notices'
                            : 'Official campus announcements, exam notices, and updates'}
                    </p>
                </div>
                {isAdmin && (
                    <button className="btn-primary" onClick={openCreateModal}>
                        <Plus size={18} /> Publish Notice
                    </button>
                )}
            </div>

            <div className="card admin-table-card">
                <div className="table-toolbar" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                    <div className="search-box">
                        <Search size={16} />
                        <input
                            placeholder="Search notices by title or keyword..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                    <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                        <select
                            className="filter-select"
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                        >
                            <option value="">All Categories</option>
                            {CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                        {isAdmin && (
                            <select
                                className="filter-select"
                                value={filterAudience}
                                onChange={(e) => setFilterAudience(e.target.value)}
                            >
                                <option value="">All Audiences</option>
                                {AUDIENCES.map((aud) => (
                                    <option key={aud} value={aud}>{aud}</option>
                                ))}
                            </select>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="table-loading"><BookStackLoader /></div>
                ) : isAdmin ? (
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Title</th>
                                    <th>Category</th>
                                    <th>Audience &amp; Branch</th>
                                    <th>Posted Date</th>
                                    <th>Expires</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.length === 0 ? (
                                    <tr><td colSpan={6} className="empty-row">No notices published yet</td></tr>
                                ) : (
                                    pagination.paginatedItems.map((n) => {
                                        const catStyle = CATEGORY_STYLES[n.category] || CATEGORY_STYLES.Other;
                                        return (
                                            <tr key={n._id}>
                                                <td>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                                                        {n.isPinned && <Pin size={14} color="#dc2626" title="Pinned notice" />}
                                                        <span>{n.title}</span>
                                                        {n.attachmentUrl && <Paperclip size={13} color="#64748b" />}
                                                    </div>
                                                    <div className="text-muted-sm" style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {n.content}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="badge badge-sm" style={{ background: catStyle.bg, color: catStyle.color }}>
                                                        {n.category}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div style={{ fontWeight: 500 }}>{n.targetAudience}</div>
                                                    <div className="text-muted-sm">{n.branch ? `${n.branch.name} (${n.branch.code})` : 'All Branches'}</div>
                                                </td>
                                                <td>{new Date(n.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                                                <td>
                                                    {n.expiresAt
                                                        ? new Date(n.expiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                                                        : <span className="text-muted-sm">No expiry</span>}
                                                </td>
                                                <td>
                                                    <div className="action-btns">
                                                        <button className="btn-icon btn-edit" title="View Notice" onClick={() => setViewNotice(n)}>
                                                            <Eye size={14} />
                                                        </button>
                                                        <button className="btn-icon btn-edit" title="Edit Notice" onClick={() => openEditModal(n)}>
                                                            <Edit2 size={14} />
                                                        </button>
                                                        <button className="btn-icon btn-delete" title="Delete Notice" onClick={() => handleDelete(n._id)}>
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
                ) : (
                    <div className="notice-cards-grid">
                        {filtered.length === 0 ? (
                            <div className="empty-state" style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                <Megaphone size={36} style={{ marginBottom: '.5rem', opacity: 0.45 }} />
                                <p>No active notices available right now.</p>
                            </div>
                        ) : (
                            pagination.paginatedItems.map((n) => {
                                const catStyle = CATEGORY_STYLES[n.category] || CATEGORY_STYLES.Other;
                                return (
                                    <div
                                        key={n._id}
                                        className={`notice-card ${n.isUnread ? 'notice-card-unread' : ''}`}
                                    >
                                        <div className="notice-card-header">
                                            <div className="notice-card-badges">
                                                {n.isUnread && <span className="notice-blink-pill">New Notice</span>}
                                                {n.isPinned && (
                                                    <span className="badge badge-sm" style={{ background: '#fee2e2', color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                        <Pin size={11} /> Pinned
                                                    </span>
                                                )}
                                                <span className="badge badge-sm" style={{ background: catStyle.bg, color: catStyle.color }}>
                                                    {n.category}
                                                </span>
                                                {n.branch && (
                                                    <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>
                                                        {n.branch.name}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="notice-card-date">
                                                <Calendar size={13} />
                                                {new Date(n.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                            </span>
                                        </div>
                                        <h3 className="notice-card-title">{n.title}</h3>
                                        <p className="notice-card-body">{n.content}</p>
                                        <div className="notice-card-footer">
                                            <span className="text-muted-sm">
                                                <Users size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                                                Audience: {n.targetAudience}
                                            </span>
                                            <div style={{ display: 'flex', gap: '.5rem' }}>
                                                {n.attachmentUrl && (
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        style={{ padding: '.35rem .7rem', fontSize: '.78rem' }}
                                                        onClick={() => handleDownloadAttachment(n)}
                                                    >
                                                        <Download size={13} /> Attachment
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn-secondary"
                                                    style={{ padding: '.35rem .7rem', fontSize: '.78rem' }}
                                                    onClick={() => setViewNotice(n)}
                                                >
                                                    <Eye size={13} /> Read Full
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}
                {!loading && <TablePagination pagination={pagination} />}
            </div>

            {/* Admin Create / Edit Modal */}
            {isAdmin && modalOpen && (
                <div className="modal-overlay" onClick={() => setModalOpen(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{editingId ? 'Edit Notice' : 'Publish New Notice'}</h2>
                            <button className="modal-close" onClick={() => setModalOpen(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSubmit} className="modal-form">
                            <div className="form-group">
                                <label>Notice Title *</label>
                                <input
                                    value={form.title}
                                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                                    placeholder="e.g. End Semester Exam Schedule Released"
                                    maxLength={200}
                                    required
                                />
                            </div>
                            <div className="form-grid-2">
                                <div className="form-group">
                                    <label>Category *</label>
                                    <select
                                        value={form.category}
                                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                                    >
                                        {CATEGORIES.map((cat) => (
                                            <option key={cat} value={cat}>{cat}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Target Audience *</label>
                                    <select
                                        value={form.targetAudience}
                                        onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
                                    >
                                        {AUDIENCES.map((aud) => (
                                            <option key={aud} value={aud}>{aud}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Branch Scope</label>
                                    <select
                                        value={form.branch}
                                        onChange={(e) => setForm({ ...form, branch: e.target.value })}
                                    >
                                        <option value="">All Branches</option>
                                        {branches.map((b) => (
                                            <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Expiry Date (Optional)</label>
                                    <input
                                        type="date"
                                        value={form.expiresAt}
                                        onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                                    />
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Announcement / Notice Details *</label>
                                <textarea
                                    rows={4}
                                    value={form.content}
                                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                                    placeholder="Write the full announcement details here..."
                                    maxLength={5000}
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                                    <input
                                        type="checkbox"
                                        checked={form.isPinned}
                                        onChange={(e) => setForm({ ...form, isPinned: e.target.checked })}
                                        style={{ width: 'auto' }}
                                    />
                                    <span>Pin this notice to the top of the Notice Board</span>
                                </label>
                            </div>
                            <div className="form-group">
                                <label>Attachment (Optional PDF / Image)</label>
                                <FileDropZone
                                    label="doc-file"
                                    current={form.attachmentUrl}
                                    onChange={(url) => setForm((f) => ({ ...f, attachmentUrl: url }))}
                                />
                                {form.attachmentUrl && (
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        style={{ marginTop: '.4rem', padding: '.25rem .6rem', fontSize: '.75rem' }}
                                        onClick={() => setForm((f) => ({ ...f, attachmentUrl: '' }))}
                                    >
                                        Remove attachment
                                    </button>
                                )}
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Notice'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* View Notice Details Modal */}
            {viewNotice && (
                <div className="modal-overlay" onClick={() => setViewNotice(null)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{viewNotice.title}</h2>
                            <button className="modal-close" onClick={() => setViewNotice(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.75rem' }}>
                                <span
                                    className="badge badge-sm"
                                    style={{
                                        background: (CATEGORY_STYLES[viewNotice.category] || CATEGORY_STYLES.Other).bg,
                                        color: (CATEGORY_STYLES[viewNotice.category] || CATEGORY_STYLES.Other).color
                                    }}
                                >
                                    {viewNotice.category}
                                </span>
                                <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>
                                    Audience: {viewNotice.targetAudience}
                                </span>
                                <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>
                                    {viewNotice.branch ? `${viewNotice.branch.name} (${viewNotice.branch.code})` : 'All Branches'}
                                </span>
                            </div>
                            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65, color: 'var(--text)', marginBottom: '1rem' }}>
                                {viewNotice.content}
                            </p>
                            <div className="text-muted-sm" style={{ marginBottom: '1rem' }}>
                                Published on {new Date(viewNotice.createdAt).toLocaleString('en-IN')}
                                {viewNotice.createdBy?.name ? ` by ${viewNotice.createdBy.name}` : ''}
                            </div>
                            <div className="modal-actions">
                                {viewNotice.attachmentUrl && (
                                    <button type="button" className="btn-secondary" onClick={() => handleDownloadAttachment(viewNotice)}>
                                        <Download size={15} /> Download Attachment
                                    </button>
                                )}
                                <button type="button" className="btn-primary" onClick={() => setViewNotice(null)}>Close</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
