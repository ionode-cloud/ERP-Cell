import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import { Award, Download, Eye, BookOpen, CheckCircle, X } from 'lucide-react';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';

const PASS_THRESHOLD_PCT = 40;

export default function CertificateMarks() {
    const [marks, setMarks] = useState([]);
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);

    // Marks filters
    const [filterSemester, setFilterSemester] = useState('');
    const [filterAcademicYear, setFilterAcademicYear] = useState('');
    const [filterSubject, setFilterSubject] = useState('');

    // Certificate preview modal
    const [previewCert, setPreviewCert] = useState(null); // { title, blobUrl, isPdf }

    useEffect(() => {
        Promise.all([
            api.get('/marks/me'),
            api.get('/certificates/me')
        ])
            .then(([mRes, cRes]) => {
                setMarks(mRes.data.data || []);
                setCertificates(cRes.data.data || []);
            })
            .catch(() => toast.error('Failed to load marks and certificates'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        return () => {
            if (previewCert?.blobUrl) {
                URL.revokeObjectURL(previewCert.blobUrl);
            }
        };
    }, [previewCert]);

    const semesters = [...new Set(marks.map(m => m.semester).filter(Boolean))].sort((a, b) => a - b);
    const academicYears = [...new Set(marks.map(m => m.academicYear).filter(Boolean))];
    const subjects = [...new Set(marks.map(m => m.subject).filter(Boolean))];

    const filteredMarks = marks.filter(m => {
        if (filterSemester && String(m.semester) !== filterSemester) return false;
        if (filterAcademicYear && m.academicYear !== filterAcademicYear) return false;
        if (filterSubject && m.subject !== filterSubject) return false;
        return true;
    });
    const marksPagination = usePagination(filteredMarks, 10);
    const certPagination = usePagination(certificates, 10);

    const totalObtained = filteredMarks.reduce((s, m) => s + Number(m.marks || 0), 0);
    const totalMax = filteredMarks.reduce((s, m) => s + Number(m.maxMarks || 100), 0);
    const overallPct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : 0;
    const overallResult = filteredMarks.length === 0 ? '—' : overallPct >= PASS_THRESHOLD_PCT ? 'Pass' : 'Fail';

    // Subject-wise summary
    const subjectMap = {};
    filteredMarks.forEach(m => {
        if (!subjectMap[m.subject]) subjectMap[m.subject] = { obtained: 0, max: 0, count: 0 };
        subjectMap[m.subject].obtained += Number(m.marks || 0);
        subjectMap[m.subject].max += Number(m.maxMarks || 100);
        subjectMap[m.subject].count += 1;
    });
    const subjectSummary = Object.entries(subjectMap).map(([subject, s]) => ({
        subject,
        obtained: s.obtained,
        max: s.max,
        count: s.count,
        pct: s.max > 0 ? Math.round((s.obtained / s.max) * 100) : 0
    }));

    const handleViewCertificate = async (cert) => {
        try {
            const res = await api.get(`/certificates/${cert._id}/download`, { responseType: 'blob' });
            const contentType = res.headers['content-type'] || '';
            if (contentType.includes('application/json')) {
                const text = await res.data.text();
                const parsed = JSON.parse(text);
                if (parsed?.data?.fileUrl) {
                    window.open(parsed.data.fileUrl, '_blank', 'noopener,noreferrer');
                    return;
                }
            }
            const blobUrl = URL.createObjectURL(res.data);
            setPreviewCert({
                title: cert.certificateTitle,
                blobUrl,
                isPdf: contentType.includes('pdf') || cert.fileUrl?.toLowerCase().endsWith('.pdf')
            });
        } catch {
            toast.error('Unable to open certificate');
        }
    };

    const handleDownloadCertificate = async (cert) => {
        try {
            const res = await api.get(`/certificates/${cert._id}/download`, { responseType: 'blob' });
            const contentType = res.headers['content-type'] || '';
            if (contentType.includes('application/json')) {
                const text = await res.data.text();
                const parsed = JSON.parse(text);
                if (parsed?.data?.fileUrl) {
                    window.open(parsed.data.fileUrl, '_blank', 'noopener,noreferrer');
                    return;
                }
            }
            const blobUrl = URL.createObjectURL(res.data);
            const link = document.createElement('a');
            link.href = blobUrl;
            const ext = contentType.includes('pdf') ? '.pdf' : '.png';
            link.download = `${cert.certificateNumber || 'certificate'}${ext}`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
        } catch {
            toast.error('Failed to download certificate');
        }
    };

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Certificate &amp; Marks</h1>
                    <p className="page-subtitle">Semester-wise academic performance and officially issued certificates</p>
                </div>
            </div>

            {/* Marks Summary KPIs */}
            <div className="stats-grid">
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#4f46e5' }}><BookOpen size={22} color="#fff" /></div>
                    <div><div className="stat-value">{totalObtained}</div><div className="stat-label">Total Obtained Marks</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#0891b2' }}><Award size={22} color="#fff" /></div>
                    <div><div className="stat-value">{totalMax}</div><div className="stat-label">Total Maximum Marks</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: '#059669' }}><CheckCircle size={22} color="#fff" /></div>
                    <div><div className="stat-value">{overallPct}%</div><div className="stat-label">Overall Percentage</div></div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon" style={{ background: overallResult === 'Fail' ? '#dc2626' : '#059669' }}><Award size={22} color="#fff" /></div>
                    <div><div className="stat-value">{overallResult}</div><div className="stat-label">Overall Result (≥{PASS_THRESHOLD_PCT}%)</div></div>
                </div>
            </div>

            {/* Marks Section */}
            <div className="card admin-table-card">
                <div className="table-toolbar" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                    <h2 className="card-title" style={{ margin: 0 }}>Academic Marks</h2>
                    <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                        <select value={filterSemester} onChange={e => setFilterSemester(e.target.value)} style={{ width: 'auto' }}>
                            <option value="">All Semesters</option>
                            {semesters.map(s => <option key={s} value={s}>Semester {s}</option>)}
                        </select>
                        <select value={filterAcademicYear} onChange={e => setFilterAcademicYear(e.target.value)} style={{ width: 'auto' }}>
                            <option value="">All Academic Years</option>
                            {academicYears.map(y => <option key={y} value={y}>{y}</option>)}
                        </select>
                        <select value={filterSubject} onChange={e => setFilterSubject(e.target.value)} style={{ width: 'auto' }}>
                            <option value="">All Subjects</option>
                            {subjects.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                    </div>
                </div>

                {subjectSummary.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.65rem', marginBottom: '1rem' }}>
                        {subjectSummary.map(s => (
                            <div key={s.subject} style={{ padding: '.5rem .85rem', borderRadius: 10, background: '#f8fafc', border: '1px solid var(--border)', fontSize: '.85rem' }}>
                                <strong>{s.subject}:</strong> {s.obtained}/{s.max} ({s.pct}%)
                            </div>
                        ))}
                    </div>
                )}

                <div className="table-wrapper">
                    <table className="data-table admin-modern-table">
                        <thead>
                            <tr>
                                <th>Semester</th>
                                <th>Subject</th>
                                <th>Exam Type</th>
                                <th>Obtained Marks</th>
                                <th>Maximum Marks</th>
                                <th>Percentage</th>
                                <th>Result</th>
                                <th>Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMarks.length === 0 ? (
                                <tr><td colSpan={8} className="empty-row">No marks recorded yet</td></tr>
                            ) : (
                                marksPagination.paginatedItems.map((m, i) => {
                                    const maxM = Number(m.maxMarks || 100);
                                    const pct = maxM > 0 ? Math.round((Number(m.marks || 0) / maxM) * 100) : 0;
                                    const passed = pct >= PASS_THRESHOLD_PCT;
                                    return (
                                        <tr key={m._id || i}>
                                            <td>Sem {m.semester || '—'}</td>
                                            <td style={{ fontWeight: 600 }}>{m.subject}</td>
                                            <td>{m.examType}</td>
                                            <td>{m.marks}</td>
                                            <td>{maxM}</td>
                                            <td>{pct}%</td>
                                            <td>
                                                <span
                                                    className="badge badge-sm"
                                                    style={{
                                                        background: passed ? '#d1fae5' : '#fee2e2',
                                                        color: passed ? '#065f46' : '#991b1b'
                                                    }}
                                                >
                                                    {passed ? 'Pass' : 'Fail'}
                                                </span>
                                            </td>
                                            <td className="text-muted-sm">{m.date ? new Date(m.date).toLocaleDateString() : '—'}</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
                {filteredMarks.length > 0 && <TablePagination pagination={marksPagination} />}
            </div>

            {/* Official Certificates Section */}
            <div className="card admin-table-card">
                <h2 className="card-title" style={{ marginBottom: '1rem' }}><Award size={18} /> Official Certificates ({certificates.length})</h2>
                {certificates.length === 0 ? (
                    <p className="text-muted-sm">No certificates have been issued to your account yet.</p>
                ) : (
                    <div className="table-wrapper">
                        <table className="data-table admin-modern-table">
                            <thead>
                                <tr>
                                    <th>Title</th>
                                    <th>Type</th>
                                    <th>Certificate No.</th>
                                    <th>Issue Date</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {certPagination.paginatedItems.map(c => (
                                    <tr key={c._id}>
                                        <td style={{ fontWeight: 600 }}>{c.certificateTitle}</td>
                                        <td>{c.certificateType}</td>
                                        <td>{c.certificateNumber}</td>
                                        <td>{new Date(c.issueDate).toLocaleDateString()}</td>
                                        <td>
                                            <span className="badge badge-sm" style={{ background: '#d1fae5', color: '#065f46' }}>
                                                {c.status}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="action-btns">
                                                <button className="btn-secondary btn-xs" onClick={() => handleViewCertificate(c)}>
                                                    <Eye size={13} /> View Certificate
                                                </button>
                                                <button className="btn-primary btn-xs" onClick={() => handleDownloadCertificate(c)}>
                                                    <Download size={13} /> Download
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {certificates.length > 0 && <TablePagination pagination={certPagination} />}
            </div>

            {/* Certificate Preview Modal */}
            {previewCert && (
                <div className="modal-overlay" onClick={() => setPreviewCert(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 800 }}>
                        <div className="modal-header">
                            <h2>{previewCert.title}</h2>
                            <button className="modal-close" onClick={() => setPreviewCert(null)}><X size={20} /></button>
                        </div>
                        <div className="modal-form">
                            {previewCert.isPdf ? (
                                <iframe
                                    src={previewCert.blobUrl}
                                    title={previewCert.title}
                                    style={{ width: '100%', height: 'min(70vh, 500px)', border: '1px solid var(--border)', borderRadius: 8 }}
                                />
                            ) : (
                                <img
                                    src={previewCert.blobUrl}
                                    alt={previewCert.title}
                                    style={{ maxWidth: '100%', maxHeight: 500, objectFit: 'contain', margin: '0 auto', display: 'block' }}
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
