import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import AdminLayout from './components/AdminLayout';
import Dashboard from './pages/Dashboard';
import MenuManagement from './pages/MenuManagement';
import DealManagement from './pages/DealManagement';
import OrderManagement from './pages/OrderManagement';
import ReservationManagement from './pages/ReservationManagement';
import PaymentManagement from './pages/PaymentManagement';
import StaffManagement from './pages/StaffManagement';
import UserManagement from './pages/UserManagement';
import ReportManagement from './pages/ReportManagement';
import MealSchedule from './pages/MealSchedule';
import SubscriptionManagement from './pages/SubscriptionManagement';
import Settings from './pages/Settings';
import Stock from './pages/Stock';
import DeliveryAreas from './pages/DeliveryAreas';
import Feedback from './pages/Feedback';
import Activity from './pages/Activity';
import Counter from './pages/Counter';
import Tables from './pages/Tables';
import Takeaway from './pages/Takeaway';
import CashShifts from './pages/CashShifts';
import Riders from './pages/Riders';
import Finance from './pages/Finance';
import Expenses from './pages/Expenses';
import Closing from './pages/Closing';
import Profit from './pages/Profit';
import Roster from './pages/Roster';
import Hours from './pages/Hours';
import TimeClock from './pages/TimeClock';
import Pay from './pages/Pay';
import Branches from './pages/Branches';
import Checklists from './pages/Checklists';
import MyWork from './pages/MyWork';
import Loyalty from './pages/Loyalty';
import Integrations from './pages/Integrations';
import { firstPage, mayOpen } from './utils/pageAccess';
import Login from './pages/Login';
import StaffSetup from './pages/StaffSetup';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { Toaster } from 'react-hot-toast';

// Loaded when it is opened: the charts are large.
const Insights = lazy(() => import('./pages/Insights'));

const ProtectedRoute = ({ children }) => {
  const { isSignedIn, isLoaded } = useAuth();

  if (!isLoaded) return (
    <div className="min-h-dvh bg-[#0f1115] flex items-center justify-center p-4">
      <div className="w-10 h-10 border-3 border-gold border-t-transparent rounded-full animate-spin"></div>
    </div>
  );

  if (!isSignedIn) return <Navigate to="/login" />;

  return children;
};

// Staff start at the first page they may open; the dashboard shows the owner's figures.
const Page = ({ path, children }) => {
  const { can } = useAuth();
  return mayOpen(can, path) ? children : <Navigate to={firstPage(can)} replace />;
};

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Toaster position="top-right" containerStyle={{ top: 'calc(env(safe-area-inset-top) + 1rem)', left: '1rem', right: '1rem' }} toastOptions={{ style: { background: 'var(--color-surface)', color: 'var(--color-soft-white)', border: '1px solid rgba(212,175,55,0.35)', maxWidth: 'min(350px, calc(100vw - 2rem))', overflowWrap: 'break-word' } }} />
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/setup-account" element={<StaffSetup />} />

            <Route path="/" element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }>
              <Route index element={<Page path="/"><Dashboard /></Page>} />
              <Route path="/insights/:section?" element={<Page path="/insights"><Suspense fallback={<div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>}><Insights /></Suspense></Page>} />
              <Route path="/menu" element={<Page path="/menu"><MenuManagement /></Page>} />
              <Route path="/deals" element={<Page path="/deals"><DealManagement /></Page>} />
              <Route path="/orders" element={<Page path="/orders"><OrderManagement /></Page>} />
              <Route path="/schedule" element={<Page path="/schedule"><MealSchedule /></Page>} />
              <Route path="/reservations" element={<Page path="/reservations"><ReservationManagement /></Page>} />
              <Route path="/payments" element={<Page path="/payments"><PaymentManagement /></Page>} />
              <Route path="/staff" element={<Page path="/staff"><StaffManagement /></Page>} />
              <Route path="/roster" element={<Page path="/roster"><Roster /></Page>} />
              <Route path="/hours" element={<Page path="/hours"><Hours /></Page>} />
              <Route path="/clock" element={<Page path="/clock"><TimeClock /></Page>} />
              <Route path="/pay" element={<Page path="/pay"><Pay /></Page>} />
              <Route path="/branches" element={<Page path="/branches"><Branches /></Page>} />
              <Route path="/checklists" element={<Page path="/checklists"><Checklists /></Page>} />
              <Route path="/loyalty" element={<Page path="/loyalty"><Loyalty /></Page>} />
              <Route path="/integrations" element={<Page path="/integrations"><Integrations /></Page>} />
              <Route path="/my-work" element={<MyWork />} />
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

