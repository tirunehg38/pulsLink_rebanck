/**
 * PulseLink Socket.io Telemetry Context
 * Synchronizes room subscriptions and event broadcasts across the frontend.
 */

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSocket } from '../lib/socket.js';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { hospitalId, profile, isDonor } = useAuth();
  const [isConnected, setIsConnected] = useState(false);
  const socket = getSocket();

  useEffect(() => {
    function onConnect() {
      setIsConnected(true);
    }
    function onDisconnect() {
      setIsConnected(false);
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    if (socket.connected) {
      setIsConnected(true);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  // Join hospital room when authenticated as hospital staff
  useEffect(() => {
    if (isConnected && hospitalId) {
      socket.emit('join:hospital', hospitalId);
      return () => {
        socket.emit('leave:hospital', hospitalId);
      };
    }
  }, [isConnected, hospitalId, socket]);

  // Join donor room when authenticated as donor
  useEffect(() => {
    const donorId = profile?.donor?.id;
    if (isConnected && isDonor && donorId) {
      socket.emit('join:donor', donorId);
      return () => {
        socket.emit('leave:donor', donorId);
      };
    }
  }, [isConnected, isDonor, profile?.donor?.id, socket]);

  const joinAlert = useCallback((alertId) => {
    if (alertId) socket.emit('join:alert', alertId);
  }, [socket]);

  const leaveAlert = useCallback((alertId) => {
    if (alertId) socket.emit('leave:alert', alertId);
  }, [socket]);

  const subscribe = useCallback((event, callback) => {
    socket.on(event, callback);
    return () => socket.off(event, callback);
  }, [socket]);

  const value = {
    socket,
    isConnected,
    joinAlert,
    leaveAlert,
    subscribe
  };

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
}
