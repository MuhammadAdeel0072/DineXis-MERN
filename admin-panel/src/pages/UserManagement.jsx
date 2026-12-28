import { useState, useEffect } from 'react';
import api from '../services/api';
import { Mail, Shield, ShieldCheck, Star, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import PointsDialog from '../components/PointsDialog';

const UserManagement = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [points, setPoints] = useState(null); // whose points are open

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      const { data } = await api.get('/users');
      setUsers(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      console.error('Failed to fetch users', err);
      setError(err.response?.data?.message || 'Could not load users.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 md:space-y-10"
    >
      <header>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">User <span className="text-gold">Directory</span></h1>
        <p className="text-muted mt-2 text-sm">Registered customers and their loyalty points.</p>
      </header>

      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{error}</p>
          <button type="button" onClick={() => { setLoading(true); fetchUsers(); }} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <div className="glass rounded-[32px] border border-white/5 overflow-hidden shadow-2xl">
        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Registered users with role, loyalty points and join date</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                <th scope="col" className="text-left py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Customer Name</th>
                <th scope="col" className="text-center py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">User Role</th>
                <th scope="col" className="text-center py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Loyalty</th>
                <th scope="col" className="text-left py-6 px-4 sm:px-6 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Joined Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr><td colSpan="4" className="px-8 py-10"><div role="status" aria-label="Loading users" className="space-y-3"><div className="dx-skeleton h-14" /><div className="dx-skeleton h-14" /><span className="sr-only">Loading users…</span></div></td></tr>
              ) : users.length === 0 ? (
                <tr><td colSpan="4" className="dx-empty">{error ? 'Users could not be loaded.' : 'No users registered yet. Customers who sign up will appear here.'}</td></tr>
              ) : (
                <AnimatePresence>
                  {users.map((user) => (
                    <motion.tr 
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      key={user._id} 
                      className="hover:bg-white/[0.02] transition-colors group"
                    >
                      <td className="px-4 sm:px-8 py-6 sm:py-8">
                        <div className="flex items-center gap-3 sm:gap-5">
                          <div className="w-10 h-10 sm:w-14 sm:h-14 shrink-0 rounded-xl sm:rounded-2xl bg-gold/10 flex items-center justify-center border border-gold/20 text-gold font-serif font-bold text-base sm:text-xl group-hover:bg-gold group-hover:text-charcoal transition-all duration-500">
                            {user.firstName ? user.firstName[0] : 'U'}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-soft-white text-base sm:text-lg tracking-tight break-words">{user.firstName} {user.lastName}</p>
                            <p className="text-soft-white/40 text-xs mt-1 flex items-center gap-2 break-all">
                              <Mail className="w-3 h-3 shrink-0 text-gold/40" />
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8 text-center">
                        <span className={`dx-badge ${user.role === 'admin' ? 'dx-badge-gold' : ''}`}>
                          {user.role === 'admin' ? (
                            <>
                              <ShieldCheck className="w-3 h-3 sm:w-4 sm:h-4 text-gold" />
                              <span className="text-xs font-bold text-gold uppercase tracking-widest">Admin</span>
                            </>
                          ) : (
                            <>
                              <Shield className="w-3 h-3 sm:w-4 sm:h-4 text-soft-white/30" />
                              <span className="text-xs font-bold text-muted uppercase tracking-widest">User</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8 text-center">
                        <div className="flex flex-col items-center">
                          <div className="flex items-center gap-1 sm:gap-1.5 text-gold mb-1">
                            <Star className="w-3 h-3 sm:w-4 sm:h-4 fill-gold/20" />
                            <span className="font-bold text-base sm:text-lg">{user.loyaltyPoints || 0}</span>
                          </div>
                          <span className="text-[10px] font-bold text-muted uppercase tracking-[0.15em]">
                            {user.loyaltyTier || 'Bronze'} Tier
                          </span>
                          <button type="button" onClick={() => setPoints(user)} aria-label={`Points of ${user.firstName}, ${user.email}`} className="text-sm font-semibold text-gold underline-offset-4 hover:underline">See points</button>
                        </div>
                      </td>
                      <td className="px-4 sm:px-8 py-6 sm:py-8 text-soft-white/40 font-mono text-xs whitespace-nowrap">
                        {new Date(user.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {points && <PointsDialog user={points} onClose={() => setPoints(null)} onChanged={fetchUsers} />}
    </motion.div>
  );
};

export default UserManagement;
