import BookStackLoader from '../components/BookStackLoader';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import { IndianRupee, CheckCircle, Clock, AlertTriangle, Receipt, CreditCard } from 'lucide-react';
import TablePagination from '../components/TablePagination';
import { usePagination } from '../hooks/usePagination';

function formatINR(value) {
    return Number(value || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

export default function MyFees() {
    const [fee, setFee] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'payment' | 'charge'

    useEffect(() => {
        const load = async () => {
            try {
                const [feeRes, alertRes] = await Promise.all([
                    api.get('/fees/me').catch((err) => {
                        if (err?.response?.status === 404) return { data: { data: null } };
                        throw err;
                    }),
                    api.get('/fees/alerts').catch(() => ({ data: { data: [] } })),
                ]);
                setFee(feeRes.data?.data || null);
                setAlerts(alertRes.data?.data || []);
            } catch {
                toast.error('Failed to load fee info');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    // Merge payments and charges into a single sorted history
    const payments = (fee?.payments || []).map((p, idx) => ({
        id: p._id || `pay-${idx}`,
        date: p.date,
        amount: Number(p.amount) || 0,
        type: 'payment',
        method: p.method || 'Cash',
        transactionId: p.transactionId || '',
        description: p.remarks || p.description || 'Fee payment',
    }));
    const charges = (fee?.charges || []).map((c, idx) => ({
        id: c._id || `chg-${idx}`,
        date: c.date,
        amount: Number(c.amount) || 0,
        type: 'charge',
        method: 'Branch Fee',
        transactionId: '',
        description: c.description || c.remarks || 'Additional branch fee',
    }));
    const history = [...payments, ...charges].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    const filteredHistory = typeFilter === 'all' ? history : history.filter((item) => item.type === typeFilter);
    const historyPagination = usePagination(filteredHistory, 10);

    const handleTypeChange = (nextType) => {
        setTypeFilter(nextType);
        historyPagination.resetPage();
    };

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;

    if (!fee) {
        return (
            <div className="page">
                <div className="page-header">
                    <div>
                        <h1 className="page-title">My Fees</h1>
                        <p className="page-subtitle">View your tuition fee summary and payment history</p>
                    </div>
                </div>
                <div className="card">
                    <div className="empty-state" style={{ padding: '2.5rem' }}>No fee records available.</div>
                </div>
            </div>
        );
    }

    const total = Number(fee.totalAmount) || 0;
    const paid = Number(fee.paidAmount) || 0;
    const balance = fee.dueAmount !== undefined ? Number(fee.dueAmount) : Math.max(0, total - paid);
    const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
    const feeStatus = balance <= 0 && total > 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';
    const feeStructure = fee.branch?.feeStructure || {};
    const breakdownItems = [
        { label: 'Tuition Fee', value: Number(feeStructure.tuitionFee) || 0 },
        { label: 'Exam Fee', value: Number(feeStructure.examFee) || 0 },
        { label: 'Lab Fee', value: Number(feeStructure.labFee) || 0 },
        { label: 'Other Fee', value: Number(feeStructure.otherFee) || 0 },
    ].filter((item) => item.value > 0);

    return (
        <div className="page">
            <div className="page-header" style={{ flexWrap: 'wrap', gap: '.75rem' }}>
                <div>
                    <h1 className="page-title">My Fees</h1>
                    <p className="page-subtitle">
                        {fee.branch?.name ? `${fee.branch.name}${fee.branch.code ? ` (${fee.branch.code})` : ''}` : 'Student Fee Account'}
                        {fee.academicYear ? ` · ${fee.academicYear}` : ''}
                    </p>
                </div>
                <span className={`badge ${feeStatus === 'Paid' ? 'badge-success' : feeStatus === 'Partial' ? 'badge-warning' : 'badge-error'}`}>
                    {feeStatus === 'Paid' ? '✓ Fully Paid' : feeStatus === 'Partial' ? 'Partial Paid' : 'Payment Pending'}
                </span>
            </div>

            {alerts.map((alert) => (
                <div key={alert._id} className="alert-banner alert-warning" style={{ marginBottom: '1rem', borderLeft: '4px solid #d97706' }}>
                    <AlertTriangle size={20} color="#d97706" />
                    <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                            <strong>{alert.title}</strong>
                            <span style={{ fontSize: '.72rem', color: '#92400e' }}>
                                {alert.createdAt ? new Date(alert.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                        </div>
                        <p style={{ margin: '2px 0 0', fontSize: '.85rem' }}>{alert.message}</p>
                    </div>
                </div>
            ))}

            {/* ── Summary KPI Cards ── */}
            <div className="my-fees-summary-grid">
                <div className="my-fee-kpi my-fee-kpi--total">
                    <div>
                        <div className="my-fee-kpi-title"><IndianRupee size={16} />Total Fee</div>
                        <div className="my-fee-kpi-amount">&#8377;{formatINR(total)}</div>
                        <div className="my-fee-kpi-sub">{charges.length > 0 ? `Includes ${charges.length} extra charge(s)` : 'Assigned academic fee'}</div>
                    </div>
                    <span className="my-fee-kpi-watermark" aria-hidden="true">&#8377;</span>
                </div>

                <div className="my-fee-kpi my-fee-kpi--paid">
                    <div>
                        <div className="my-fee-kpi-title"><CheckCircle size={16} />Total Paid</div>
                        <div className="my-fee-kpi-amount">&#8377;{formatINR(paid)}</div>
                        <div className="my-fee-kpi-sub">{payments.length} payment transaction{payments.length === 1 ? '' : 's'}</div>
                    </div>
                    <span className="my-fee-kpi-watermark" aria-hidden="true">&#8377;</span>
                </div>

                <div className={`my-fee-kpi ${balance > 0 ? 'my-fee-kpi--due' : 'my-fee-kpi--settled'}`}>
                    <div>
                        <div className="my-fee-kpi-title"><Clock size={16} />Total Outstanding</div>
                        <div className="my-fee-kpi-amount">&#8377;{formatINR(balance)}</div>
                        <div className="my-fee-kpi-sub">{balance > 0 ? 'Remaining balance due' : 'No pending dues'}</div>
                    </div>
                    <span className="my-fee-kpi-watermark" aria-hidden="true">&#8377;</span>
                </div>
            </div>

            {/* ── Payment Progress + Branch Fee Breakdown ── */}
            <div className="card" style={{ marginBottom: '1.25rem' }}>
                <div className="card-header-row" style={{ marginBottom: '.85rem' }}>
                    <h2 className="card-title"><CreditCard size={18} />Payment Progress</h2>
                    <span className="badge badge-sm" style={{ background: pct >= 100 ? '#d1fae5' : '#dbeafe', color: pct >= 100 ? '#065f46' : '#1e40af' }}>
                        {pct}% paid
                    </span>
                </div>
                <div className="progress-bar-container">
                    <div
                        className="progress-bar"
                        style={{
                            width: `${pct}%`,
                            background: pct >= 100 ? 'linear-gradient(90deg, #10b981, #059669)' : undefined,
                        }}
                    />
                </div>
                {breakdownItems.length > 0 && (
                    <div style={{ marginTop: '1.15rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                        <div style={{ fontSize: '.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
                            Branch Fee Structure Breakdown
                        </div>
                        <div className="my-fee-structure-grid">
                            {breakdownItems.map((item) => (
                                <div key={item.label} className="my-fee-struct-item">
                                    <div className="my-fee-struct-label">{item.label}</div>
                                    <div className="my-fee-struct-val">&#8377;{item.value.toLocaleString('en-IN')}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* ── Fee History Table ── */}
            <div className="card admin-table-card">
                <div className="card-header-row" style={{ marginBottom: '1rem', flexWrap: 'wrap', gap: '.75rem' }}>
                    <h2 className="card-title" style={{ margin: 0 }}>
                        <Receipt size={18} />Fee History
                        <span className="text-muted-sm" style={{ marginLeft: '.45rem', fontWeight: 500 }}>({filteredHistory.length})</span>
                    </h2>
                    <div className="my-filter-pills">
                        {[
                            { key: 'all', label: `All (${history.length})` },
                            { key: 'payment', label: `Payments (${payments.length})` },
                            { key: 'charge', label: `Charges (${charges.length})` },
                        ].map((pill) => (
                            <button
                                key={pill.key}
                                type="button"
                                className={`my-filter-pill ${typeFilter === pill.key ? 'active' : ''}`}
                                onClick={() => handleTypeChange(pill.key)}
                            >
                                {pill.label}
                            </button>
                        ))}
                    </div>
                </div>

                {filteredHistory.length === 0 ? (
                    <div className="empty-state" style={{ padding: '2rem' }}>No fee transactions recorded yet.</div>
                ) : (
                    <>
                        <div className="table-wrapper">
                            <table className="data-table admin-modern-table">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Type</th>
                                        <th>Date</th>
                                        <th>Amount</th>
                                        <th>Method</th>
                                        <th>Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {historyPagination.paginatedItems.map((h, i) => (
                                        <tr key={h.id}>
                                            <td>{historyPagination.startIndex + i + 1}</td>
                                            <td>
                                                <span style={{
                                                    fontSize: '.75rem',
                                                    fontWeight: 700,
                                                    padding: '3px 10px',
                                                    borderRadius: 999,
                                                    background: h.type === 'payment' ? '#d1fae5' : '#fee2e2',
                                                    color: h.type === 'payment' ? '#065f46' : '#991b1b',
                                                }}>
                                                    {h.type === 'payment' ? 'Payment' : 'Charge'}
                                                </span>
                                            </td>
                                            <td>{h.date ? new Date(h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                                            <td style={{ fontWeight: 700, color: h.type === 'payment' ? '#059669' : '#dc2626' }}>
                                                {h.type === 'charge' ? '+' : ''}&#8377;{h.amount.toLocaleString('en-IN')}
                                            </td>
                                            <td>
                                                <span className="badge badge-sm" style={{ background: '#f1f5f9', color: '#334155' }}>
                                                    {h.method}
                                                </span>
                                            </td>
                                            <td>
                                                <div>{h.description}</div>
                                                {h.transactionId && (
                                                    <div className="text-muted-sm">Txn: {h.transactionId}</div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <TablePagination pagination={historyPagination} />
                    </>
                )}
            </div>
        </div>
    );
}
