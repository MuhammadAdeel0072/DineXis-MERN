import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { NoticeProvider } from './context/NoticeContext';
import Notifications from './pages/Notifications';
import { Toaster } from 'react-hot-toast';
import Navbar, { Footer, TabBar } from './components/Navbar';
import Favourites from './pages/Favourites';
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
            <div className="min-h-dvh flex flex-col">
              <Navbar />
              <Toaster position="top-center" toastOptions={{ style: { background: 'var(--color-ink)', color: 'var(--color-page)', borderRadius: '18px', fontWeight: 500, maxWidth: 'calc(100vw - 2rem)' } }} />
              <main id="main" tabIndex={-1} className="flex-1">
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
                <Route path="/admin" element={<div className="dx-old"><AdminDashboard /></div>} />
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
