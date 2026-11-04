/**
 * PulseLink Real-Time Socket.io Service
 * Manages WebSocket connections, room subscriptions, and real-time event broadcasting.
 */

let ioInstance = null;

export function initSocket(io) {
  ioInstance = io;

  io.on('connection', (socket) => {
    // Room subscription for hospital staff dashboards
    socket.on('join:hospital', (hospitalId) => {
      if (typeof hospitalId === 'string' && hospitalId.trim()) {
        socket.join(`hospital:${hospitalId.trim()}`);
      }
    });

    socket.on('leave:hospital', (hospitalId) => {
      if (typeof hospitalId === 'string' && hospitalId.trim()) {
        socket.leave(`hospital:${hospitalId.trim()}`);
      }
    });

    // Room subscription for live tracking of a specific emergency alert
    socket.on('join:alert', (alertId) => {
      if (typeof alertId === 'string' && alertId.trim()) {
        socket.join(`alert:${alertId.trim()}`);
      }
    });

    socket.on('leave:alert', (alertId) => {
      if (typeof alertId === 'string' && alertId.trim()) {
        socket.leave(`alert:${alertId.trim()}`);
      }
    });

    // Room subscription for individual donor updates
    socket.on('join:donor', (donorId) => {
      if (typeof donorId === 'string' && donorId.trim()) {
        socket.join(`donor:${donorId.trim()}`);
      }
    });

    socket.on('leave:donor', (donorId) => {
      if (typeof donorId === 'string' && donorId.trim()) {
        socket.leave(`donor:${donorId.trim()}`);
      }
    });
  });

  return ioInstance;
}

export function getSocketIo() {
  return ioInstance;
}

/**
 * Emit new alert creation to hospital staff and nearby monitoring dashboards
 */
export function emitAlertCreated(alert) {
  if (!ioInstance) return;
  const payload = {
    alertId: alert.id,
    hospitalId: alert.hospital_id,
    bloodType: alert.blood_type,
    unitsNeeded: alert.units_needed,
    urgency: alert.urgency,
    status: alert.status,
    createdAt: alert.created_at || new Date().toISOString()
  };

  ioInstance.emit('alert:created', payload);
  if (alert.hospital_id) {
    ioInstance.to(`hospital:${alert.hospital_id}`).emit('alert:created', payload);
  }
}

/**
 * Emit donor acceptance event with ETA to the alert room and hospital room
 */
export function emitAlertAccepted(alertId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    alertId,
    donorId: data.donorId,
    etaMinutes: data.etaMinutes,
    responseSource: data.responseSource || 'web',
    timestamp: new Date().toISOString(),
    isFullyFulfilled: data.isFullyFulfilled ?? true
  };

  ioInstance.to(`alert:${alertId}`).emit('alert:accepted', payload);
  ioInstance.emit('alert:accepted', payload);
  if (data.hospitalId) {
    ioInstance.to(`hospital:${data.hospitalId}`).emit('alert:accepted', payload);
  }
}

/**
 * Emit alert cancellation event
 */
export function emitAlertCancelled(alertId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    alertId,
    hospitalId: data.hospitalId,
    reason: data.reason || 'Cancelled by dispatcher',
    cancelledAt: new Date().toISOString()
  };

  ioInstance.to(`alert:${alertId}`).emit('alert:cancelled', payload);
  ioInstance.emit('alert:cancelled', payload);
  if (data.hospitalId) {
    ioInstance.to(`hospital:${data.hospitalId}`).emit('alert:cancelled', payload);
  }
}

/**
 * Emit alert fulfillment event
 */
export function emitAlertFulfilled(alertId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    alertId,
    hospitalId: data.hospitalId,
    fulfilledAt: new Date().toISOString()
  };

  ioInstance.to(`alert:${alertId}`).emit('alert:fulfilled', payload);
  ioInstance.emit('alert:fulfilled', payload);
  if (data.hospitalId) {
    ioInstance.to(`hospital:${data.hospitalId}`).emit('alert:fulfilled', payload);
  }
}

/**
 * Emit blood inventory level updates
 */
export function emitStockUpdated(hospitalId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    hospitalId,
    bloodType: data.bloodType,
    unitsAvailable: data.unitsAvailable,
    inventory: data.inventory,
    updatedAt: new Date().toISOString()
  };

  ioInstance.to(`hospital:${hospitalId}`).emit('stock:updated', payload);
  ioInstance.emit('stock:updated', payload);
}

/**
 * Emit clinical donation confirmation
 */
export function emitDonationConfirmed(alertId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    alertId,
    donorId: data.donorId,
    unitsDonated: data.unitsDonated || 1,
    hospitalId: data.hospitalId,
    confirmedAt: new Date().toISOString()
  };

  ioInstance.to(`alert:${alertId}`).emit('donation:confirmed', payload);
  ioInstance.emit('donation:confirmed', payload);
  if (data.hospitalId) {
    ioInstance.to(`hospital:${data.hospitalId}`).emit('donation:confirmed', payload);
  }
}

/**
 * Emit donor no-show notification
 */
export function emitDonorNoShow(alertId, data = {}) {
  if (!ioInstance) return;
  const payload = {
    alertId,
    donorId: data.donorId,
    reason: data.reason,
    alertReopened: data.alertReopened ?? false,
    timestamp: new Date().toISOString()
  };

  ioInstance.to(`alert:${alertId}`).emit('donor:no_show', payload);
  ioInstance.emit('donor:no_show', payload);
}
