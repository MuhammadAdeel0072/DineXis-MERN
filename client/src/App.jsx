import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { NoticeProvider } from './context/NoticeContext';
import { Toaster } from 'react-hot-toast';
import { Loading } from './components/ui';
import Navbar, { Footer, TabBar } from './components/Navbar';
import Home from './pages/Home';
import Menu from './pages/Menu';
import Cart from './pages/Cart';
import AuthGuard from './components/AuthGuard';
import SignIn from './pages/SignIn';
import ProductDetail from './pages/ProductDetail';

// The first visit loads only what everybody sees; these come when they are opened.
const Notifications = lazy(() => import('./pages/Notifications'));
const Favourites = lazy(() => import('./pages/Favourites'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'));
const Orders = lazy(() => import('./pages/Orders'));
const OrderHistory = lazy(() => import('./pages/OrderHistory'));
const TrackOrderPage = lazy(() => import('./pages/TrackOrderPage'));
const Help = lazy(() => import('./pages/Help'));
const Reservations = lazy(() => import('./pages/Reservations'));
const Profile = lazy(() => import('./pages/Profile'));
const PlansPage = lazy(() => import('./pages/PlansPage'));
const PlanEditor = lazy(() => import('./pages/PlanEditor'));
const Settings = lazy(() => import('./pages/Settings'));

function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <NoticeProvider>
        <CartProvider>
          <Router>
            <div className="min-h-dvh flex flex-col">
              <Navbar />
              <Toaster position="top-center" toastOptions={{ style: { background: 'var(--color-ink)', color: 'var(--color-page)', borderRadius: '18px', fontWeight: 500, maxWidth: 'calc(100vw - 2rem)' } }} />
              <main id="main" tabIndex={-1} className="flex-1">
              <Suspense fallback={<div className="dx-narrow py-10"><Loading label="Loading the page" /></div>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/signin" element={<SignIn />} />
                <Route path="/menu" element={<Menu />} />
                <Route path="/menu/:id" element={<ProductDetail />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/checkout" element={
                  <AuthGuard>
                    <Checkout />
                  </AuthGuard>
                } />
                <Route path="/order-success" element={
                  <AuthGuard>
                    <OrderSuccess />
                  </AuthGuard>
                } />
                <Route path="/orders" element={
                  <AuthGuard>
                    <Orders />
                  </AuthGuard>
                } />
                <Route path="/order-history" element={
                  <AuthGuard>
                    <OrderHistory />
                  </AuthGuard>
                } />
                <Route path="/notifications" element={
                  <AuthGuard>
                    <Notifications />
                  </AuthGuard>
                } />
                <Route path="/help" element={
                  <AuthGuard>
                    <Help />
                  </AuthGuard>
                } />
                <Route path="/reservation" element={
                  <AuthGuard>
                    <Reservations />
                  </AuthGuard>
                } />
                <Route path="/track/:id" element={
                  <AuthGuard>
                    <TrackOrderPage />
                  </AuthGuard>
                } />
                <Route path="/profile" element={
                  <AuthGuard>
                    <Profile />
                  </AuthGuard>
                } />
                <Route path="/plans" element={
                  <AuthGuard>
                    <PlansPage />
                  </AuthGuard>
                } />
                <Route path="/plans/new" element={
                  <AuthGuard>
                    <PlanEditor />
                  </AuthGuard>
                } />
                <Route path="/plans/edit/:id" element={
                  <AuthGuard>
                    <PlanEditor />
                  </AuthGuard>
                } />
                <Route path="/subscriptions" element={
                  <AuthGuard>
                    <PlansPage />
                  </AuthGuard>
                } />
                <Route path="/settings" element={
                  <AuthGuard>
                    <Settings />
                  </AuthGuard>
                } />
                <Route path="/favourites" element={
                  <AuthGuard>
                    <Favourites />
                  </AuthGuard>
                } />
                <Route path="*" element={
                  <div className="dx-narrow py-10">
                    <div className="dx-empty">
                      <h1 className="text-3xl text-ink mb-3">Page not found</h1>
                      <p className="mb-6">That page does not exist or may have moved.</p>
                      <Link to="/menu" className="dx-btn-primary">Browse the menu</Link>
                    </div>
                  </div>
                } />
              </Routes>
              </Suspense>
              </main>
              <Footer />
              <TabBar />
            </div>
          </Router>
        </CartProvider>
        </NoticeProvider>
      </SocketProvider>
    </AuthProvider>
  );
}

export default App;
