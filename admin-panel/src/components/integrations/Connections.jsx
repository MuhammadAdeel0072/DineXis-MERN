import { useState } from 'react';
import { Bot, BookOpen, Check, Copy, CreditCard, Landmark } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useSave } from '../../hooks/useSave';
import Dialog from '../Dialog';
import ConnectionDialog from './ConnectionDialog';
import AccountsDialog from './AccountsDialog';
import { EnvironmentBadge, Health } from './parts';
import { when } from '../../utils/integrationText';

const ICONS = { payment: CreditCard, fiscal: Landmark, accounting: BookOpen, ai: Bot };

const CopyLine = ({ label, text, help }) => (
  <div className="text-sm">
    <p className="text-muted">{label}</p>
    <div className="flex items-center gap-2"><code className="min-w-0 break-all text-soft-white">{text}</code>
      <button type="button" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => navigator.clipboard.writeText(text).then(() => toast.success('Copied')).catch(() => toast.error('Could not copy. Select the text instead.'))} className="dx-touch inline-flex items-center justify-center shrink-0 text-muted hover:text-soft-white"><Copy className="w-4 h-4" /></button></div>
    {help && <p className="text-xs text-muted">{help}</p>}
  </div>
);

const Account = ({ connection, provider, branchName, mayManage, onChanged, onEdit }) => {
  const { busy, save } = useSave();
  const [asking, setAsking] = useState(null); // on, off, forget
  const [accounts, setAccounts] = useState(false);
  const url = `/integrations/connections/${connection._id}`;
  const act = (work, done) => save(work, done, () => { setAsking(null); onChanged(); });
  const go = async (path) => save(async () => { const { data } = await api.post(`${url}/${path}`); window.location.assign(data.url); });
  const { jobs, enabled, environment, missing = [], webhooks } = connection;
  const isLive = environment === 'production';
  const label = `${connection.name} ${isLive ? 'live' : 'sandbox'}${branchName ? `, ${branchName}` : ''}`;
  return (
    <li className="p-4 sm:p-6 space-y-4" aria-label={label}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2 min-w-0"><div className="flex flex-wrap items-center gap-2"><EnvironmentBadge environment={environment} />{branchName && <span className="dx-badge">{branchName}</span>}<span className={`dx-badge ${enabled ? 'dx-badge-success' : ''}`}>{enabled ? 'On' : 'Off'}</span></div><Health connection={connection} /></div>
        {mayManage && <button type="button" disabled={busy} onClick={() => setAsking(enabled ? 'off' : 'on')} className={enabled ? 'dx-btn-ghost' : 'dx-btn-primary'}>{enabled ? 'Switch off' : 'Switch on'}</button>}
      </div>
      {mayManage && !enabled && missing.length > 0 && <div className="text-sm"><p className="text-soft-white">Still needed:</p><ul className="list-disc pl-5 text-muted">{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        {[['Waiting', jobs.waiting], ['Done today', jobs.done], ['Failed', jobs.failed], ['No answer', jobs.unknown]].map(([name, n]) => <div key={name}><dt className="text-muted">{name}</dt><dd className={`text-lg font-semibold tabular-nums ${n && ['Failed', 'No answer'].includes(name) ? 'text-error' : 'text-soft-white'}`}>{n}</dd></div>)}
        {connection.webhookUrl && <div><dt className="text-muted">Last message</dt><dd className="text-soft-white">{when(webhooks?.lastAt)}</dd></div>}
        {connection.settings?.organisationName && <div><dt className="text-muted">Organisation</dt><dd className="text-soft-white break-words">{connection.settings.organisationName}</dd></div>}
      </dl>
      {webhooks?.refused > 0 && <p className="text-sm text-warning">{webhooks.refused} messages were refused because their signature was wrong, the last {when(webhooks.lastRefusedAt)}. If you expected them, check the webhook shared secret.</p>}
      {mayManage && connection.webhookUrl && <CopyLine label="Address for messages" text={connection.webhookUrl} help={`Enter it at ${connection.name}, so that payments show here at once.`} />}
      {mayManage && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onEdit} className="dx-btn-ghost">Change</button>
          {provider.signIn && <button type="button" disabled={busy} onClick={() => go('sign-in')} className="dx-btn-ghost">{connection.signedIn ? 'Sign in again' : `Sign in to ${connection.name}`}</button>}
          {provider.kind === 'accounting' && connection.signedIn && <button type="button" onClick={() => setAccounts(true)} className="dx-btn-ghost">Choose accounts</button>}
          {!provider.untestable && <button type="button" disabled={busy} onClick={() => act(() => api.post(`${url}/test`), 'Test finished')} className="dx-btn-ghost">{busy ? 'Testing…' : 'Test'}</button>}
          {provider.kind === 'payment' && !isLive && connection.health?.state === 'ok' && <button type="button" disabled={busy} onClick={() => go('test-payment')} className="dx-btn-ghost">Make a test payment</button>}
          {!enabled && Object.values(connection.secrets).some((s) => s.saved) && <button type="button" disabled={busy} onClick={() => setAsking('forget')} className="dx-btn-ghost">Remove credentials</button>}
        </div>
      )}
      {accounts && <AccountsDialog connection={connection} onClose={() => setAccounts(false)} onSaved={onChanged} />}
      {asking && (
        <Dialog title={asking === 'on' ? `Switch on ${label}?` : asking === 'off' ? `Switch off ${label}?` : 'Remove the credentials?'} onClose={() => setAsking(null)}>
          <p className="text-soft-white">{asking === 'on' ? (isLive ? 'From now on it is used for real. You can switch it off at any time.' : 'It is a sandbox: what it sends does not count.') : asking === 'off' ? 'What is waiting stays in the list and goes on when you switch it on again. Money that customers already paid is still recorded.' : 'You need to enter them again before you can use this account. The history stays.'}</p>
          <button type="button" data-autofocus disabled={busy} onClick={() => (asking === 'forget' ? act(() => api.delete(`${url}/credentials`), 'Credentials removed') : act(() => api.put(`${url}/enabled`, { enabled: asking === 'on' }), asking === 'on' ? 'Switched on' : 'Switched off'))} className={`${asking === 'on' ? 'dx-btn-primary' : 'dx-btn-danger'} w-full mt-6`}>{busy ? 'Saving…' : asking === 'on' ? 'Switch on' : asking === 'off' ? 'Switch off' : 'Remove credentials'}</button>
        </Dialog>
      )}
    </li>
  );
};

/** Every provider, with the accounts that were set up. */
const Connections = ({ data, branches, load }) => {
  const [editing, setEditing] = useState(null); // { provider, connection }
  const known = data.providers || [...new Map(data.connections.map((c) => [c.provider, { key: c.provider, name: c.name, kind: c.kind }])).values()];
  if (!known.length) return <p className="dx-empty">No service is connected yet. The owner can set one up.</p>;
  return (
    <div className="space-y-5">
      {data.server && !data.server.key && <p role="status" className="dx-alert-error">Credentials cannot be saved yet: INTEGRATIONS_KEY is not set on the server.</p>}
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        {known.map((provider) => {
          const Icon = ICONS[provider.kind];
          const mine = data.connections.filter((c) => c.provider === provider.key);
          const complete = provider.environments && !provider.perBranch && mine.length === provider.environments.length;
          return (
            <section key={provider.key} aria-label={provider.name} className="ins-panel">
              <header className="p-4 sm:p-6 flex flex-wrap items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-gold/10 text-gold flex items-center justify-center shrink-0"><Icon className="w-5 h-5" aria-hidden="true" /></span>
                <div className="flex-1 min-w-[12rem]"><h2 className="ins-h2">{provider.name}</h2>{provider.about && <p className="text-sm text-muted mt-1">{provider.about}</p>}</div>
                {data.mayManage && !complete && <button type="button" onClick={() => setEditing({ provider })} aria-label={`Set up ${provider.name}`} className="dx-btn-ghost">{mine.length ? 'Add account' : 'Set up'}</button>}
                {complete && <span className="sr-only">All accounts are set up</span>}
              </header>
              {mine.length > 0 && <ul className="divide-y divide-white/10 border-t border-white/10">{mine.map((c) => <Account key={c._id} connection={c} provider={provider} branchName={c.branch ? branches.find((b) => b._id === c.branch)?.name || 'Branch' : provider.perBranch && branches.length ? 'Main branch' : ''} mayManage={data.mayManage} onChanged={load} onEdit={() => setEditing({ provider, connection: c })} />)}</ul>}
            </section>
          );
        })}
      </div>
      {editing && <ConnectionDialog {...editing} branches={branches} onClose={() => setEditing(null)} onSaved={load} />}
      <p className="flex items-start gap-2 text-sm text-muted max-w-prose"><Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />Orders, payments and closings never wait for these services. If one is down, its work is kept and sent later.</p>
    </div>
  );
};

export default Connections;
