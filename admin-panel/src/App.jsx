import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import AdminLayout from './components/AdminLayout';
import { firstPage, mayOpen } from './utils/pageAccess';
import Login from './pages/Login';
import StaffSetup from './pages/StaffSetup';
import Security from './pages/Security';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { Toaster } from 'react-hot-toast';

// Each page is a file of its own, so the first screen does not wait for all of
// them. The rest are fetched once it stands: a page can then still be opened
// when the internet is cut.
const loads = [];
const page = (load) => { loads.push(load); return lazy(load); };
const Dashboard = page(() => import('./pages/Dashboard'));
const MenuManagement = page(() => import('./pages/MenuManagement'));
const DealManagement = page(() => import('./pages/DealManagement'));
const OrderManagement = page(() => import('./pages/OrderManagement'));
const OrderPage = page(() => import('./pages/OrderPage'));
const ReservationManagement = page(() => import('./pages/ReservationManagement'));
const PaymentManagement = page(() => import('./pages/PaymentManagement'));
const StaffManagement = page(() => import('./pages/StaffManagement'));
const UserManagement = page(() => import('./pages/UserManagement'));
const ReportManagement = page(() => import('./pages/ReportManagement'));
const MealSchedule = page(() => import('./pages/MealSchedule'));
const SubscriptionManagement = page(() => import('./pages/SubscriptionManagement'));
const Settings = page(() => import('./pages/Settings'));
const Stock = page(() => import('./pages/Stock'));
const DeliveryAreas = page(() => import('./pages/DeliveryAreas'));
const Feedback = page(() => import('./pages/Feedback'));
const Activity = page(() => import('./pages/Activity'));
const Counter = page(() => import('./pages/Counter'));
const Tables = page(() => import('./pages/Tables'));
const Takeaway = page(() => import('./pages/Takeaway'));
const CashShifts = page(() => import('./pages/CashShifts'));
const Riders = page(() => import('./pages/Riders'));
const Finance = page(() => import('./pages/Finance'));
const Expenses = page(() => import('./pages/Expenses'));
const Closing = page(() => import('./pages/Closing'));
const Profit = page(() => import('./pages/Profit'));
const Roster = page(() => import('./pages/Roster'));
const Hours = page(() => import('./pages/Hours'));
const TimeClock = page(() => import('./pages/TimeClock'));
const Pay = page(() => import('./pages/Pay'));
const Branches = page(() => import('./pages/Branches'));
const Checklists = page(() => import('./pages/Checklists'));
const MyWork = page(() => import('./pages/MyWork'));
const Loyalty = page(() => import('./pages/Loyalty'));
const Integrations = page(() => import('./pages/Integrations'));
const Insights = page(() => import('./pages/Insights'));

const useOtherPages = (ready) => {
  useEffect(() => {
    if (!ready) return undefined;
    let left = false;
    const timer = setTimeout(async () => {
      for (const load of loads) if (!left) await load().catch(() => {}); // asked for again when it is opened
    }, 2000);
    return () => { left = true; clearTimeout(timer); };
  }, [ready]);
};

const Loading = () => <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>;

const ProtectedRoute = ({ children }) => {
  const { isSignedIn, isLoaded, user } = useAuth();
  useOtherPages(isLoaded && isSignedIn && !user.twoStepNeeded);

  if (!isLoaded) return (
    <div role="status" className="min-h-dvh bg-page flex items-center justify-center p-4">
      <span aria-hidden="true" className="w-10 h-10 border-3 border-brand border-t-transparent rounded-full animate-spin" /><span className="sr-only">Loading…</span>
    </div>
  );

  if (!isSignedIn) return <Navigate to="/login" />;
  if (user.twoStepNeeded) return <Security forced />;

  return children;
};

// Staff start at the first page they may open; the dashboard shows the owner's figures.
const Page = ({ path, children }) => {
  const { can } = useAuth();
  return mayOpen(can, path) ? <Suspense fallback={<Loading />}>{children}</Suspense> : <Navigate to={firstPage(can)} replace />;
};

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Toaster position="top-right" containerStyle={{ top: 'calc(env(safe-area-inset-top) + 1rem)', left: '1rem', right: '1rem' }} toastOptions={{ style: { background: 'var(--color-card)', color: 'var(--color-ink)', border: '1px solid var(--color-line)', maxWidth: 'min(350px, calc(100vw - 2rem))', overflowWrap: 'break-word' } }} />
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/setup-account" element={<StaffSetup />} />

            {/* A shared screen of its own, without the office around it. */}
            <Route path="/clock" element={<ProtectedRoute><Page path="/clock"><TimeClock /></Page></ProtectedRoute>} />

            <Route path="/" element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }>
              <Route index element={<Page path="/"><Dashboard /></Page>} />
              <Route path="/insights/:section?" element={<Page path="/insights"><Insights /></Page>} />
              <Route path="/menu" element={<Page path="/menu"><MenuManagement /></Page>} />
              <Route path="/deals" element={<Page path="/deals"><DealManagement /></Page>} />
              <Route path="/orders" element={<Page path="/orders"><OrderManagement /></Page>} />
              <Route path="/orders/:number" element={<Page path="/orders"><OrderPage /></Page>} />
              <Route path="/schedule" element={<Page path="/schedule"><MealSchedule /></Page>} />
              <Route path="/reservations" element={<Page path="/reservations"><ReservationManagement /></Page>} />
              <Route path="/payments" element={<Page path="/payments"><PaymentManagement /></Page>} />
              <Route path="/staff" element={<Page path="/staff"><StaffManagement /></Page>} />
              <Route path="/roster" element={<Page path="/roster"><Roster /></Page>} />
              <Route path="/hours" element={<Page path="/hours"><Hours /></Page>} />
              <Route path="/pay" element={<Page path="/pay"><Pay /></Page>} />
              <Route path="/branches" element={<Page path="/branches"><Branches /></Page>} />
              <Route path="/checklists" element={<Page path="/checklists"><Checklists /></Page>} />
              <Route path="/loyalty" element={<Page path="/loyalty"><Loyalty /></Page>} />
              <Route path="/integrations" element={<Page path="/integrations"><Integrations /></Page>} />
              <Route path="/my-work" element={<Suspense fallback={<Loading />}><MyWork /></Suspense>} />
              <Route path="/security" element={<Security />} />
              <Route path="/users" element={<Page path="/users"><UserManagement /></Page>} />
              <Route path="/reports" element={<Page path="/reports"><ReportManagement /></Page>} />
              <Route path="/stock" element={<Page path="/stock"><Stock /></Page>} />
              <Route path="/counter" element={<Page path="/counter"><Counter /></Page>} />
              <Route path="/tables" element={<Page path="/tables"><Tables /></Page>} />
              <Route path="/takeaway" element={<Page path="/takeaway"><Takeaway /></Page>} />
              <Route path="/shifts" element={<Page path="/shifts"><CashShifts /></Page>} />
              <Route path="/riders" element={<Page path="/riders"><Riders /></Page>} />
              <Route path="/areas" element={<Page path="/areas"><DeliveryAreas /></Page>} />
              <Route path="/feedback" element={<Page path="/feedback"><Feedback /></Page>} />
              <Route path="/finance" element={<Page path="/finance"><Finance /></Page>} />
              <Route path="/expenses" element={<Page path="/expenses"><Expenses /></Page>} />
              <Route path="/closing" element={<Page path="/closing"><Closing /></Page>} />
              <Route path="/profit" element={<Page path="/profit"><Profit /></Page>} />
              <Route path="/activity" element={<Page path="/activity"><Activity /></Page>} />
              <Route path="/settings" element={<Page path="/settings"><Settings /></Page>} />
              <Route path="/subscriptions" element={<Page path="/subscriptions"><SubscriptionManagement /></Page>} />
            </Route>

            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;

