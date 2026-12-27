import { Link, useSearchParams } from 'react-router-dom';
import Ingredients from '../components/stock/Ingredients';
import Recipes from '../components/stock/Recipes';
import Buying from '../components/stock/Buying';
import Suppliers from '../components/stock/Suppliers';
import WasteReport from '../components/stock/WasteReport';
import DishCounts from '../components/stock/DishCounts';

const TABS = [['ingredients', 'Ingredients', Ingredients], ['recipes', 'Recipes', Recipes], ['buying', 'Buying', Buying], ['suppliers', 'Suppliers', Suppliers], ['waste', 'Waste and gaps', WasteReport], ['dishes', 'Dish counts', DishCounts]];

/** Ingredients from the supplier to the plate. */
const Stock = () => {
  const [params] = useSearchParams();
  const [current, , Section] = TABS.find(([key]) => key === params.get('tab')) || TABS[0];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Stock</h1>
      <nav aria-label="Stock sections" className="flex gap-2 overflow-x-auto pb-2">
        {TABS.map(([key, label]) => <Link key={key} to={`/stock?tab=${key}`} aria-current={key === current ? 'page' : undefined} className={`${key === current ? 'dx-btn-primary' : 'dx-btn-ghost'} whitespace-nowrap shrink-0`}>{label}</Link>)}
      </nav>
      <Section />
    </div>
  );
};

export default Stock;
