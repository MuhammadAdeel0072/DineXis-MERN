import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import RiderLayout from './components/RiderLayout';
import { AuthProvider } from './context/AuthContext';
import { RiderProvider } from './context/RiderContext';
import { useAuth } from './hooks/useAuth';
import Cash from './pages/Cash';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyWork from './pages/MyWork';
import Orders from './pages/Orders';
import Profile from './pages/Profile';
import StaffSetup from './pages/StaffSetup';

// The map is large: only the pages that draw it wait for it.
const OrderDetails = lazy(() => import('./pages/OrderDetails'));
const RoutePage = lazy(() => import('./pages/RoutePage'));

const Wait = () => {
  const { t } = useTranslation();
  return (
    <div className="min-h-[70dvh] flex items-center justify-center" role="status" aria-label={t('Loading…')}>
      <div className="w-12 h-12 border-4 border-brand border-t-transparent rounded-full animate-spin" aria-hidden="true" />
    </div>
  );
};

const SignedIn = ({ children }) => {
  const { t } = useTranslation();
  const { user, isLoaded, isSignedIn, logout } = useAuth();
  if (!isLoaded) return <Wait />;
  if (!isSignedIn) return <Navigate to="/login" />;
  if (!['rider', 'admin'].includes(user.role)) {
    return (
      <main className="min-h-dvh flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="dx-title">{t('This app is for riders')}</h1>
        <p className="text-soft max-w-sm">{t('This app is for delivery riders. Your account belongs to another DineXis app.')}</p>
        <button type="button" onClick={logout} className="dx-btn-primary">{t('Sign in with another account')}</button>
      </main>
    );
  }
  return children;
};

const App = () => (
  <AuthProvider>
    <Toaster position="top-center" toastOptions={{ duration: 4000, style: { background: 'var(--color-ink)', color: 'var(--color-page)', borderRadius: '18px', fontWeight: 600, pointerEvents: 'none', maxWidth: 'calc(100vw - 2rem)' } }} />
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/setup-account" element={<StaffSetup />} />
      <Route element={<SignedIn><RiderProvider><RiderLayout /></RiderProvider></SignedIn>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:id" element={<Suspense fallback={<Wait />}><OrderDetails /></Suspense>} />
        <Route path="/route" element={<Suspense fallback={<Wait />}><RoutePage /></Suspense>} />
        <Route path="/cash" element={<Cash />} />
        <Route path="/my-work" element={<MyWork />} />
        <Route path="/profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </AuthProvider>
);

export default App;
