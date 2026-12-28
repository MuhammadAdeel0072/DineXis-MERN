import { AlertTriangle, CheckCircle2, Circle, CircleDashed } from 'lucide-react';
import { ENVIRONMENT, when } from '../../utils/integrationText';


/** Sandbox and live must never be mistaken for each other. */
export const EnvironmentBadge = ({ environment }) => environment && <span className={`dx-badge ${environment === 'sandbox' ? 'dx-badge-info' : 'dx-badge-gold'}`}>{ENVIRONMENT[environment]}</span>;

const STATES = {
  done: ['Done', 'success'], sent: ['Sent', 'success'], paid: ['Paid', 'success'], waiting: ['Waiting', 'info'], sending: ['Sending', 'info'], open: ['Not paid yet', 'info'], received: ['Waiting', 'info'],
  failed: ['Failed', 'error'], unknown: ['No answer', 'warning'], held: ['Needs a decision', 'warning'], wrong: ['Does not match', 'error'], extra: ['Without an order', 'warning'],
  dropped: ['Set aside', ''], closed: ['Not paid', ''], returned: ['Given back', ''], ignored: ['Not needed', ''],
};
export const StateBadge = ({ state }) => {
  const [label, tone] = STATES[state] || [state, ''];
  return <span className={`dx-badge ${tone && `dx-badge-${tone}`}`}>{label}</span>;
};

/** How a connection is doing, in one line. */
export const Health = ({ connection }) => {
  const { enabled, health } = connection;
  const [Icon, tone, text] = health?.state === 'problem' ? [AlertTriangle, 'text-error', 'There is a problem']
    : health?.state === 'ok' ? [CheckCircle2, 'text-success', enabled ? 'Working' : 'Tested, switched off']
      : enabled ? [CircleDashed, 'text-info', 'On, nothing sent yet'] : [Circle, 'text-muted', 'Not tested'];
  return (
    <div>
      <p className={`flex items-center gap-2 font-semibold ${tone}`}><Icon className="w-4 h-4 shrink-0" aria-hidden="true" />{text}</p>
      {health?.message && <p className="text-sm text-muted mt-1 break-words">{health.message} {health.at && <span className="whitespace-nowrap">({when(health.at)})</span>}</p>}
    </div>
  );
};

/** Loading, error and empty states around a list. */
export const Listed = ({ data, error, load, rows, empty, children }) => {
  if (error) return <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>;
  if (!data) return <div role="status" className="dx-skeleton h-48"><span className="sr-only">Loading…</span></div>;
  return rows.length ? children : <p className="dx-empty">{empty}</p>;
};

export const Filter = ({ label, value, onChange, options }) => (
  <div role="group" aria-label={label} className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
    {options.map(([key, name]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={`ins-chip ${value === key ? '!border-gold !text-gold bg-gold/10' : ''}`}>{name}</button>)}
  </div>
);
