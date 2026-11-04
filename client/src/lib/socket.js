/**
 * PulseLink Socket.io Client Singleton
 */

import { io } from 'socket.io-client';

const SOCKET_SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:5000';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_SERVER_URL, {
      autoConnect: true,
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
  }

  return socketInstance;
}

export default getSocket;
