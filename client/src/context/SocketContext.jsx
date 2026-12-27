import { useCallback, useEffect, useState } from 'react';
import { SocketContext } from '../hooks/useSocket';
import { useProfile } from '../hooks/useAuth';
import socket, { connectSocket, disconnectSocket } from '../services/socketService';
import toast from 'react-hot-toast';

/** The live connection. `siteUpdate` changes when pages should load again. */
export const SocketProvider = ({ children }) => {
  const { profile, isSignedIn } = useProfile();
  const [siteUpdate, setSiteUpdate] = useState(null);
  const userId = isSignedIn ? profile?._id : undefined;
  const refresh = useCallback((type) => setSiteUpdate({ type, timestamp: Date.now() }), []);

  useEffect(() => {
    if (!userId) return undefined;
    const onOrder = () => refresh('orderUpdate');
    const onChange = (data) => {
      refresh(data.type);
      if (data.type === 'menuUpdate') toast('The menu has changed', { id: 'menu-changed' });
    };
    socket.on('orderUpdate', onOrder);
    socket.on('adminAction', onChange);
    connectSocket(userId);
    return () => {
      socket.off('orderUpdate', onOrder);
      socket.off('adminAction', onChange);
      disconnectSocket();
    };
  }, [userId, refresh]);

  return <SocketContext.Provider value={{ siteUpdate, refresh, socket }}>{children}</SocketContext.Provider>;
};
