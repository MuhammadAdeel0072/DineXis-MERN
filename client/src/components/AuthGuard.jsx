import { Link, useLocation } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Empty, Loading } from './ui';

const AuthGuard = ({ children }) => {
  const { isSignedIn, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <div className="dx-narrow py-8"><Loading label="Loading" /></div>;
  if (!isSignedIn) {
    return (
      <div className="dx-narrow py-8 md:py-4">
        <Empty icon={UserRound} title="Please sign in" action={<Link to="/signin" state={{ from: pathname + search }} className="dx-btn-primary">Sign in or join</Link>}>This page is yours alone. We email you a six-digit code, there is no password to remember.</Empty>
      </div>
    );
  }
  return children;
};

export default AuthGuard;
