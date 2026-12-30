import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageTitle from '../components/PageTitle';
import { LoadError, Notice } from '../components/ui';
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
    <div className="space-y-[22px]">
      <PageTitle title="Integrations">Services outside DineXis. Each one is off until you switch it on.</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {isOn && !data.worker.running && (
        <Notice kind="error" title="Nothing is being sent">The integration worker is not running{data.worker.lastAt ? `, last seen ${when(data.worker.lastAt)}` : ''}. Start it on your server. Work is kept until then.</Notice>
      )}
      <nav aria-label="Integration pages" className="flex gap-2 max-md:-mx-5 max-md:px-5 py-1 overflow-x-auto no-scrollbar md:flex-wrap">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" aria-current={key === tab ? 'page' : undefined} onClick={() => setParams({ tab: key })} className="dx-chip shrink-0">
            {label}{data?.attention[count] > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-danger-bg text-danger text-xs inline-flex items-center justify-center">{data.attention[count]}<span className="sr-only"> need attention</span></span>}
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
