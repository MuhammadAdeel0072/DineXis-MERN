import { NavLink } from 'react-router-dom';

const OrderTabs = () => (
  <nav aria-label="Orders" className="flex gap-2 mb-5">
    {[['/orders', 'Active'], ['/order-history', 'Past orders']].map(([to, name]) => <NavLink key={to} to={to} className="dx-chip">{name}</NavLink>)}
  </nav>
);

export default OrderTabs;
