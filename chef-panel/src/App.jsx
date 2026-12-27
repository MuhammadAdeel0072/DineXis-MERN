import { Routes, Route, Navigate } from "react-router-dom";
import ChefLayout from "./components/ChefLayout";
import Dashboard from "./pages/Dashboard";
import ActiveOrders from "./pages/ActiveOrders";
import OrderDetails from "./pages/OrderDetails";
import ReadyQueue from "./pages/ReadyQueue";
import Alerts from "./pages/Alerts";
import Availability from "./pages/Availability";
import Stock from "./pages/Stock";
import MyWork from "./pages/MyWork";
import Settings from "./pages/Settings";
import Login from "./pages/Login";
import StaffSetup from "./pages/StaffSetup";

import { AlertProvider } from "./context/AlertContext";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./hooks/useAuth";
import { OrderProvider } from "./context/OrderContext";
import { Toaster } from "react-hot-toast";

const ProtectedRoute = ({ children }) => {
  const { isSignedIn, isLoaded } = useAuth();
  
  if (!isLoaded) return (
    <div className="min-h-dvh bg-charcoal flex items-center justify-center" role="status" aria-label="Loading chef app">
      <div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin" aria-hidden="true"></div>
    </div>
  );
  
  if (!isSignedIn) return <Navigate to="/login" />;
  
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
        
        <Route element={
          <ProtectedRoute>
            <AlertProvider>
              <OrderProvider>
                <ChefLayout />
              </OrderProvider>
            </AlertProvider>
          </ProtectedRoute>
        }>
          <Route path="/" element={<Dashboard />} />
          <Route path="/orders" element={<ActiveOrders />} />

          <Route path="/orders/:id" element={<OrderDetails />} />
          <Route path="/ready" element={<ReadyQueue />} />
          <Route path="/availability" element={<Availability />} />
          <Route path="/stock" element={<Stock />} />
          <Route path="/my-work" element={<MyWork />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

export default App;

