import BookStackLoader from '../../components/BookStackLoader';
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import TablePagination from '../../components/TablePagination';
import { usePagination } from '../../hooks/usePagination';
import {
    ComposedChart, AreaChart, Area,
    Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, Cell
} from 'recharts';
import { Users, GraduationCap, BookOpen, IndianRupee, TrendingUp } from 'lucide-react';

const DASH_COLORS = ['#f15a24', '#f7b731', '#10d998', '#fb923c', '#34d399', '#f59e0b'];
const BAR_PALETTE = ['#f15a24', '#f7b731', '#10d998'];

function KpiCard({ icon, label, value, sub, variant }) {
    return (
        <div className={`dash-kpi-card dash-kpi-${variant}`}>
            <svg className="dash-kpi-wave" viewBox="0 0 320 90" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0,56 C70,22 140,86 225,40 C268,17 298,28 320,16 L320,90 L0,90 Z" fill="rgba(255,255,255,0.12)" />
                <path d="M0,72 C95,46 175,92 255,58 C285,45 305,48 320,38 L320,90 L0,90 Z" fill="rgba(255,255,255,0.09)" />
            </svg>
            <div className="dash-kpi-icon">
                {icon}
            </div>
            <div className="dash-kpi-content">
                <div className="dash-kpi-value">{value}</div>
                <div className="dash-kpi-label">{label}</div>
                {sub && <div className="dash-kpi-sub">{sub}</div>}
            </div>
        </div>
    );
}

export default function Dashboard() {
    const { user } = useAuth();
    const [stats, setStats] = useState(null);
    const [revenue, setRevenue] = useState([]);
    const [branchStudents, setBranchStudents] = useState([]);
    const [branchFees, setBranchFees] = useState([]);
    const [branchCapacity, setBranchCapacity] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const branchTablePagination = usePagination(branches, 5);

    useEffect(() => {
        const fetchData = async () => {
            try {
                if (user?.role === 'admin') {
                    const [sRes, tRes, bRes, rRes] = await Promise.all([
                        api.get('/students/stats'),
                        api.get('/teachers'),
                        api.get('/branches'),
                        api.get('/fees/summary'),
                    ]);

                    const branchList = bRes.data.data || [];
                    setBranches(branchList);

                    const totalStudents = sRes.data.data?.totalStudents ?? sRes.data.total ?? 0;

                    setStats({
                        students: totalStudents,
                        teachers: tRes.data.data?.length ?? 0,
                        branches: branchList.length,
                        revenue: rRes.data.totalRevenue || 0,
                        totalFees: rRes.data.totalFees || 0,
                        pending: rRes.data.totalPending || 0,
                    });

                    setRevenue(rRes.data.monthly || []);
                    setBranchFees(rRes.data.byBranch || []);
                    setBranchCapacity(branchList.map(b => ({
                        name: b.code || b.name,
                        enrolled: b.studentCount ?? 0,
                        capacity: b.totalSeats ?? 60,
                    })));

                    const byBranch = sRes.data.data?.byBranch || [];
                    setBranchStudents(byBranch.map(b => ({ name: b.name, students: b.count })));
                }
            } catch {
                toast.error('Failed to load dashboard data');
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [user]);

    if (loading) return <div className="page-loading"><BookStackLoader /></div>;
    if (user?.role === 'student') return <Navigate to="/student-dashboard" replace />;
    if (user?.role === 'teacher') return <Navigate to="/teacher-dashboard" replace />;

    const totalSeatCapacity = branchCapacity.reduce((s, b) => s + (b.capacity || 0), 0);

    const collectionRatePct = stats?.totalFees > 0
        ? Math.round(((stats.revenue || 0) / stats.totalFees) * 100)
        : 0;

    return (
        <div className="page dash-page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Admin Dashboard</h1>
                    <p className="page-subtitle">Welcome back, {user?.name}! Here&apos;s what&apos;s happening today.</p>
                </div>
            </div>

            {user?.role === 'admin' && stats && (
                <>
                    {/* Top 4 Gradient KPI Cards */}
                    <div className="dash-kpi-grid">
                        <KpiCard
                            variant="blue"
                            icon={<GraduationCap size={21} color="#fff" />}
                            label="Total Students"
                            value={(stats.students ?? 0).toLocaleString()}
                            sub={`Across ${stats.branches} branches`}
                        />
                        <KpiCard
                            variant="green"
                            icon={<Users size={21} color="#fff" />}
                            label="Total Teachers"
                            value={(stats.teachers ?? 0).toLocaleString()}
                            sub="Active faculty members"
                        />
                        <KpiCard
                            variant="amber"
                            icon={<BookOpen size={21} color="#fff" />}
                            label="Branches"
                            value={(stats.branches ?? 0).toLocaleString()}
                            sub={`${totalSeatCapacity.toLocaleString()} total seats`}
                        />
                        <KpiCard
                            variant="purple"
                            icon={<IndianRupee size={21} color="#fff" />}
                            label="Revenue Collected"
                            value={`₹${(stats.revenue || 0).toLocaleString()}`}
                            sub={`₹${(stats.pending || 0).toLocaleString()} pending`}
                        />
                    </div>

                    {/* Charts Row: Students by Branch (Gradient Wave Line) & Monthly Revenue (Rounded Pill Vertical Bars) */}
                    <div className="dash-row-mid">
                        {/* Students by Branch */}
                        <div className="card dash-panel dash-panel-flex">
                            <div className="dash-panel-head">
                                <div>
                                    <h2 className="dash-panel-title"><TrendingUp size={17} color="#f15a24" />Students by Branch</h2>
                                    <p className="dash-panel-sub">Department enrollment wave</p>
                                </div>
                                <div className="dash-head-pills">
                                    <span className="dash-pill dash-pill-coral">{stats.students} Students</span>
                                    <span className="dash-pill">{stats.branches} Branches</span>
                                </div>
                            </div>

                            {branchStudents.length > 0 ? (
                                <div className="dash-chart-area">
                                    <ResponsiveContainer width="100%" height={235}>
                                        <AreaChart data={branchStudents} margin={{ top: 14, right: 18, left: -14, bottom: 4 }}>
                                            <defs>
                                                <linearGradient id="infoWaveStroke" x1="0" y1="0" x2="1" y2="0">
                                                    <stop offset="0%" stopColor="#f15a24" />
                                                    <stop offset="50%" stopColor="#f7b731" />
                                                    <stop offset="100%" stopColor="#10d998" />
                                                </linearGradient>
                                                <linearGradient id="infoWaveFill" x1="0" y1="0" x2="1" y2="1">
                                                    <stop offset="0%" stopColor="#f15a24" stopOpacity={0.34} />
                                                    <stop offset="55%" stopColor="#f7b731" stopOpacity={0.26} />
                                                    <stop offset="100%" stopColor="#10d998" stopOpacity={0.24} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid vertical={false} stroke="#eef2f7" strokeDasharray="4 4" />
                                            <XAxis
                                                dataKey="name"
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fontSize: 12, fill: '#64748b', fontWeight: 500 }}
                                                interval="preserveStartEnd"
                                            />
                                            <YAxis
                                                axisLine={false}
                                                tickLine={false}
                                                allowDecimals={false}
                                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                                width={40}
                                            />
                                            <Tooltip
                                                cursor={{ stroke: '#cbd5e1', strokeDasharray: '4 4' }}
                                                formatter={(v) => [`${v} students`, 'Enrolled']}
                                            />
                                            <Area
                                                type="monotone"
                                                dataKey="students"
                                                name="Students"
                                                stroke="url(#infoWaveStroke)"
                                                strokeWidth={3}
                                                fill="url(#infoWaveFill)"
                                                dot={{ r: 5, fill: '#ffffff', stroke: '#f15a24', strokeWidth: 2.5 }}
                                                activeDot={{ r: 7, fill: '#f15a24', stroke: '#ffffff', strokeWidth: 2 }}
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <div className="empty-state-sm">No student data</div>
                            )}
                        </div>

                        {/* Monthly Revenue */}
                        <div className="card dash-panel dash-panel-flex">
                            <div className="dash-panel-head">
                                <div>
                                    <h2 className="dash-panel-title"><TrendingUp size={17} color="#f7b731" />Monthly Revenue</h2>
                                    <p className="dash-panel-sub">Total Collected <strong style={{ color: '#f15a24' }}>₹{(stats.revenue || 0).toLocaleString()}</strong></p>
                                </div>
                                <div className="dash-inline-legend">
                                    <span><i style={{ background: '#f15a24' }} />Revenue</span>
                                    <span><i style={{ background: '#10d998' }} />Trend</span>
                                </div>
                            </div>

                            {revenue.length > 0 ? (
                                <div className="dash-chart-area">
                                    <ResponsiveContainer width="100%" height={225}>
                                        <ComposedChart data={revenue} margin={{ top: 10, right: 10, left: -12, bottom: 2 }}>
                                            <CartesianGrid vertical={false} stroke="#eef2f7" strokeDasharray="4 4" />
                                            <XAxis
                                                dataKey="month"
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                                interval="preserveStartEnd"
                                            />
                                            <YAxis
                                                axisLine={false}
                                                tickLine={false}
                                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                                width={48}
                                                tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`}
                                            />
                                            <Tooltip
                                                cursor={{ fill: 'rgba(241, 90, 36, 0.05)' }}
                                                formatter={v => [`₹${Number(v).toLocaleString()}`, 'Revenue']}
                                            />
                                            <Bar dataKey="amount" name="Monthly Revenue" barSize={12} radius={[8, 8, 8, 8]}>
                                                {revenue.map((_, idx) => (
                                                    <Cell key={idx} fill={BAR_PALETTE[idx % BAR_PALETTE.length]} />
                                                ))}
                                            </Bar>
                                            <Line
                                                type="monotone"
                                                dataKey="amount"
                                                name="Trend"
                                                stroke="#10d998"
                                                strokeWidth={2.5}
                                                dot={{ r: 4, fill: '#fff', stroke: '#10d998', strokeWidth: 2 }}
                                                activeDot={{ r: 5.5, fill: '#10d998' }}
                                            />
                                        </ComposedChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <div className="empty-state-sm" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    No payment records yet
                                </div>
                            )}

                            <div className="dash-summary-pills">
                                <div className="dash-sum-pill dash-sum-mint">
                                    <span className="dash-sum-ring">{collectionRatePct}%</span>
                                    <div>
                                        <div className="dash-sum-lbl">Collected</div>
                                        <div className="dash-sum-val">₹{(stats.revenue || 0).toLocaleString()}</div>
                                    </div>
                                </div>
                                <div className="dash-sum-pill dash-sum-coral">
                                    <span className="dash-sum-ring">{Math.max(0, 100 - collectionRatePct)}%</span>
                                    <div>
                                        <div className="dash-sum-lbl">Pending</div>
                                        <div className="dash-sum-val">₹{(stats.pending || 0).toLocaleString()}</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Branch Summary Table */}
                    {branches.length > 0 && (
                        <div className="card dash-panel">
                            <div className="dash-panel-head" style={{ marginBottom: '.85rem' }}>
                                <div>
                                    <h2 className="dash-panel-title"><BookOpen size={17} color="#6d28d9" />Branch Overview</h2>
                                    <p className="dash-panel-sub">Department-wise students, faculty and fee status</p>
                                </div>
                                <span className="dash-pill">{branches.length} Departments</span>
                            </div>
                            <div className="table-wrapper">
                                <table className="mini-table dash-table">
                                    <thead>
                                        <tr>
                                            <th>Branch</th>
                                            <th>Code</th>
                                            <th>Students</th>
                                            <th>Teachers</th>
                                            <th>Total Fees (₹)</th>
                                            <th>Collected (₹)</th>
                                            <th>Pending (₹)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {branchTablePagination.paginatedItems.map((b, i) => {
                                            const feeData = branchFees.find(f => f.name === b.name) || {};
                                            const dotColor = DASH_COLORS[i % DASH_COLORS.length];
                                            return (
                                                <tr key={i}>
                                                    <td>
                                                        <div className="dash-table-branch">
                                                            <span className="dash-table-avatar" style={{ background: `${dotColor}1a`, color: dotColor }}>
                                                                {(b.name || 'B').charAt(0).toUpperCase()}
                                                            </span>
                                                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{b.name}</span>
                                                        </div>
                                                    </td>
                                                    <td><span className="badge badge-sm" style={{ background: '#eff6ff', color: '#2563eb' }}>{b.code}</span></td>
                                                    <td>{b.studentCount ?? 0}</td>
                                                    <td>{b.teacherCount ?? 0}</td>
                                                    <td>{(feeData.totalFees || 0).toLocaleString()}</td>
                                                    <td>
                                                        <span className="dash-amt-pill dash-amt-green">
                                                            ₹{(feeData.collected || 0).toLocaleString()}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span className={`dash-amt-pill ${feeData.pending > 0 ? 'dash-amt-red' : 'dash-amt-green'}`}>
                                                            ₹{(feeData.pending || 0).toLocaleString()}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <TablePagination pagination={branchTablePagination} />
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
