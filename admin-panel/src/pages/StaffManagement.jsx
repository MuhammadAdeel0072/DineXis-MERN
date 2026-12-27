import { useState, useEffect, useId, useCallback } from 'react';
import api, { socket } from '../services/api';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';
import AccessDialog from '../components/AccessDialog';
import {
    Users,
    UserPlus,
    BarChart3,
    Search,
    Filter,
    Edit3,
    Trash2,
    Eye,
    X,
    AlertCircle,
    Calendar,
    Briefcase,
    Phone,
    Mail,
    CheckCircle,
    XCircle,
    AlertTriangle,
    Save,
    RefreshCw,
    Activity,
    Download,
    FileText,
    ChevronDown,
    ShieldCheck,
    Building2,
    CalendarCheck
} from 'lucide-react';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { exportToPDF, exportToExcel } from '../services/exportService';

// ═══════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════
const ROLES = ['Chef', 'Rider', 'Waiter', 'Manager', 'Cashier', 'Admin'];
const STATUSES = ['Active', 'Inactive', 'On Leave'];

const LOGIN_TEXT = { active: 'Can sign in', invited: 'Invited', none: 'No sign-in' };

const TABS = [
  { id: 'dashboard', label: 'Analytics', icon: BarChart3 },
  { id: 'list', label: 'Staff List', icon: Users },
  { id: 'add', label: 'Add Staff', icon: UserPlus },
];

const PIE_COLORS = ['#D4AF37', '#dc143c', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.07 } }
};
const itemVariants = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { duration: 0.4 } }
};

// ═══════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════
const StaffManagement = () => {
  const { can } = useAuth();
  const isOwner = can('owner');
  const [activeTab, setActiveTab] = useState(isOwner ? 'dashboard' : 'list');
  const [staffList, setStaffList] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadError, setLoadError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [showModal, setShowModal] = useState(null); // 'view' | 'edit' | 'delete' | null
  const [editForm, setEditForm] = useState({});
  const [accessOf, setAccessOf] = useState(null);
  const { branches, several, nameOf } = useBranches();

  // ── Fetch staff list ──
  const fetchStaff = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page, limit });
      if (search) params.append('search', search);
      if (roleFilter !== 'All') params.append('role', roleFilter);
      if (statusFilter !== 'All') params.append('status', statusFilter);
      const { data } = await api.get(`/staff?${params}`);
      setStaffList(data.staff || []);
      setTotalPages(data.pages);
      setTotalRecords(data.total);
      setLoadError('');
    } catch {
      setLoadError('Could not load staff. Check your connection and retry.');
      toast.error('Failed to load staff');
    }
  }, [page, limit, search, roleFilter, statusFilter]);

  // ── Fetch all staff without pagination (for attendance/salary/shifts/performance) ──
  const fetchAllStaff = useCallback(async () => {
    try {
      const { data } = await api.get('/staff?limit=500');
      return data.staff || [];
    } catch {
      toast.error('Failed to load staff');
      return [];
    }
  }, []);

  // ── Fetch dashboard stats ──
  const fetchStats = useCallback(async () => {
    if (!isOwner) return;
    try {
      const { data } = await api.get('/staff/dashboard/stats');
      setStats(data);
    } catch {
      console.error('Failed to load stats');
    }
  }, [isOwner]);

  // Both run once at the start; the list also when a filter or page changes.
  useEffect(() => { fetchStats(); }, [fetchStats]);
  useEffect(() => { fetchStaff().finally(() => setLoading(false)); }, [fetchStaff]);

  // ── Socket listeners ──
  useEffect(() => {
    const handleUpdate = () => {
      fetchStaff();
      fetchStats();
    };
    socket.on('staffUpdate', handleUpdate);
    socket.on('staffAttendanceUpdate', handleUpdate);
    socket.on('staffStatusChange', handleUpdate);
    return () => {
      socket.off('staffUpdate', handleUpdate);
      socket.off('staffAttendanceUpdate', handleUpdate);
      socket.off('staffStatusChange', handleUpdate);
    };
  }, [fetchStaff, fetchStats]);

  // ── Send or resend a sign-in invitation ──
  const handleInvite = async (member) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const { data } = await api.post(`/staff/${member._id}/invite`);
      if (data.emailSent) toast.success(`Invitation sent to ${member.email}`);
      else toast.error(data.message);
      fetchStaff();
    } catch (err) {
      toast.error(err.response?.data?.message || 'The invitation could not be sent');
    } finally {
      setActionBusy(false);
    }
  };

  // ── Delete handler ──
  const handleDelete = async () => {
    if (!selectedStaff || actionBusy) return;
    setActionBusy(true);
    try {
      await api.delete(`/staff/${selectedStaff._id}`);
      toast.success(`${selectedStaff.name} removed successfully`);
      setShowModal(null);
      setSelectedStaff(null);
      fetchStaff();
      fetchStats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete staff member');
    } finally {
      setActionBusy(false);
    }
  };

  // ── Edit handler ──
  const handleEdit = async () => {
    if (!selectedStaff || actionBusy) return;
    setActionBusy(true);
    try {
      await api.put(`/staff/${selectedStaff._id}`, editForm);
      toast.success(`${editForm.name || selectedStaff.name} updated successfully`);
      setShowModal(null);
      setSelectedStaff(null);
      fetchStaff();
      fetchStats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update staff member');
    } finally {
      setActionBusy(false);
    }
  };

  // ── Loading state ──
  if (loading) return (
    <div role="status" aria-label="Loading staff" className="space-y-6">
      <div className="dx-skeleton h-16 w-72 max-w-full" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="dx-skeleton h-28" />)}
      </div>
      <span className="sr-only">Loading staff…</span>
    </div>
  );

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-6">
      {/* Header */}
      <motion.header variants={itemVariants}>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black tracking-tight">
          <span className="text-soft-white uppercase">Staff</span> <span className="text-gold">Management</span>
        </h1>
        <p className="text-soft-white/40 tracking-[0.25em] sm:tracking-[0.4em] uppercase text-[10px] font-bold mt-2 break-words">Team Operations Center</p>
      </motion.header>

      {/* Tab Navigation */}
      {loadError && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{loadError}</p>
          <button type="button" onClick={() => { fetchStaff(); fetchStats(); }} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <motion.div variants={itemVariants} role="tablist" aria-label="Staff management sections" className="flex flex-wrap gap-2">
        {TABS.filter(tab => isOwner || ['list', 'add'].includes(tab.id)).map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center justify-center sm:justify-start gap-2 sm:gap-3 min-h-[44px] flex-1 basis-[calc(50%-0.25rem)] sm:flex-none sm:basis-auto px-3 sm:px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold transition-all duration-300 border ${activeTab === tab.id
              ? 'bg-gold/10 text-gold border-gold/20 shadow-[0_0_20px_rgba(212,175,55,0.15)]'
              : 'text-soft-white/50 border-white/5 hover:bg-white/5 hover:text-soft-white/80'
              }`}
          >
            <tab.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="break-words">{tab.label}</span>
          </button>
        ))}
      </motion.div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
        >
          {activeTab === 'dashboard' && <DashboardTab stats={stats} />}
          {activeTab === 'list' && (
            <ListTab
              staffList={staffList} search={search} setSearch={(v) => { setSearch(v); setPage(1); }}
              roleFilter={roleFilter} setRoleFilter={(v) => { setRoleFilter(v); setPage(1); }}
              statusFilter={statusFilter} setStatusFilter={(v) => { setStatusFilter(v); setPage(1); }}
              page={page} setPage={setPage} totalPages={totalPages}
              limit={limit} setLimit={(v) => { setLimit(v); setPage(1); }} totalRecords={totalRecords}
              onView={s => { setSelectedStaff(s); setShowModal('view'); }}
              onEdit={s => { setSelectedStaff(s); setEditForm({ name: s.name, email: s.email, phone: s.phone, role: s.role, status: s.status, branchId: s.branch || 'main' }); setShowModal('edit'); }}
              onAccess={setAccessOf} nameOf={several ? nameOf : null}
              onDelete={s => { setSelectedStaff(s); setShowModal('delete'); }}
              fetchAllStaff={fetchAllStaff} isOwner={isOwner} onInvite={handleInvite} busy={actionBusy}
            />
          )}
          {activeTab === 'add' && <AddStaffTab isOwner={isOwner} branches={isOwner && several ? branches : []} onSuccess={() => { fetchStaff(); fetchStats(); setActiveTab('list'); }} />}
        </motion.div>
      </AnimatePresence>

      {/* ═══ MODALS ═══ */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
            onClick={() => setShowModal(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-label={showModal === 'delete' ? 'Remove staff member' : showModal === 'edit' ? 'Edit staff' : 'Staff profile'}
              className="glass rounded-2xl border border-white/10 p-5 sm:p-6 w-[min(28rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              {/* View Modal */}
              {showModal === 'view' && selectedStaff && (
                <>
                  <div className="flex items-center justify-between gap-3 mb-6 sticky top-0 bg-charcoal z-20 py-4 -mt-5 sm:-mt-6 -mx-5 sm:-mx-6 px-5 sm:px-6 border-b border-white/5 rounded-t-2xl">
                    <h3 className="text-xl font-serif font-bold text-gold">Staff Profile</h3>
                    <button type="button" onClick={() => setShowModal(null)} aria-label="Close" className="btn-close-gold"><X className="w-5 h-5" aria-hidden="true" /></button>
                  </div>
                  <div className="space-y-4">
                    <div className="flex items-center gap-4 mb-6">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-full bg-gold/10 border-2 border-gold/30 flex items-center justify-center text-2xl font-serif font-bold text-gold italic">
                        {selectedStaff.name?.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-lg font-bold text-soft-white break-words">{selectedStaff.name}</h4>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${selectedStaff.status === 'Active' ? 'bg-emerald-500/10 text-emerald-400' : selectedStaff.status === 'On Leave' ? 'bg-yellow-500/10 text-yellow-400' : 'bg-red-500/10 text-red-400'}`}>
                          {selectedStaff.status}
                        </span>
                      </div>
                    </div>
                    <InfoRow icon={Briefcase} label="Role" value={selectedStaff.role} />
                    <InfoRow icon={Mail} label="Email" value={selectedStaff.email} />
                    <InfoRow icon={Phone} label="Phone" value={selectedStaff.phone} />
                    <InfoRow icon={ShieldCheck} label="Sign-in" value={LOGIN_TEXT[selectedStaff.login]} />
                    {several && <InfoRow icon={Building2} label="Branch" value={nameOf(selectedStaff.branch)} />}
                    <InfoRow icon={Calendar} label="Joined" value={new Date(selectedStaff.joiningDate).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' })} />
                  </div>
                </>
              )}

              {/* Edit Modal */}
              {showModal === 'edit' && selectedStaff && (
                <>
                  <div className="flex items-center justify-between gap-3 mb-6 sticky top-0 bg-charcoal z-20 py-4 -mt-5 sm:-mt-6 -mx-5 sm:-mx-6 px-5 sm:px-6 border-b border-white/5 rounded-t-2xl">
                    <h3 className="text-xl font-serif font-bold text-gold">Edit Staff</h3>
                    <button type="button" onClick={() => setShowModal(null)} aria-label="Close" className="btn-close-gold"><X className="w-5 h-5" aria-hidden="true" /></button>
                  </div>
                  <div className="space-y-4">
                    <FormField label="Name" value={editForm.name} onChange={v => setEditForm(p => ({ ...p, name: v }))} placeholder="Full name" />
                    <FormField label="Email" value={editForm.email} onChange={v => setEditForm(p => ({ ...p, email: v }))} placeholder="email@example.com" type="email" />
                    <FormField label="Phone" value={editForm.phone} onChange={v => setEditForm(p => ({ ...p, phone: v }))} placeholder="03XX-XXXXXXX" />
                    <SelectField label="Role" value={editForm.role} onChange={v => setEditForm(p => ({ ...p, role: v }))} options={ROLES} icon={Briefcase} />
                    <SelectField label="Status" value={editForm.status} onChange={v => setEditForm(p => ({ ...p, status: v }))} options={STATUSES} icon={Activity} />
                    {several && <BranchSelect branches={branches} value={editForm.branchId} onChange={v => setEditForm(p => ({ ...p, branchId: v }))} />}
                    <button type="button" onClick={handleEdit} disabled={actionBusy} className="btn-gold sticky bottom-0 z-20 min-h-[44px] mt-4 -mx-5 sm:-mx-6 px-5 py-3 flex items-center justify-center gap-2 shadow-[0_-12px_24px_rgba(0,0,0,0.45)]">
                      <Save className="w-4 h-4" aria-hidden="true" /> {actionBusy ? 'SAVING…' : 'UPDATE'}
                    </button>
                  </div>
                </>
              )}

              {/* Delete Modal */}
              {showModal === 'delete' && selectedStaff && (
                <>
                  <div className="text-center py-4">
                    <div className="w-16 h-16 rounded-full bg-crimson/10 border-2 border-crimson/30 flex items-center justify-center mx-auto mb-4">
                      <AlertTriangle className="w-8 h-8 text-crimson" />
                    </div>
                    <h3 className="text-xl font-serif font-bold text-soft-white mb-2">Remove Staff Member?</h3>
                    <p className="text-soft-white/50 text-sm mb-6 break-words">Are you sure you want to remove <strong className="text-soft-white break-words">{selectedStaff.name}</strong>? This action can be undone by contacting support.</p>
                    <div className="flex flex-col-reverse min-[400px]:flex-row gap-3">
                      <button type="button" onClick={() => setShowModal(null)} disabled={actionBusy} className="dx-btn-ghost flex-1 disabled:opacity-50">Cancel</button>
                      <button type="button" onClick={handleDelete} disabled={actionBusy} className="dx-btn-danger flex-1">{actionBusy ? 'Removing…' : 'Remove'}</button>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {accessOf && <AccessDialog staff={accessOf} onClose={() => setAccessOf(null)} />}
    </motion.div>
  );
};

// ═══════════════════════════════════════════
// SHARED UI COMPONENTS
// ═══════════════════════════════════════════
const InfoRow = ({ icon: Icon, label, value }) => (
  <div className="flex items-center gap-3 py-2 border-b border-white/5">
    <Icon className="w-4 h-4 shrink-0 text-gold/60" />
    <span className="text-soft-white/50 text-sm w-20 sm:w-28 shrink-0">{label}</span>
    <span className="text-soft-white font-semibold text-sm min-w-0 break-words [overflow-wrap:anywhere]">{value}</span>
  </div>
);

const FormField = ({ label, value, onChange, placeholder, type = 'text', error, hint }) => {
  const id = useId();
  return (
  <div>
    <label htmlFor={id} className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">{label}</label>
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      type={type}
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full bg-charcoal border ${error ? 'border-crimson/50' : 'border-white/10'} rounded-xl px-5 py-4 text-soft-white placeholder-soft-white/20 focus:outline-none focus:border-gold/40 transition-colors text-base appearance-none`}
      style={{ colorScheme: 'inherit' }}
    />
    {error && <p id={`${id}-error`} role="alert" className="text-error text-sm mt-1.5 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" aria-hidden="true" />{error}</p>}
    {hint && !error && <p id={`${id}-hint`} className="text-muted text-[11px] mt-1.5">{hint}</p>}
  </div>
  );
};

const SelectField = ({ label, value, onChange, options, error, icon: Icon }) => {
  const id = useId();
  return (
  <div>
    <label htmlFor={id} className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">{label}</label>
    <div className="relative group">
      {Icon && (
        <div className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gold/60 group-focus-within:text-gold transition-colors z-10 pointer-events-none">
          <Icon className="w-full h-full" />
        </div>
      )}
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        className={`w-full bg-charcoal border ${error ? 'border-crimson/50' : 'border-white/10'} rounded-xl ${Icon ? 'pl-12' : 'px-5'} pr-10 py-4 text-white focus:outline-none focus:border-gold/40 transition-all text-base appearance-none cursor-pointer hover:border-white/20`}
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%23D4AF37' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 16px center',
          WebkitAppearance: 'none'
        }}
      >
        <option value="" className="bg-black text-white">Select {label}</option>
        {options.map(opt => <option key={opt} value={opt} className="bg-black text-white">{opt}</option>)}
      </select>
    </div>
    {error && <p id={`${id}-error`} role="alert" className="text-error text-sm mt-1.5 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" aria-hidden="true" />{error}</p>}
  </div>
  );
};

const BranchSelect = ({ branches, value, onChange }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="dx-label">Branch</label>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} className="dx-input">
        {branches.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
      </select>
    </div>
  );
};

const StatusBadge = ({ status }) => {
  const colors = {
    Active: 'dx-badge-success',
    Inactive: 'dx-badge-error',
    'On Leave': 'dx-badge-warning',
    Paid: 'dx-badge-success',
    Pending: 'dx-badge-warning',
  };
  return (
    <span className={`dx-badge ${colors[status] || ''}`}>
      {status}
    </span>
  );
};

// ═══════════════════════════════════════════
// TAB 1: DASHBOARD
// ═══════════════════════════════════════════
const DashboardTab = ({ stats }) => {
  if (!stats) return <p className="text-soft-white/40 text-center py-20">No data available</p>;

  const cards = [
    { title: 'Total Staff', value: stats.totalStaff, icon: Users, color: 'text-blue-400' },
    { title: 'Active Staff', value: stats.activeStaff, icon: CheckCircle, color: 'text-emerald-400' },
    { title: 'Absent Today', value: stats.absentToday, icon: XCircle, color: 'text-red-400' },
    { title: 'On Leave', value: stats.onLeave, icon: CalendarCheck, color: 'text-yellow-400' },
  ];

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card, idx) => (
          <motion.div key={idx} variants={itemVariants}
            className="glass p-4 sm:p-5 rounded-2xl border border-white/5 hover:border-gold/20 transition-all duration-500 group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-soft-white/40 text-[10px] font-bold uppercase tracking-wider sm:tracking-widest min-w-0 break-words">{card.title}</span>
              <card.icon className={`w-5 h-5 shrink-0 ${card.color} opacity-60 group-hover:scale-110 transition-transform`} />
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-soft-white break-words">{card.value}</h3>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Role Distribution */}
        <motion.div variants={itemVariants} className="bg-[#1A1A1A] p-4 sm:p-6 rounded-[2rem] border border-white/5 shadow-2xl min-w-0 overflow-hidden">
          <h3 className="text-lg font-serif font-bold text-gold mb-4 flex items-center gap-2">
            <div className="w-1 h-5 bg-gold rounded-full" /> Role Distribution
          </h3>
          {stats.roleDistribution?.length > 0 ? (
            <div className="h-[240px] sm:h-[250px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                <Pie data={stats.roleDistribution} dataKey="count" nameKey="_id" cx="50%" cy="46%" outerRadius="68%" innerRadius="40%" paddingAngle={3} strokeWidth={0}>
                  {stats.roleDistribution.map((_, idx) => <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid rgba(212,175,55,0.35)', borderRadius: '12px', color: 'var(--color-soft-white)', fontSize: '13px' }} />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--color-soft-white)', paddingTop: '8px' }} />
              </PieChart>
            </ResponsiveContainer>
            </div>
          ) : <p className="dx-empty">No staff data yet. Staff you add will appear here.</p>}
        </motion.div>

        {/* Attendance Overview */}
        <motion.div variants={itemVariants} className="bg-[#1A1A1A] p-4 sm:p-6 rounded-[2rem] border border-white/5 shadow-2xl min-w-0 overflow-hidden">
          <h3 className="text-lg font-serif font-bold text-gold mb-4 flex items-center gap-2">
            <div className="w-1 h-5 bg-gold rounded-full" /> Attendance This Week
          </h3>
          {stats.attendanceOverview?.length > 0 ? (
            <div className="h-[240px] sm:h-[250px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.attendanceOverview} barGap={2} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <XAxis dataKey="day" interval={0} tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis width={32} tick={{ fill: '#888', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: 'var(--color-surface)', border: '1px solid rgba(212,175,55,0.35)', borderRadius: '12px', color: 'var(--color-soft-white)', fontSize: '13px' }} />
                <Bar dataKey="present" fill="#10b981" radius={[4, 4, 0, 0]} name="Present" />
                <Bar dataKey="late" fill="#f59e0b" radius={[4, 4, 0, 0]} name="Late" />
                <Bar dataKey="absent" fill="#ef4444" radius={[4, 4, 0, 0]} name="Absent" />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              </BarChart>
            </ResponsiveContainer>
            </div>
          ) : <p className="dx-empty">No attendance data yet. Attendance will appear here once staff clock in.</p>}
        </motion.div>
      </div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════
// TAB 2: STAFF LIST
// ═══════════════════════════════════════════
const ListTab = ({ staffList, search, setSearch, roleFilter, setRoleFilter, statusFilter, setStatusFilter, page, setPage, totalPages, limit, setLimit, totalRecords, onView, onEdit, onAccess, nameOf, onDelete, fetchAllStaff, isOwner, onInvite, busy }) => {
  const [exporting, setExporting] = useState(false);

  const handleExport = async (type) => {
    setExporting(true);
    const allStaff = await fetchAllStaff();

    // Apply current filters to the exported data
    const filtered = allStaff.filter(s => {
      const matchSearch = !search ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.email.toLowerCase().includes(search.toLowerCase()) ||
        s.phone.includes(search);
      const matchRole = roleFilter === 'All' || s.role === roleFilter;
      const matchStatus = statusFilter === 'All' || s.status === statusFilter;
      return matchSearch && matchRole && matchStatus;
    });

    if (type === 'pdf') {
      exportToPDF({
        filename: `Staff_List_${new Date().toISOString().split('T')[0]}`,
        title: 'Staff Directory Report',
        subtitle: `Filtered by: Role(${roleFilter}), Status(${statusFilter}), Search("${search || 'None'}")`,
        columns: ['Name', 'Email', 'Role', 'Status', 'Joined'],
        data: filtered.map(s => [
          s.name,
          s.email,
          s.role,
          s.status,
          new Date(s.joiningDate).toLocaleDateString()
        ])
      });
    } else {
      exportToExcel({
        filename: `Staff_List_${new Date().toISOString().split('T')[0]}`,
        sheetName: 'Staff',
        data: filtered.map(s => ({
          Name: s.name,
          Email: s.email,
          Phone: s.phone,
          Role: s.role,
          Status: s.status,
          Joined: new Date(s.joiningDate).toLocaleDateString()
        }))
      });
    }
    setExporting(false);
  };

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-4">
      <motion.div variants={itemVariants} className="flex flex-wrap gap-3 items-end">
        <div className="relative flex-1 basis-full sm:basis-auto min-w-0 lg:max-w-xl group">
          <div className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gold/50 group-focus-within:text-gold transition-colors z-10">
            <Search className="w-full h-full" />
          </div>
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email, or phone..."
            className="w-full bg-charcoal border border-white/10 rounded-xl pl-12 pr-4 py-4 text-white placeholder-soft-white/20 focus:outline-none focus:border-gold/40 focus:ring-4 focus:ring-gold/5 transition-all text-base shadow-lg"
          />
        </div>

        <div className="relative group flex-1 basis-[calc(50%-0.375rem)] min-w-0 sm:flex-none sm:min-w-[150px]">
          <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gold/60 group-focus-within:text-gold transition-colors z-10 pointer-events-none" />
          <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}
            className="w-full bg-charcoal border border-white/10 rounded-xl pl-11 pr-10 py-4 text-white text-base font-bold focus:outline-none focus:border-gold/40 hover:border-white/20 transition-all cursor-pointer appearance-none"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%23D4AF37' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 12px center',
              WebkitAppearance: 'none'
            }}
          >
            <option value="All" className="bg-black text-white">All Roles</option>
            {ROLES.map(r => <option key={r} value={r} className="bg-black text-white">{r}</option>)}
          </select>
        </div>

        <div className="relative group flex-1 basis-[calc(50%-0.375rem)] min-w-0 sm:flex-none sm:min-w-[150px]">
          <Briefcase className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gold/60 group-focus-within:text-gold transition-colors z-10 pointer-events-none" />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="w-full bg-charcoal border border-white/10 rounded-xl pl-11 pr-10 py-4 text-white text-base font-bold focus:outline-none focus:border-gold/40 hover:border-white/20 transition-all cursor-pointer appearance-none"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%23D4AF37' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 12px center',
              WebkitAppearance: 'none'
            }}
          >
            <option value="All" className="bg-black text-white">All Status</option>
            {STATUSES.map(s => <option key={s} value={s} className="bg-black text-white">{s}</option>)}
          </select>
        </div>

        <div className="flex gap-2 w-full sm:w-auto">
          <button
            onClick={() => handleExport('pdf')}
            disabled={exporting}
            className="flex flex-1 sm:flex-none items-center justify-center gap-2 min-h-[44px] px-4 sm:px-6 py-4 bg-crimson/10 border border-crimson/20 text-crimson rounded-xl text-xs font-bold hover:bg-crimson/20 transition-all shadow-lg disabled:opacity-50"
          >
            <Download className={`w-4 h-4 ${exporting ? 'animate-pulse' : ''}`} /> PDF
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={exporting}
            className="flex flex-1 sm:flex-none items-center justify-center gap-2 min-h-[44px] px-4 sm:px-6 py-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl text-xs font-bold hover:bg-emerald-500/20 transition-all shadow-lg disabled:opacity-50"
          >
            <FileText className={`w-4 h-4 ${exporting ? 'animate-pulse' : ''}`} /> EXCEL
          </button>
        </div>
      </motion.div>

      {/* Table */}
      <motion.div variants={itemVariants} className="glass rounded-2xl border border-white/5 overflow-hidden shadow-2xl">
        <div className="dx-table-wrap">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-white/5 bg-[#1A1A1A]">
                <th className="text-left py-4 sm:py-6 px-4 sm:px-6 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold rounded-tl-2xl">Name</th>
                <th className="text-left py-4 sm:py-6 px-4 sm:px-6 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold">Role</th>
                <th className="text-left py-4 sm:py-6 px-4 sm:px-6 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold">Status</th>
                <th className="text-left py-4 sm:py-6 px-4 sm:px-6 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold">Sign-in</th>
                <th className="text-right py-4 sm:py-6 px-4 sm:px-6 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold rounded-tr-2xl">Actions</th>
              </tr>
            </thead>
            <tbody>
              {staffList.length === 0 ? (
                <tr><td colSpan={5} className="dx-empty">No staff found. Try a different search or filter.</td></tr>
              ) : (
                staffList.map(s => (
                  <tr key={s._id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors group">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 shrink-0 rounded-full bg-gold/10 border border-gold/20 flex items-center justify-center text-xs font-bold text-gold font-serif italic">
                          {s.name?.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-soft-white group-hover:text-gold transition-colors break-words">{s.name}</p>
                          <p className="text-xs text-muted break-all">{s.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 sm:px-5 text-soft-white/70 break-words">{s.role}{nameOf && <span className="block text-xs text-muted">{nameOf(s.branch)}</span>}</td>
                    <td className="py-4 px-5"><StatusBadge status={s.status} /></td>
                    <td className="py-4 px-4 sm:px-5 text-soft-white/70 font-semibold whitespace-nowrap">{LOGIN_TEXT[s.login]}</td>
                    <td className="py-4 px-5">
                      <div className="flex items-center justify-end gap-1">
                        {s.login !== 'active' && s.status !== 'Inactive' && (isOwner || !['Manager', 'Admin'].includes(s.role)) && (
                          <button type="button" disabled={busy} onClick={() => onInvite(s)} className="dx-btn-ghost text-xs whitespace-nowrap">{s.login === 'invited' ? 'Invite again' : 'Invite'}</button>
                        )}
                        <button type="button" onClick={() => onView(s)} aria-label={`View profile of ${s.name}`} className="dx-touch inline-flex items-center justify-center p-2 hover:bg-white/5 rounded-lg transition-colors" title="View Profile"><Eye className="w-4 h-4 text-soft-white/40 hover:text-gold" aria-hidden="true" /></button>
                        {isOwner && s.login === 'active' && <button type="button" onClick={() => onAccess(s)} aria-label={`Access of ${s.name}`} className="dx-touch inline-flex items-center justify-center p-2 hover:bg-white/5 rounded-lg transition-colors" title="Access"><ShieldCheck className="w-4 h-4 text-soft-white/40 hover:text-gold" aria-hidden="true" /></button>}
                        {isOwner && <button type="button" onClick={() => onEdit(s)} aria-label={`Edit ${s.name}`} className="dx-touch inline-flex items-center justify-center p-2 hover:bg-white/5 rounded-lg transition-colors" title="Edit"><Edit3 className="w-4 h-4 text-soft-white/40 hover:text-info" aria-hidden="true" /></button>}
                        {isOwner && <button type="button" onClick={() => onDelete(s)} aria-label={`Remove ${s.name}`} className="dx-touch inline-flex items-center justify-center p-2 hover:bg-white/5 rounded-lg transition-colors" title="Remove"><Trash2 className="w-4 h-4 text-soft-white/40 hover:text-crimson" aria-hidden="true" /></button>}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center sm:justify-between px-4 sm:px-6 py-4 border-t border-white/5 gap-4 bg-[#1A1A1A]">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest">Show</span>
            <div className="relative group">
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gold/60 pointer-events-none" />
              <select 
                value={limit} 
                onChange={e => setLimit(Number(e.target.value))}
                className="bg-charcoal border border-white/10 rounded-lg pl-3 pr-8 py-1.5 min-h-[44px] text-xs font-bold text-white focus:outline-none focus:border-gold/40 hover:border-white/20 transition-all cursor-pointer appearance-none"
              >
                {[5, 10, 25, 50].map(size => (
                  <option key={size} value={size} className="bg-black text-white">{size}</option>
                ))}
              </select>
            </div>
            <span className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest">entries</span>
          </div>
          
          <div className="text-[11px] font-bold text-soft-white/40 uppercase tracking-widest text-center break-words">
            Showing {totalRecords === 0 ? 0 : Math.min((page - 1) * limit + 1, totalRecords)}–{Math.min(page * limit, totalRecords)} of <span className="text-white">{totalRecords}</span> entries
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1">
            <button 
              disabled={page <= 1} 
              onClick={() => setPage(p => p - 1)}
              className="flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg border border-white/10 text-[11px] font-bold uppercase tracking-wider text-soft-white/70 hover:bg-white/5 disabled:opacity-20 disabled:hover:bg-transparent transition-all"
            >
              Prev
            </button>
            
            <div className="flex flex-wrap items-center justify-center px-1 sm:px-2 gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => {
                if (
                  pageNum === 1 || 
                  pageNum === totalPages || 
                  (pageNum >= page - 1 && pageNum <= page + 1)
                ) {
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-xs font-bold transition-all ${
                        pageNum === page 
                          ? 'bg-gold text-charcoal' 
                          : 'text-soft-white/60 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                } else if (
                  pageNum === page - 2 || 
                  pageNum === page + 2
                ) {
                  return <span key={pageNum} className="text-soft-white/30 text-xs px-1">...</span>;
                }
                return null;
              })}
            </div>

            <button 
              disabled={page >= totalPages} 
              onClick={() => setPage(p => p + 1)}
              className="flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg border border-white/10 text-[11px] font-bold uppercase tracking-wider text-soft-white/70 hover:bg-white/5 disabled:opacity-20 disabled:hover:bg-transparent transition-all"
            >
              Next
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

// ═══════════════════════════════════════════
// TAB 3: ADD STAFF
// ═══════════════════════════════════════════
const AddStaffTab = ({ onSuccess, isOwner, branches }) => {
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: '', salary: '', branchId: 'main', joiningDate: '', status: 'Active' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Name is required';
    if (!form.email.trim()) e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(form.email)) e.email = 'Invalid email format';
    if (!form.phone.trim()) e.phone = 'Phone is required';
    if (!form.role) e.role = 'Please select a role';
    if (form.salary && !(Number(form.salary) > 0)) e.salary = 'Enter a valid salary amount';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      const { data } = await api.post('/staff', {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        role: form.role,
        ...(isOwner && form.salary && { salary: Number(form.salary) }),
        ...(branches.length > 0 && { branchId: form.branchId }),
        status: form.status,
        joiningDate: form.joiningDate || new Date().toISOString()
      });
      
      if (data.requiresOnboarding) {
        toast(data.message, { duration: 6000 });
      } else {
        toast.success(data.message);
      }
      onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add staff member');
    } finally {
      setSubmitting(false);
    }
  };

  const isValid = form.name && form.email && form.phone && form.role;

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="max-w-xl mx-auto">
      <motion.div variants={itemVariants} className="bg-[#1A1A1A] rounded-[2rem] border border-white/5 p-5 sm:p-8 md:p-10 shadow-2xl transition-all duration-500 hover:border-gold/10">
        <h3 className="text-xl sm:text-2xl font-serif font-black text-gold mb-6 sm:mb-8 flex items-center gap-3 break-words">
          <div className="w-1.5 h-7 bg-gold rounded-full" /> Add Professional Staff Member
        </h3>

        {/* Personal Info */}
        <div className="mb-6">
          <p className="text-[10px] font-bold uppercase tracking-widest text-soft-white/30 mb-4">Personal Information</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Full Name" value={form.name} onChange={v => setForm(p => ({ ...p, name: v }))} placeholder="e.g. Ahmad Khan" error={errors.name} />
            <FormField label="Email" value={form.email} onChange={v => setForm(p => ({ ...p, email: v }))} placeholder="e.g. ahmad@ak7rest.com" type="email" error={errors.email} />
            <FormField label="Phone" value={form.phone} onChange={v => setForm(p => ({ ...p, phone: v }))} placeholder="e.g. 0300-1234567" error={errors.phone} />
            <FormField label="Joining Date" value={form.joiningDate} onChange={v => setForm(p => ({ ...p, joiningDate: v }))} type="date" hint="Leave empty for today" />
          </div>
        </div>

        {/* Employment Details */}
        <div className="mb-6">
          <p className="text-[10px] font-bold uppercase tracking-widest text-soft-white/30 mb-4">Employment Details</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SelectField label="Role" value={form.role} onChange={v => setForm(p => ({ ...p, role: v }))} options={isOwner ? ROLES : ROLES.filter(r => !['Manager', 'Admin'].includes(r))} error={errors.role} icon={Briefcase} />
            {isOwner && <FormField label="Monthly Salary (Rs.)" value={form.salary} onChange={v => setForm(p => ({ ...p, salary: v }))} placeholder="e.g. 25000" type="number" error={errors.salary} hint="Optional. You can set pay by day or hour under Pay." />}
            {branches.length > 0 && <BranchSelect branches={branches} value={form.branchId} onChange={v => setForm(p => ({ ...p, branchId: v }))} />}
            {isOwner && <SelectField label="Status" value={form.status} onChange={v => setForm(p => ({ ...p, status: v }))} options={STATUSES} icon={Activity} />}
          </div>
        </div>

        {/* Submit */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={handleSubmit}
            disabled={!isValid || submitting}
            className="btn-gold flex-1 min-h-[44px] px-4 py-4 sm:py-5 text-base sm:text-lg flex items-center justify-center gap-3 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 shadow-[0_4px_20px_rgba(212,175,55,0.2)]"
          >
            {submitting ? <RefreshCw className="w-5 h-5 animate-spin" /> : <UserPlus className="w-6 h-6" />}
            {submitting ? 'Processing...' : 'Add New Staff Member'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default StaffManagement;
