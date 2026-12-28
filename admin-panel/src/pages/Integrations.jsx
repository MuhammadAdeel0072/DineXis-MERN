import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useLoad } from '../hooks/useLoad';
import { useBranches } from '../hooks/useBranches';
import { errorText } from '../utils/orderText';
import Connections from '../components/integrations/Connections';
import { Bills, Books, Messages, OnlinePayments, Work } from '../components/integrations/Lists';
import { when } from '../utils/integrationText';

const TABS = [['connections', 'Connections'], ['work', 'Sent and waiting', 'jobs'], ['bills', 'Tax office', 'fiscal'], ['payments', 'Online payments', 'payments'], ['books', 'Accounting', null, true], ['messages', 'Messages', null, true]];
const PAID = { paid: 'The test payment arrived', open: 'The test payment was not paid', closed: 'The test payment was not paid', wrong: 'The test payment does not match' };

/** Everything that connects DineXis to other services, and how it is going. */
const Integrations = () => {
  const [params, setParams] = useSearchParams();
  const { data, error, load } = useLoad('/integrations', 'The connections could not be loaded.');
  const { branches: all, several } = useBranches();
  const branches = several ? all.filter((b) => b._id !== 'main') : [];
  const handled = useRef(false);
  const tab = params.get('tab') || 'connections';

  // Coming back from a provider's own page.
  useEffect(() => {
    const [signin, payment] = [params.get('signin'), params.get('payment')];
    if (handled.current || (!signin && !payment)) return;
    handled.current = true;
    if (signin === 'ok') toast.success('Signed in');
    else if (signin) toast.error(signin.slice(0, 300), { duration: 10000 });
    if (payment) {
      api.post(`/integrations/payments/${payment}/check`).then(({ data: seen }) => (seen.state === 'paid' ? toast.success : toast.error)(PAID[seen.state] || 'Checked')).catch((err) => toast.error(errorText(err, 'The test payment could not be checked.')));
    }
    setParams({ tab: payment ? 'payments' : 'connections' }, { replace: true });
  }, [params, setParams]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => clearInterval(timer);
  }, [load]);

  const props = { mayManage: data?.mayManage, onChanged: load, connections: data?.connections || [] };
  const tabs = TABS.filter(([, , , own]) => !own || data?.mayManage);
  const isOn = data?.connections.some((c) => c.enabled);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Integrations</h1>
        <p className="text-muted mt-2 text-sm">Services outside DineXis. Each one is off until you switch it on.</p>
      </header>
      {error && <div className="dx-alert-error" role="alert"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost shrink-0">Retry</button></div>}
      {isOn && !data.worker.running && (
        <div role="alert" className="ins-panel !border-warning/40 p-4 flex items-start gap-3"><AlertTriangle className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
          <p className="text-sm text-soft-white">Nothing is being sent: the integration worker is not running{data.worker.lastAt ? `, last seen ${when(data.worker.lastAt)}` : ''}. Start it on your server. Work is kept until then.</p></div>
      )}
      <nav aria-label="Integration pages" className="flex gap-6 overflow-x-auto no-scrollbar border-b border-white/10">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" aria-current={key === tab ? 'page' : undefined} onClick={() => setParams({ tab: key })} className={`inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors ${key === tab ? 'border-gold text-soft-white' : 'border-transparent text-muted hover:text-soft-white'}`}>
            {label}{data?.attention[count] > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-error/20 text-error text-xs inline-flex items-center justify-center">{data.attention[count]}<span className="sr-only"> need attention</span></span>}
          </button>
        ))}
      </nav>
      {!data ? !error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>
        : tab === 'work' ? <Work {...props} /> : tab === 'bills' ? <Bills {...props} /> : tab === 'payments' ? <OnlinePayments {...props} />
          : tab === 'books' && data.mayManage ? <Books {...props} /> : tab === 'messages' && data.mayManage ? <Messages /> : <Connections data={data} branches={branches} load={load} />}
    </div>
  );
};

export default Integrations;
