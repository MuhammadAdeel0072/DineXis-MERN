import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { NoticeProvider } from './context/NoticeContext';
import Notifications from './pages/Notifications';
import { Toaster } from 'react-hot-toast';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import Menu from './pages/Menu';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import OrderSuccess from './pages/OrderSuccess';
import AdminDashboard from './pages/AdminDashboard';
import AuthGuard from './components/AuthGuard';
import Orders from './pages/Orders';
import OrderHistory from './pages/OrderHistory';
import SignIn from './pages/SignIn';
import TrackOrderPage from './pages/TrackOrderPage';
import Help from './pages/Help';
import Reservations from './pages/Reservations';
import Profile from './pages/Profile';
import PlansPage from './pages/PlansPage';
import PlanEditor from './pages/PlanEditor';
import ProductDetail from './pages/ProductDetail';
import Settings from './pages/Settings';

function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <NoticeProvider>
        <CartProvider>
          <Router>
            <div className="min-h-dvh bg-charcoal text-white transition-colors duration-300">
              <Navbar />
              <Toaster position="top-right" toastOptions={{ style: { background: 'var(--color-surface)', color: 'var(--color-soft-white)', border: '1px solid rgba(212,175,55,0.35)', maxWidth: 'calc(100vw - 2rem)' } }} />
              <main id="main" tabIndex={-1}>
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
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="*" element={
                  <div className="dx-empty max-w-xl mx-4 sm:mx-auto my-10 sm:my-16">
                    <h1 className="text-3xl font-serif font-bold text-white mb-3">Page not found</h1>
                    <p className="mb-6">That page does not exist or may have moved.</p>
                    <Link to="/menu" className="dx-btn-primary">Browse the menu</Link>
                  </div>
                } />
              </Routes>
              </main>
            </div>
          </Router>
        </CartProvider>
        </NoticeProvider>
      </SocketProvider>
    </AuthProvider>
  );
}

export default App;
