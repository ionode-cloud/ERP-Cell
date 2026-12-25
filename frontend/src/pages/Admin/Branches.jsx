import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Plus, Edit2, Trash2, X } from 'lucide-react';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';

const emptyForm = { name: '', code: '', description: '', totalFee: '' };

export default function Branches() {
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState(false);
    const [editId, setEditId] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const pagination = usePagination(branches, 10);

    const fetchBranches = async () => {
        try { const res = await api.get('/branches'); setBranches(res.data.data || []); }
        catch { toast.error('Failed to load branches'); }
        finally { setLoading(false); }
    };

    useEffect(() => { fetchBranches(); }, []);

    const openAdd = () => { setEditId(null); setForm(emptyForm); setModal(true); };
    const openEdit = (b) => {
        setEditId(b._id);
        setForm({
            ...b,
            totalFee: b.feeStructure?.totalFee || ''
        });
        setModal(true);
    };
    const closeModal = () => { setModal(false); setForm(emptyForm); setEditId(null); };

    const handleSubmit = async (e) => {
        e.preventDefault(); setSaving(true);
        const payload = {
            ...form,
            feeStructure: {
                ...form.feeStructure,
                totalFee: Number(form.totalFee) || 0
            }
        };
        try {
            if (editId) { await api.put(`/branches/${editId}`, payload); toast.success('Branch updated'); }
            else { await api.post('/branches', payload); toast.success('Branch added'); }
            closeModal(); fetchBranches();
        } catch (err) { toast.error(err?.response?.data?.message || 'Error'); }
        finally { setSaving(false); }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this branch?')) return;
        try { await api.delete(`/branches/${id}`); toast.success('Branch deleted'); fetchBranches(); }
        catch (err) { toast.error(err?.response?.data?.message || 'Delete failed'); }
    };

    return (
        <div className="page">
            <div className="page-header">
                <div><h1 className="page-title">Branches</h1><p className="page-subtitle">{branches.length} total branches</p></div>
                <button className="btn-primary" onClick={openAdd}><Plus size={18} />Add Branch</button>
            </div>

            <div className="card admin-table-card">
                {loading ? <div className="table-loading"><BookStackLoader /></div> : (
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Branch</th>
                                    <th>Code</th>
                                    <th>Description</th>
                                    <th>Total Fee</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {branches.length === 0 ? (
                                    <tr><td colSpan={5} className="empty-row">No branches yet. Add one!</td></tr>
                                ) : (
                                    pagination.paginatedItems.map((b, i) => {
                                        const colors = ['#2563eb', '#059669', '#f59e0b', '#f15a24', '#6d28d9'];
                                        const accent = colors[i % colors.length];
                                        return (
                                            <tr key={b._id}>
                                                <td>
                                                    <div className="cell-with-avatar">
                                                        <div className="avatar" style={{ background: `${accent}1a`, color: accent }}>
                                                            {(b.name || 'B').charAt(0).toUpperCase()}
                                                        </div>
                                                        <span style={{ fontWeight: 600 }}>{b.name}</span>
                                                    </div>
                                                </td>
                                                <td>
                                                    {b.code
                                                        ? <span className="badge badge-sm" style={{ background: '#eff6ff', color: '#2563eb' }}>{b.code}</span>
                                                        : '—'}
                                                </td>
                                                <td className="text-muted-sm">{b.description || '—'}</td>
                                                <td>
                                                    {b.feeStructure?.totalFee !== undefined ? (
                                                        <span className="branch-fee" style={{ marginTop: 0 }}>
                                                            ₹{Number(b.feeStructure.totalFee).toLocaleString()}
                                                        </span>
                                                    ) : '—'}
                                                </td>
                                                <td>
                                                    <div className="action-btns">
                                                        <button className="btn-icon btn-edit" title="Edit Branch" onClick={() => openEdit(b)}><Edit2 size={15} /></button>
                                                        <button className="btn-icon btn-delete" title="Delete Branch" onClick={() => handleDelete(b._id)}><Trash2 size={15} /></button>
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

            {modal && (
                <div className="modal-overlay" onClick={closeModal}>
                    <div className="modal modal-sm" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{editId ? 'Edit Branch' : 'Add Branch'}</h2>
                            <button className="modal-close" onClick={closeModal}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleSubmit} className="modal-form">
                            <div className="form-group"><label>Branch Name *</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
                            <div className="form-group"><label>Code</label><input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="e.g. CS, IT" /></div>
                            <div className="form-group"><label>Total Fee (₹)</label><input type="number" value={form.totalFee} onChange={e => setForm({ ...form, totalFee: e.target.value })} /></div>
                            <div className="form-group"><label>Description</label><textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} /></div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={closeModal}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : (editId ? 'Update' : 'Add Branch')}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
