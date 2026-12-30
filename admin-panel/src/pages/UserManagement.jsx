import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import PageTitle from '../components/PageTitle';
import Pager from '../components/Pager';
import PointsDialog from '../components/PointsDialog';
import { Notice, Rows } from '../components/ui';
import { LoadError, Loading } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';

const LEVEL = { Silver: '', Gold: 'dx-badge-gold', Platinum: 'dx-badge-info' };
const ROLE = { admin: 'Owner', manager: 'Manager', cashier: 'Cashier', chef: 'Chef', rider: 'Rider', waiter: 'Waiter' };

/** Everyone with an account, and their points. */
const UserManagement = () => {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const [typed, setTyped] = useState(search);
  const [before, setBefore] = useState(search);
  const [page, setPage] = useState(1);
  const [points, setPoints] = useState(null); // whose points are open
  // The search at the top of the office leads here too.
  if (before !== search) { setBefore(search); setPage(1); if (typed.trim() !== search) setTyped(search); }
  useEffect(() => {
    if (typed.trim() === search) return undefined;
    const timer = setTimeout(() => setParams(typed.trim() ? { search: typed.trim() } : {}, { replace: true }), 300);
    return () => clearTimeout(timer);
  }, [typed, search, setParams]);
  const { data, error, load } = useLoad(`/users?${new URLSearchParams({ page, limit: 25, ...(search && { search }) })}`, 'The customers could not be loaded.');
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Customers">{data ? `${data.total.toLocaleString()} ${search ? `found for “${search}”` : 'registered'}` : 'Everyone with an account, and their points.'}</PageTitle>
      <div className="relative md:max-w-md"><Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-soft" aria-hidden="true" />
        <input type="search" aria-label="Search customers" placeholder="Name, email or phone" value={typed} onChange={(e) => setTyped(e.target.value)} className="dx-input !pl-12" /></div>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <Rows label="Customers" cols="1.2fr 1.6fr 9rem 6rem 8rem 6.5rem" head={['Name', 'Email', 'Joined', 'Points>', 'Level', '']}
          empty={search ? 'Nobody was found. Check the spelling, or search for a part of the name.' : 'Nobody has signed up yet. Customers appear here when they do.'}
          items={data.users.map((u) => {
            const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'No name';
            return {
              key: u._id, label: name,
              cells: [<span key="n" className="font-semibold">{name}{ROLE[u.role] && <span className="dx-badge ml-2">{ROLE[u.role]}</span>}</span>, <span key="e" className="text-soft">{u.email}</span>,
                new Date(u.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), (u.loyaltyPoints || 0).toLocaleString(),
                <span key="l" className={`dx-badge ${LEVEL[u.loyaltyTier] || ''}`}>{u.loyaltyTier || 'Bronze'}</span>,
                <button key="p" type="button" onClick={() => setPoints(u)} aria-label={`Points of ${name}, ${u.email}`} className="dx-btn-ghost dx-small">Points</button>],
            };
          })}>
          <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Rows>
      )}
      <Notice title="How points work">The levels, what earns points and what they buy are set under Loyalty.</Notice>
      {points && <PointsDialog user={points} onClose={() => setPoints(null)} onChanged={load} />}
    </div>
  );
};

export default UserManagement;
