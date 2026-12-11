/**
 * PulseLink Socket.io Client Singleton
 * Synchronizes WebSocket telemetry with Supabase Auth credentials.
 */

import { io } from 'socket.io-client';

const SOCKET_SERVER_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:5000').trim().replace(/\/+$/, '');

let socketInstance = null;

export function getSocket(token = null) {
  if (!socketInstance) {
    socketInstance = io(SOCKET_SERVER_URL, {
      autoConnect: true,
      auth: token ? { token } : {},
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ['websocket', 'polling']
    });

    socketInstance.on('connect', () => {
      console.info('[Socket.io] Connected to PulseLink telemetry:', socketInstance.id);
    });

    socketInstance.on('disconnect', (reason) => {
      console.warn('[Socket.io] Disconnected from telemetry:', reason);
    });

    socketInstance.on('connect_error', (error) => {
      console.warn('[Socket.io] Connection error:', error.message);
    });
  } else if (token && socketInstance.auth?.token !== token) {
    socketInstance.auth = { token };
    if (socketInstance.connected) {
      socketInstance.emit('auth:refresh', { token });
    }
  }

  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    try {
      socketInstance.removeAllListeners();
      socketInstance.disconnect();
    } catch (err) {
      console.warn('[Socket.io] Error during disconnection:', err);
    }
    socketInstance = null;
  }
}

export default getSocket;
