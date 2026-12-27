import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import RiderLayout from './components/RiderLayout';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import OrderDetails from './pages/OrderDetails';
import Cash from './pages/Cash';
import MyWork from './pages/MyWork';
import Profile from './pages/Profile';
import Login from './pages/Login';
import StaffSetup from './pages/StaffSetup';
import { RiderProvider } from './context/RiderContext';
import { Toaster } from 'react-hot-toast';

const AuthGuard = ({ children }) => {
    const { user, isLoaded, isSignedIn } = useAuth();

    if (!isLoaded) return (
        <div className="min-h-dvh w-full flex items-center justify-center bg-charcoal" role="status" aria-label="Loading rider app">
            <div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin" aria-hidden="true"></div>
        </div>
    );

    if (!isSignedIn) return <Navigate to="/login" />;

    // Role check after sign-in (belt-and-suspenders)
    if (user?.role !== 'rider' && user?.role !== 'admin') {
        return (
            <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-charcoal text-white p-6 text-center">
                <h1 className="text-3xl font-serif font-black text-crimson mb-4">Access restricted</h1>
                <p className="text-muted max-w-sm mb-8 text-sm leading-relaxed">
                    This app is for delivery riders only. Your account does not have rider access.
                </p>
                <button
                    type="button"
                    className="dx-btn dx-btn-primary"
                    onClick={() => { window.location.href = import.meta.env.BASE_URL; }}
                >
                    Back to rider login
                </button>
            </div>
        );
    }

    return children;
};

function App() {
    return (
        <AuthProvider>
            <Toaster
                position="top-right"
                toastOptions={{
                    duration: 3000,
                    style: { background: 'var(--color-surface)', color: 'var(--color-soft-white)', border: '1px solid rgba(212,175,55,0.35)', maxWidth: 'calc(100vw - 2rem)' },
                    success: { duration: 3000 },
                    error: { duration: 4000 },
                }}
            />
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/setup-account" element={<StaffSetup />} />

                <Route path="/" element={
                    <AuthGuard>
                        <RiderProvider>
                            <RiderLayout />
                        </RiderProvider>
                    </AuthGuard>
                }>
                    <Route index element={<Dashboard />} />
                    <Route path="orders" element={<Orders />} />
                    <Route path="orders/:id" element={<OrderDetails />} />
                    <Route path="cash" element={<Cash />} />
                    <Route path="my-work" element={<MyWork />} />
                    <Route path="profile" element={<Profile />} />
                </Route>

                <Route path="*" element={<Navigate to="/" />} />
            </Routes>
        </AuthProvider>
    );
}

export default App;
