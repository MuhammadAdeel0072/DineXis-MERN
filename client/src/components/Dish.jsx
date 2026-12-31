import { Link } from 'react-router-dom';
import { Heart, Plus } from 'lucide-react';
import { dealFor, dealText, dishMeta, startPrice, useAddDish } from '../hooks/useMenu';
import { hasChoices, isSoldOut, soldOutText } from '../utils/soldOut';
import { money } from '../utils/money';

/** A dish: a row on phones, a card on larger screens. */
export const Dish = ({ product, deals = [], onRemove }) => {
  const add = useAddDish();
  const deal = dealFor(deals, product);
  const gone = isSoldOut(product);
  const { price, before, from } = startPrice(product, deal);
  return (
    <li className="group relative bg-card rounded-[28px] shadow-card p-2.5 md:p-[18px] flex md:flex-col items-center md:items-stretch gap-4 min-w-0 transition duration-200 hover:shadow-float">
      <img src={product.image} alt="" loading="lazy" className={`dx-picture w-[84px] h-[84px] md:w-full md:h-[180px] ${gone ? 'grayscale opacity-60' : ''}`} />
      <div className="flex-1 min-w-0 md:flex md:flex-col">
        <h3 className="dx-h3 text-base md:text-lg line-clamp-2"><Link to={`/menu/${product._id}`} className="after:absolute after:inset-0 after:rounded-[28px]">{product.name}</Link></h3>
        <p className="text-sm text-soft mt-0.5">{gone ? soldOutText(product) : dishMeta(product)}{deal && !gone && <span className="font-semibold text-ok"> · {dealText(deal)}</span>}</p>
        <p className="mt-0.5 md:mt-auto md:pt-3 md:min-h-[56px] md:pr-14 flex flex-wrap items-center gap-x-2 md:text-xl"><span className="dx-price">{from && <span className="text-sm font-medium">from </span>}{money(price)}</span>{before && <s className="text-sm text-soft">{money(before)}</s>}</p>
      </div>
      {onRemove && <button type="button" onClick={() => onRemove(product._id)} aria-label={`Remove ${product.name} from favourites`} className="dx-round shrink-0 relative z-10 md:absolute md:right-[26px] md:top-[26px] -mr-1.5 md:mr-0"><Heart className="w-5 h-5 fill-rust text-rust" aria-hidden="true" /></button>}
      <button type="button" disabled={gone} onClick={() => add(product, deal)} aria-label={hasChoices(product) ? `Choose ${product.name}` : `Add ${product.name} to the cart`} className="dx-plus relative z-10 mr-1.5 md:mr-0 md:absolute md:right-[18px] md:bottom-[18px] disabled:bg-sand disabled:text-soft disabled:cursor-not-allowed"><Plus className="w-5 h-5" aria-hidden="true" /></button>
    </li>
  );
};

export const Dishes = ({ products, deals, onRemove, className = 'md:grid-cols-3 lg:grid-cols-4' }) => <ul className={`grid gap-4 md:gap-5 ${className}`}>{products.map((p) => <Dish key={p._id} product={p} deals={deals} onRemove={onRemove} />)}</ul>;

export const DishesLoading = ({ count = 8, className = 'md:grid-cols-3 lg:grid-cols-4' }) => (
  <div role="status" aria-label="Loading dishes" className={`grid gap-4 md:gap-5 ${className}`}>{Array.from({ length: count }, (_, i) => <div key={i} className="dx-skeleton h-[106px] md:h-[322px] rounded-[28px]" />)}</div>
);
