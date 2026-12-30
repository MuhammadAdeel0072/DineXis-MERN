import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { UtensilsCrossed } from 'lucide-react';
import api from '../services/api';
import { LoadError, Loading, SearchField, Toggle } from '../components/ui';

const Picture = ({ src }) => {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="w-[76px] h-[76px] shrink-0 rounded-[18px] bg-tint text-soft inline-flex items-center justify-center"><UtensilsCrossed className="w-7 h-7" aria-hidden="true" /></span>;
  return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="w-[76px] h-[76px] shrink-0 rounded-[18px] object-cover" />;
};

/** Mark dishes sold out when the kitchen runs out. */
const Availability = () => {
  const [dishes, setDishes] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/products');
      setDishes([...data].sort((a, b) => Number(a.isAvailable !== false) - Number(b.isAvailable !== false) || a.name.localeCompare(b.name)));
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Check the connection and try again.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const change = async (dish, isAvailable) => {
    if (busyId) return;
    setBusyId(dish._id);
    try {
      await api.patch(`/products/${dish._id}/availability`, { isAvailable });
      setDishes((list) => list.map((d) => (d._id === dish._id ? { ...d, isAvailable } : d)));
      toast.success(isAvailable ? `${dish.name} can be ordered again` : `${dish.name} is sold out`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'This dish could not be changed. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const shown = (dishes || []).filter((dish) => `${dish.name} ${dish.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <h1 className="sr-only">Sold out</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="dx-text text-soft">Customers cannot order a dish while it is sold out.</p>
        <SearchField label="Search dishes" value={search} onChange={setSearch} />
      </div>
      {error && <LoadError title="The menu could not be loaded" message={error} onRetry={load} />}
      {!dishes ? !error && <Loading label="Loading the menu" count={9} height="h-28" className="grid md:grid-cols-2 lg:grid-cols-3 gap-3.5" /> : shown.length === 0 ? <p className="dx-text text-soft text-center py-16">{dishes.length ? 'No dish has that name.' : 'There are no dishes on the menu yet.'}</p> : (
        <ul className="grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5">
          {shown.map((dish) => {
            const forSale = dish.isAvailable !== false;
            return (
              <li key={dish._id} aria-label={dish.name} className={`flex items-center gap-3 min-h-28 px-4 py-3 rounded-3xl border transition-colors duration-200 ${forSale ? 'bg-card border-line' : 'bg-danger-bg border-danger'}`}>
                <Picture src={dish.image} />
                <div className="flex-1 min-w-0"><p className="dx-text dx-break">{dish.name}</p><p className={`text-[13px] font-semibold ${forSale ? 'text-ok' : 'text-danger'}`}>{busyId === dish._id ? 'Saving…' : forSale ? 'For sale' : 'Sold out'}</p></div>
                <Toggle label={`${dish.name} is for sale`} showLabel={false} checked={forSale} disabled={!!busyId} onChange={(on) => change(dish, on)} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
};

export default Availability;
