import { Armchair, Banknote, Bike, Boxes, Building2, CalendarCheck, CalendarDays, CalendarRange, ChartNoAxesCombined, Clock, CreditCard, Gift, HandCoins, History, IdCard, LayoutDashboard, ListChecks, MapPin, MessageSquare, Moon, PackageCheck, Plug, Receipt, Settings, ShoppingBag, Store, Tag, Timer, TrendingUp, UserCog, Users, Utensils, Wallet } from 'lucide-react';

/** Every page, in the six groups of the sidebar. */
export const GROUPS = [
  { name: 'Service', icon: LayoutDashboard, pages: [['Dashboard', '/', LayoutDashboard], ['Orders', '/orders', ShoppingBag], ['Counter', '/counter', Store], ['Tables', '/tables', Armchair], ['Takeaway', '/takeaway', PackageCheck], ['Reservations', '/reservations', CalendarDays]] },
  { name: 'Menu and stock', short: 'Menu', icon: Utensils, pages: [['Menu', '/menu', Utensils], ['Deals', '/deals', Tag], ['Stock', '/stock', Boxes], ['Meal plans', '/subscriptions', CalendarCheck], ['Opening hours', '/schedule', Clock]] },
  { name: 'Delivery', icon: Bike, pages: [['Riders', '/riders', Bike], ['Delivery areas', '/areas', MapPin]] },
  { name: 'Money', icon: Wallet, pages: [['Payments', '/payments', CreditCard], ['Cash shifts', '/shifts', Banknote], ['Daily finance', '/finance', Wallet], ['Expenses', '/expenses', Receipt], ['Nightly closing', '/closing', Moon], ['Profit', '/profit', TrendingUp]] },
  { name: 'Team', icon: Users, pages: [['Staff', '/staff', UserCog], ['Roster', '/roster', CalendarRange], ['Hours', '/hours', Clock], ['Time clock', '/clock', Timer], ['Pay', '/pay', HandCoins], ['Checklists', '/checklists', ListChecks]] },
  { name: 'Business', icon: Store, pages: [['Reports', '/reports', TrendingUp], ['Insights', '/insights', ChartNoAxesCombined], ['Feedback', '/feedback', MessageSquare], ['Customers', '/users', Users], ['Loyalty', '/loyalty', Gift], ['Branches', '/branches', Building2], ['Activity', '/activity', History], ['Integrations', '/integrations', Plug], ['Settings', '/settings', Settings]] },
];
export const MY_WORK = ['My work', '/my-work', IdCard];
export const isAt = (pathname, path) => (path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`));
