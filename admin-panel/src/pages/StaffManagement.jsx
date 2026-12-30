import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { socket } from '../services/api';
import AccessDialog from '../components/AccessDialog';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import Pager from '../components/Pager';
import { Card, Donut, Field, Kpi, Pairs, Rows } from '../components/ui';
import { Loading, LoadError } from '../components/stock/parts';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { exportToExcel, exportToPDF } from '../services/exportService';

const ROLES = ['Chef', 'Rider', 'Waiter', 'Manager', 'Cashier', 'Admin'];
const STATUSES = ['Active', 'Inactive', 'On Leave'];
const STATUS = { Active: ['Active', 'dx-badge-success'], Inactive: ['Not working', 'dx-badge-error'], 'On Leave': ['On leave', 'dx-badge-warning'] };
const LOGIN = { active: ['Can sign in', 'dx-badge-success'], invited: ['Invited', 'dx-badge-info'], none: ['No sign-in', ''] };
const COLOURS = ['var(--viz-1)', 'var(--color-gold)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)', 'var(--color-edge)'];
const day = (date, month = 'long') => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric' });

const Badge = ({ of: [text, tone] }) => <span className={`dx-badge ${tone}`}>{text}</span>;
const Choice = ({ id, label, value, onChange, options, error, empty }) => (
  <div>
    <label htmlFor={id} className="dx-label">{label}</label>
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-text` : undefined} className="dx-input">
      {empty && <option value="">{empty}</option>}
      {options.map((o) => { const [key, text] = Array.isArray(o) ? o : [o, o]; return <option key={key} value={key}>{text}</option>; })}
    </select>
    {error && <p id={`${id}-text`} className="text-sm text-danger mt-2">{error}</p>}
  </div>
);

const NEW = { name: '', email: '', phone: '', role: '', salary: '', branchId: 'main', joiningDate: '', status: 'Active' };

/** Add someone, or change what is known about them. */
const StaffForm = ({ member, isOwner, branches, busy, onSave }) => {
  const [form, setForm] = useState(member ? { name: member.name, email: member.email, phone: member.phone, role: member.role, status: member.status, branchId: member.branch || 'main' } : NEW);
  const [errors, setErrors] = useState({});
  const set = (key) => (value) => { setForm({ ...form, [key]: value }); setErrors({ ...errors, [key]: '' }); };
  const input = (key, label, props) => <Field label={label} value={form[key]} error={errors[key]} onChange={(e) => set(key)(e.target.value)} {...props} />;
  const submit = (event) => {
    event.preventDefault();
    const wrong = {
      ...(!form.name.trim() && { name: 'Enter the name.' }),
      ...(!/^\S+@\S+\.\S+$/.test(form.email.trim()) && { email: 'Enter a full email address, such as sana@example.com.' }),
      ...(!form.phone.trim() && { phone: 'Enter the phone number.' }),
      ...(!form.role && { role: 'Choose a role.' }),
      ...(form.salary && !(Number(form.salary) > 0) && { salary: 'Enter an amount above 0, or leave it empty.' }),
    };
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    const { salary, joiningDate, branchId, ...rest } = form;
    onSave({
      ...rest, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(),
      ...(branches.length > 0 && { branchId }),
      ...(!member && { joiningDate: joiningDate || new Date().toISOString(), ...(isOwner && salary && { salary: Number(salary) }) }),
    });
  };
  return (
    <form onSubmit={submit} noValidate className="grid sm:grid-cols-2 gap-4 items-start">
      {input('name', 'Full name', { 'data-autofocus': true, autoComplete: 'off', maxLength: 100 })}
      {input('phone', 'Phone', { type: 'tel', autoComplete: 'off', placeholder: '0300 1234567' })}
      {input('email', 'Email', { type: 'email', autoComplete: 'off', hint: member ? undefined : 'The invitation to sign in goes here.', className: 'sm:col-span-2' })}
      <Choice id="staff-role" label="Role" value={form.role} onChange={set('role')} error={errors.role} empty={!member && 'Choose'} options={isOwner ? ROLES : ROLES.filter((r) => !['Manager', 'Admin'].includes(r))} />
      {isOwner && <Choice id="staff-status" label="Status" value={form.status} onChange={set('status')} options={STATUSES.map((s) => [s, STATUS[s][0]])} />}
      {branches.length > 0 && <Choice id="staff-branch" label="Branch" value={form.branchId} onChange={set('branchId')} options={branches.map((b) => [b._id, b.name])} />}
      {!member && input('joiningDate', 'First day', { type: 'date', hint: 'Leave empty for today.' })}
      {!member && isOwner && input('salary', 'Monthly pay (Rs., optional)', { type: 'number', min: 0, inputMode: 'decimal', hint: 'You can set pay by day or hour under Pay.' })}
      <button type="submit" disabled={busy} className="dx-btn-primary sm:col-span-2">{busy ? 'Saving…' : member ? 'Save' : 'Add staff'}</button>
    </form>
  );
};

/** Who came this week, day by day. The words below each bar say the same. */
const Attendance = ({ days }) => {
  const most = Math.max(1, ...days.map((d) => d.present + d.late + d.absent));
  return (
    <Card title="Attendance of the last 7 days">
      <ul className="flex items-end gap-2 sm:gap-4">
        {days.map((d, i) => (
          <li key={i} className="flex-1 min-w-0 text-center">
            <span aria-hidden="true" className="flex flex-col justify-end h-32 max-w-14 mx-auto gap-0.5">
              {[[d.absent, 'bg-danger'], [d.late, 'bg-gold'], [d.present, 'bg-ok']].map(([n, colour]) => n > 0 && <span key={colour} className={`block rounded-md ${colour}`} style={{ height: `${(n / most) * 100}%` }} />)}
            </span>
            <span className="block text-[13px] text-soft mt-2">{d.day}</span>
            <span className="sr-only">{d.present} on time, {d.late} late, {d.absent} absent</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">{[['On time', 'bg-ok'], ['Late', 'bg-gold'], ['Absent', 'bg-danger']].map(([name, colour]) => <span key={name} className="inline-flex items-center gap-2"><span aria-hidden="true" className={`w-3 h-3 rounded-sm ${colour}`} />{name}</span>)}</p>
    </Card>
  );
};

/** Everyone who works here: who they are, whether they can sign in, what they may do. */
const StaffManagement = () => {
  const { can } = useAuth();
  const isOwner = can('owner');
  const { branches, several, nameOf } = useBranches();
  const [typed, setTyped] = useState('');
  const [filter, setFilter] = useState({ search: '', role: '', status: '', page: 1 });
  const query = (extra) => new URLSearchParams(Object.entries({ ...filter, ...extra }).filter(([, v]) => v));
  const { data, error, load } = useLoad(`/staff?${query({ limit: 25 })}`, 'The staff could not be loaded.');
  const { data: stats, load: loadStats } = useLoad(isOwner ? '/staff/dashboard/stats' : null);
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { kind: 'add' | 'view' | 'edit' | 'remove' | 'access', member }
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setFilter((old) => (old.search === typed.trim() ? old : { ...old, search: typed.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const reload = useCallback(() => { load(); loadStats(); }, [load, loadStats]);
  useEffect(() => {
    const events = ['staffUpdate', 'staffAttendanceUpdate', 'staffStatusChange'];
    events.forEach((name) => socket.on(name, reload));
    return () => events.forEach((name) => socket.off(name, reload));
  }, [reload]);

  const close = () => setOpen(null);
  const saved = () => { close(); reload(); };
  const change = (key) => (e) => setFilter({ ...filter, [key]: e.target.value, page: 1 });
  const invite = (member) => save(() => api.post(`/staff/${member._id}/invite`), '', ({ data: sent }) => { if (sent.emailSent) toast.success(`Invitation sent to ${member.email}`); else toast.error(sent.message); load(); });
  const add = (body) => save(() => api.post('/staff', body), '', ({ data: made }) => { if (made.requiresOnboarding) toast(made.message, { duration: 6000 }); else toast.success(made.message); saved(); });

  const exportAll = async (kind) => {
    setExporting(true);
    try {
      // All pages of what is filtered now.
      const staff = [];
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const { data: part } = await api.get(`/staff?${query({ page, limit: 500 })}`);
        staff.push(...part.staff);
        pages = part.pages;
      }
      const filename = `Staff_List_${new Date().toISOString().split('T')[0]}`;
      const joined = (s) => new Date(s.joiningDate).toLocaleDateString();
      if (kind === 'pdf') {
        const about = [filter.role, filter.status && STATUS[filter.status][0], filter.search && `“${filter.search}”`].filter(Boolean).join(', ');
        await exportToPDF({ filename, title: 'Staff', subtitle: about ? `Only: ${about}` : 'Everyone', columns: ['Name', 'Email', 'Role', 'Status', 'Joined'], data: staff.map((s) => [s.name, s.email, s.role, s.status, joined(s)]) });
      } else {
        await exportToExcel({ filename, sheetName: 'Staff', data: staff.map((s) => ({ Name: s.name, Email: s.email, Phone: s.phone, Role: s.role, Status: s.status, Joined: joined(s) })) });
      }
    } catch {
      toast.error('The file could not be made. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const mayInvite = (s) => s.login !== 'active' && s.status !== 'Inactive' && (isOwner || !['Manager', 'Admin'].includes(s.role));
  const row = (s) => ({
    key: s._id, label: s.name, faded: s.status === 'Inactive',
    cells: [
      <button type="button" onClick={() => setOpen({ kind: 'view', member: s })} aria-label={`View profile of ${s.name}`} className="min-h-11 font-semibold text-left dx-break underline-offset-4 hover:underline">{s.name}</button>,
      s.role, ...(several ? [nameOf(s.branch)] : []), s.phone, <Badge of={STATUS[s.status] || [s.status, '']} />, <Badge of={LOGIN[s.login]} />,
      <>
        {mayInvite(s) && <button type="button" disabled={busy} onClick={() => invite(s)} aria-label={`${s.login === 'invited' ? 'Invite again' : 'Invite'}: ${s.name}`} className="dx-btn-ghost dx-small">{s.login === 'invited' ? 'Invite again' : 'Invite'}</button>}
        {isOwner && s.login === 'active' && <button type="button" onClick={() => setOpen({ kind: 'access', member: s })} aria-label={`Access of ${s.name}`} className="dx-btn-ghost dx-small">Access</button>}
        {isOwner && <button type="button" onClick={() => setOpen({ kind: 'edit', member: s })} aria-label={`Edit ${s.name}`} className="dx-btn-ghost dx-small">Edit</button>}
      </>,
    ],
  });
  const member = open?.member;
  const form = { isOwner, branches: isOwner && several ? branches : [], busy };

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Staff" actions={<>
        <button type="button" disabled={exporting} onClick={() => exportAll('pdf')} className="dx-btn-ghost"><Download className="w-4 h-4" aria-hidden="true" />PDF</button>
        <button type="button" disabled={exporting} onClick={() => exportAll('excel')} className="dx-btn-ghost"><Download className="w-4 h-4" aria-hidden="true" />Excel</button>
        <button type="button" onClick={() => setOpen({ kind: 'add' })} className="dx-btn-primary"><Plus className="w-4 h-4" aria-hidden="true" />Add staff</button>
      </>}>{stats ? `${stats.totalStaff} ${stats.totalStaff === 1 ? 'person' : 'people'} · ${stats.presentToday} came today` : 'Who works here, and who can sign in.'}</PageTitle>
      {stats && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
          <Kpi label="Came today" value={stats.presentToday} note={`of ${stats.totalStaff}`} />
          <Kpi label="Absent today" value={stats.absentToday} note="planned, but not here" tone={stats.absentToday ? 'text-danger' : ''} />
          <Kpi label="On leave" value={stats.onLeave} note="by their status" />
          <Kpi label="Late today" value={stats.attendanceOverview.at(-1).late} note="after the planned start" />
        </div>
      )}
      <div className="grid grid-cols-2 md:flex gap-3">
        <div className="relative max-md:col-span-2 md:flex-1 md:max-w-md"><Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-soft" aria-hidden="true" />
          <input type="search" aria-label="Search staff" placeholder="Name, email or phone" value={typed} onChange={(e) => setTyped(e.target.value)} className="dx-input !pl-12" /></div>
        <select aria-label="Role" value={filter.role} onChange={change('role')} className="dx-input md:!w-44"><option value="">All roles</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        <select aria-label="Status" value={filter.status} onChange={change('status')} className="dx-input md:!w-44"><option value="">Any status</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}</select>
      </div>
      <LoadError error={error} load={reload} />
      {!data ? !error && <Loading /> : (
        <Rows label="Staff" cols={`minmax(9rem,1.4fr) 5.5rem ${several ? 'minmax(6rem,1fr) ' : ''}minmax(7.5rem,1fr) 7rem 7.5rem minmax(11rem,auto)`} head={['Name', 'Role', ...(several ? ['Branch'] : []), 'Phone', 'Status', 'Sign-in', '']}
          empty={filter.search || filter.role || filter.status ? 'Nobody matches. Try another search or filter.' : 'Nobody is on the staff list yet.'} items={data.staff.map(row)}>
          {data.pages > 1 && <Pager page={data.page} pages={data.pages} total={data.total} onPage={(page) => setFilter({ ...filter, page })} />}
        </Rows>
      )}
      {stats && stats.totalStaff > 0 && (
        <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
          <Attendance days={stats.attendanceOverview} />
          <Card title="Who works here">
            <div className="flex justify-center mb-4"><Donut parts={stats.roleDistribution.map((r, i) => [r._id, r.count, COLOURS[i % COLOURS.length]])} /></div>
            <Pairs rows={stats.roleDistribution.map((r, i) => [<span key={r._id} className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-3 h-3 rounded-sm" style={{ background: COLOURS[i % COLOURS.length] }} />{r._id}</span>, r.count])} />
          </Card>
        </div>
      )}

      {open?.kind === 'add' && <Dialog wide title="Add staff" onClose={close}><StaffForm {...form} onSave={add} /></Dialog>}
      {open?.kind === 'edit' && <Dialog wide title={`Edit ${member.name}`} onClose={close}><StaffForm {...form} member={member} onSave={(body) => save(() => api.put(`/staff/${member._id}`, body), `${body.name} saved`, saved)} /></Dialog>}
      {open?.kind === 'access' && <AccessDialog staff={member} branch={several ? nameOf(member.branch) : ''} onClose={close} />}
      {open?.kind === 'view' && (
        <Dialog title={member.name} onClose={close}>
          <Pairs rows={[['Role', member.role], ['Status', <Badge key="s" of={STATUS[member.status] || [member.status, '']} />], ['Email', member.email], ['Phone', member.phone], ['Sign-in', LOGIN[member.login][0]], several && ['Branch', nameOf(member.branch)], ['First day', day(member.joiningDate)]]} />
          {isOwner && <button type="button" onClick={() => setOpen({ kind: 'remove', member })} className="dx-btn-danger w-full mt-6">Remove from the staff</button>}
        </Dialog>
      )}
      {open?.kind === 'remove' && (
        <Dialog title={`Remove ${member.name}?`} onClose={close}>
          <p>They leave the staff list and can no longer sign in. Their past hours, pay and orders stay on record.</p>
          <div className="flex flex-wrap gap-3 mt-6">
            <button type="button" data-autofocus onClick={close} className="dx-btn-ghost flex-1">Keep</button>
            <button type="button" disabled={busy} onClick={() => save(() => api.delete(`/staff/${member._id}`), `${member.name} removed`, saved)} className="dx-btn-danger flex-1">{busy ? 'Removing…' : 'Remove'}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default StaffManagement;
