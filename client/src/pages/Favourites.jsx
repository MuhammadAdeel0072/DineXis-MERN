import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { Dishes, DishesLoading } from '../components/Dish';
import { Empty, Notice, PageHead } from '../components/ui';
import { useFavourites, useMenu } from '../hooks/useMenu';

/** The dishes this customer marked with a heart. */
const Favourites = () => {
  const { products, deals, loading, failed, reload } = useMenu();
  const { ids, toggle } = useFavourites();
  const mine = products.filter((p) => ids.includes(p._id));
  return (
    <div className="dx-wide pb-10">
      <PageHead title="Favourites" back />
      {loading ? <DishesLoading count={4} />
        : failed ? <Notice kind="error" title="Your favourites could not be loaded" action={<button type="button" onClick={reload} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
          : mine.length === 0 ? <Empty icon={Heart} title="No favourites yet" action={<Link to="/menu" className="dx-btn-primary">See the menu</Link>}>Open a dish and press the heart to keep it here.</Empty>
            : <Dishes products={mine} deals={deals} onRemove={toggle} />}
    </div>
  );
};

export default Favourites;
