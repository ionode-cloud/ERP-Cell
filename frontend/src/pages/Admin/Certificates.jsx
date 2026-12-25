import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import FileDropZone from '../../components/FileDropZone';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';
import { Award, Plus, Trash2, X, Ban, CheckCircle, Search } from 'lucide-react';

const CERT_TYPES = ['Course Completion', 'Merit', 'Achievement', 'Bonafide', 'Transfer', 'Other'];

const emptyForm = {
    branchId: '',
    studentId: '',
    certificateTitle: '',
    certificateType: 'Achievement',
    issueDate: new Date().toISOString().slice(0, 10),
    fileUrl: '',
    remarks: ''
};

export default function Certificates() {
    const [certificates, setCertificates] = useState([]);
    const [branches, setBranches] = useState([]);
    const [students, setStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [modal, setModal] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    const fetchAll = async () => {
        try {
            const [cRes, bRes] = await Promise.all([
                api.get('/certificates'),
                api.get('/branches')
            ]);
            setCertificates(cRes.data.data || []);
            setBranches(bRes.data.data || []);
        } catch {
            toast.error('Failed to load certificates');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchAll(); }, []);

    useEffect(() => {
        if (!form.branchId) {
            setStudents([]);
            return;
        }
        setLoadingStudents(true);
        api.get(`/students?branch=${form.branchId}&limit=200`)
            .then(res => setStudents(res.data.data || []))
            .catch(() => {
                setStudents([]);
                toast.error('Failed to load branch students');
            })
            .finally(() => setLoadingStudents(false));
    }, [form.branchId]);

    const handleIssue = async (e) => {
        e.preventDefault();
        if (!form.branchId) {
            return toast.error('Please select a branch');
        }
        if (!form.fileUrl) {
            return toast.error('Please upload a certificate PDF or image file');
        }
        setSaving(true);
        try {
            const { branchId: _unusedBranch, ...payload } = form;
            void _unusedBranch;
            await api.post('/certificates', payload);
            toast.success('Certificate issued');
            setModal(false);
            setForm(emptyForm);
            fetchAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to issue certificate');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async (cert) => {
        const nextStatus = cert.status === 'Issued' ? 'Revoked' : 'Issued';
        try {
            await api.put(`/certificates/${cert._id}`, { status: nextStatus });
            toast.success(`Certificate ${nextStatus.toLowerCase()}`);
            fetchAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Update failed');
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this certificate record?')) return;
        try {
            await api.delete(`/certificates/${id}`);
            toast.success('Certificate deleted');
            fetchAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Delete failed');
        }
    };

    const filtered = certificates.filter(c =>
        c.certificateTitle?.toLowerCase().includes(search.toLowerCase()) ||
        c.certificateNumber?.toLowerCase().includes(search.toLowerCase()) ||
        c.student?.name?.toLowerCase().includes(search.toLowerCase()) ||
        c.student?.rollNo?.toLowerCase().includes(search.toLowerCase())
    );
    const pagination = usePagination(filtered, 10);

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Certificates</h1>
                    <p className="page-subtitle">Issue and manage official student certificates</p>
                </div>
                <button className="btn-primary" onClick={() => { setForm(emptyForm); setModal(true); }}>
                    <Plus size={18} /> Issue Certificate
                </button>
            </div>

            <div className="card admin-table-card">
                <div className="table-toolbar">
                    <div className="search-box">
                        <Search size={16} />
                        <input
                            placeholder="Search by student, roll no, title, or certificate number..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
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
                                    <th>Cert No.</th>
                                    <th>Title</th>
                                    <th>Type</th>
                                    <th>Student</th>
                                    <th>Issue Date</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.length === 0 ? (
                                    <tr><td colSpan={7} className="empty-row">No certificates issued yet</td></tr>
                                ) : (
                                    pagination.paginatedItems.map(c => (
                                        <tr key={c._id}>
                                            <td style={{ fontWeight: 600 }}>{c.certificateNumber}</td>
                                            <td><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Award size={15} color="#4f46e5" />{c.certificateTitle}</div></td>
                                            <td>{c.certificateType}</td>
                                            <td>{c.student?.name} <span className="text-muted-sm">({c.student?.rollNo})</span></td>
                                            <td>{new Date(c.issueDate).toLocaleDateString()}</td>
                                            <td>
                                                <span
                                                    className="badge badge-sm"
                                                    style={{
                                                        background: c.status === 'Issued' ? '#d1fae5' : '#fee2e2',
                                                        color: c.status === 'Issued' ? '#065f46' : '#991b1b'
                                                    }}
                                                >
                                                    {c.status}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="action-btns">
                                                    <button
                                                        className="btn-icon btn-edit"
                                                        title={c.status === 'Issued' ? 'Revoke' : 'Re-issue'}
                                                        onClick={() => handleToggleStatus(c)}
                                                    >
                                                        {c.status === 'Issued' ? <Ban size={14} /> : <CheckCircle size={14} />}
                                                    </button>
                                                    <button className="btn-icon btn-delete" title="Delete" onClick={() => handleDelete(c._id)}>
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && <TablePagination pagination={pagination} />}
            </div>

            {modal && (
                <div className="modal-overlay" onClick={() => setModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Issue Official Certificate</h2>
                            <button className="modal-close" onClick={() => setModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleIssue} className="modal-form">
                            <div className="form-grid-2">
                                <div className="form-group">
                                    <label>Branch *</label>
                                    <select
                                        value={form.branchId}
                                        onChange={e => setForm({ ...form, branchId: e.target.value, studentId: '' })}
                                        required
                                    >
                                        <option value="">Select Branch</option>
                                        {branches.map(b => (
                                            <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Student *</label>
                                    <select
                                        value={form.studentId}
                                        onChange={e => setForm({ ...form, studentId: e.target.value })}
                                        disabled={!form.branchId || loadingStudents}
                                        required
                                    >
                                        <option value="">
                                            {!form.branchId
                                                ? 'Select branch first'
                                                : loadingStudents
                                                    ? 'Loading students...'
                                                    : students.length === 0
                                                        ? 'No students in this branch'
                                                        : 'Select Student'}
                                        </option>
                                        {students.map(s => (
                                            <option key={s._id} value={s._id}>{s.name} ({s.rollNo})</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Certificate Type *</label>
                                    <select value={form.certificateType} onChange={e => setForm({ ...form, certificateType: e.target.value })}>
                                        {CERT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Certificate Title *</label>
                                    <input
                                        value={form.certificateTitle}
                                        onChange={e => setForm({ ...form, certificateTitle: e.target.value })}
                                        placeholder="e.g. Semester 4 Merit Certificate"
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Issue Date *</label>
                                    <input
                                        type="date"
                                        value={form.issueDate}
                                        onChange={e => setForm({ ...form, issueDate: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Remarks</label>
                                    <input
                                        value={form.remarks}
                                        onChange={e => setForm({ ...form, remarks: e.target.value })}
                                        placeholder="Optional notes"
                                    />
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Certificate File (PDF / Image) *</label>
                                <FileDropZone
                                    label="doc-file"
                                    current={form.fileUrl}
                                    onChange={(url) => setForm(f => ({ ...f, fileUrl: url }))}
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                    {saving ? 'Issuing...' : 'Issue Certificate'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
