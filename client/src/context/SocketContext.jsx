import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Offline or unauthenticated
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      disconnectSocket();
      setSocket(null);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    fetchNotifications();
    const s = connectSocket();
    setSocket(s);

    const handleNewNotif = (notif) => {
      setNotifications((prev) => [notif, ...prev].slice(0, 60));
      setUnreadCount((c) => c + 1);

      const toastMsg = `${notif.title}: ${notif.message}`;
      if (notif.severity === 'critical') {
        toast.error(toastMsg, { duration: 6000 });
      } else if (notif.severity === 'success') {
        toast.success(toastMsg);
      } else {
        toast(toastMsg);
      }

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(notif.title, { body: notif.message });
        } catch {
          // Ignore browser notification errors
        }
      }
    };

    s.on('notification:new', handleNewNotif);

    return () => {
      s.off('notification:new', handleNewNotif);
    };
  }, [user, fetchNotifications]);

  const markAsRead = async (id) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  const markAllAsRead = async () => {
    await api.patch('/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const requestBrowserPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return window.Notification.requestPermission();
    }
    return 'denied';
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        notifications,
        unreadCount,
        fetchNotifications,
        markAsRead,
        markAllAsRead,
        requestBrowserPermission,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
