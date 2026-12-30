import { useSearchParams } from 'react-router-dom';
import Ingredients from '../components/stock/Ingredients';
import Recipes from '../components/stock/Recipes';
import Buying from '../components/stock/Buying';
import Suppliers from '../components/stock/Suppliers';
import WasteReport from '../components/stock/WasteReport';
import DishCounts from '../components/stock/DishCounts';

const SECTIONS = { recipes: Recipes, buying: Buying, suppliers: Suppliers, waste: WasteReport, dishes: DishCounts };

/** Ingredients from the supplier to the plate. */
const Stock = () => {
  const [params] = useSearchParams();
  const Section = SECTIONS[params.get('tab')] || Ingredients;
  return <div className="space-y-[22px]"><Section /></div>;
};

export default Stock;
