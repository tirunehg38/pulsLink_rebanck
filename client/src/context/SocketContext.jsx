/**
 * PulseLink Socket.io Telemetry Context
 * Synchronizes room subscriptions and event broadcasts with role-based authorization.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { getSocket, disconnectSocket } from '../lib/socket.js';
import { useAuth } from './AuthContext.jsx';
import { supabase } from '../lib/supabase.js';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user, session, hospitalId, profile, isDonor, isStaff, isAdmin } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [socketError, setSocketError] = useState(null);
  const socketRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function setupSocket() {
      if (!user) {
        disconnectSocket();
        socketRef.current = null;
        if (active) {
          setSocket(null);
          setIsConnected(false);
        }
        return;
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token || null;
        const currentSocket = getSocket(token);
        socketRef.current = currentSocket;
        if (active) {
          setSocket(currentSocket);
        }

        function onConnect() {
          if (active) {
            setIsConnected(true);
            setSocketError(null);
          }
        }

        function onDisconnect() {
          if (active) {
            setIsConnected(false);
          }
        }

        function onConnectError(err) {
          if (active) {
            console.warn('[SocketContext] Connection error:', err.message);
            setSocketError(err.message);
            setIsConnected(false);
          }
        }

        function onSubscriptionDenied(data) {
          console.warn('[SocketContext] Subscription denied:', data);
        }

        currentSocket.on('connect', onConnect);
        currentSocket.on('disconnect', onDisconnect);
        currentSocket.on('connect_error', onConnectError);
        currentSocket.on('subscription:denied', onSubscriptionDenied);

        if (currentSocket.connected && active) {
          setIsConnected(true);
        }

        return () => {
          currentSocket.off('connect', onConnect);
          currentSocket.off('disconnect', onDisconnect);
          currentSocket.off('connect_error', onConnectError);
          currentSocket.off('subscription:denied', onSubscriptionDenied);
        };
      } catch (err) {
        if (active) setSocketError(err.message);
      }
    }

    const cleanupPromise = setupSocket();

    return () => {
      active = false;
      cleanupPromise.then(cleanup => cleanup && cleanup());
    };
  }, [user]);

  // Push refreshed JWTs to an active socket connection
  useEffect(() => {
    if (user && session?.access_token && socketRef.current) {
      getSocket(session.access_token);
    }
  }, [user, session?.access_token]);

  // Join authorized hospital room for staff
  useEffect(() => {
    const socket = socketRef.current;
    if (isConnected && socket && hospitalId && (isStaff || isAdmin)) {
      socket.emit('join:hospital', hospitalId);
      return () => {
        socket.emit('leave:hospital', hospitalId);
      };
    }
  }, [isConnected, hospitalId, isStaff, isAdmin]);

  // Join authorized donor room for donors
  useEffect(() => {
    const socket = socketRef.current;
    const donorId = profile?.donor?.id;
    if (isConnected && socket && isDonor && donorId) {
      socket.emit('join:donor', donorId);
      return () => {
        socket.emit('leave:donor', donorId);
      };
    }
  }, [isConnected, isDonor, profile?.donor?.id]);

  const joinAlert = useCallback((alertId) => {
    if (alertId && socketRef.current) {
      socketRef.current.emit('join:alert', alertId);
    }
  }, []);

  const leaveAlert = useCallback((alertId) => {
    if (alertId && socketRef.current) {
      socketRef.current.emit('leave:alert', alertId);
    }
  }, []);

  const subscribe = useCallback((event, callback) => {
    if (!socketRef.current) return () => {};
    socketRef.current.on(event, callback);
    return () => socketRef.current?.off(event, callback);
  }, []);

  const value = {
    socket,
    isConnected,
    socketError,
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
