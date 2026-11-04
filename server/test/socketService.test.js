import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initSocket,
  getSocketIo,
  emitAlertCreated,
  emitAlertAccepted,
  emitAlertCancelled,
  emitAlertFulfilled,
  emitStockUpdated,
  emitDonationConfirmed,
  emitDonorNoShow
} from '../src/services/socketService.js';

test('SocketService Suite: Room subscriptions and event emissions', async (t) => {
  const emittedEvents = [];
  const roomEmissions = [];

  const mockIo = {
    on(event, handler) {
      this.connectionHandler = handler;
    },
    emit(event, data) {
      emittedEvents.push({ event, data });
    },
    to(room) {
      return {
        emit(event, data) {
          roomEmissions.push({ room, event, data });
        }
      };
    }
  };

  initSocket(mockIo);
  assert.equal(getSocketIo(), mockIo);

  await t.test('Client connects and joins/leaves rooms', () => {
    const joined = [];
    const left = [];
    const clientHandlers = {};

    const mockSocket = {
      join(room) { joined.push(room); },
      leave(room) { left.push(room); },
      on(event, fn) { clientHandlers[event] = fn; }
    };

    mockIo.connectionHandler(mockSocket);

    // Test joining hospital room
    clientHandlers['join:hospital']('hosp-123');
    assert.deepEqual(joined, ['hospital:hosp-123']);

    // Test leaving hospital room
    clientHandlers['leave:hospital']('hosp-123');
    assert.deepEqual(left, ['hospital:hosp-123']);

    // Test joining alert room
    clientHandlers['join:alert']('alert-456');
    assert.ok(joined.includes('alert:alert-456'));

    // Test leaving alert room
    clientHandlers['leave:alert']('alert-456');
    assert.ok(left.includes('alert:alert-456'));

    // Test donor room
    clientHandlers['join:donor']('donor-789');
    assert.ok(joined.includes('donor:donor-789'));
  });

  await t.test('Emits alert:created event', () => {
    emittedEvents.length = 0;
    roomEmissions.length = 0;

    emitAlertCreated({
      id: 'alert-1',
      hospital_id: 'hosp-1',
      blood_type: 'O-',
      units_needed: 2,
      urgency: 'critical',
      status: 'matching'
    });

    assert.equal(emittedEvents.length, 1);
    assert.equal(emittedEvents[0].event, 'alert:created');
    assert.equal(emittedEvents[0].data.alertId, 'alert-1');
    assert.equal(emittedEvents[0].data.bloodType, 'O-');
    assert.ok(roomEmissions.some(r => r.room === 'hospital:hosp-1'));
  });

  await t.test('Emits alert:accepted and alert:fulfilled events', () => {
    emittedEvents.length = 0;
    roomEmissions.length = 0;

    emitAlertAccepted('alert-1', {
      donorId: 'donor-1',
      etaMinutes: 25,
      hospitalId: 'hosp-1',
      isFullyFulfilled: true
    });

    assert.ok(emittedEvents.some(e => e.event === 'alert:accepted'));
    assert.ok(roomEmissions.some(r => r.room === 'alert:alert-1' && r.event === 'alert:accepted'));

    emitAlertFulfilled('alert-1', { hospitalId: 'hosp-1' });
    assert.ok(emittedEvents.some(e => e.event === 'alert:fulfilled'));
    assert.ok(roomEmissions.some(r => r.room === 'hospital:hosp-1' && r.event === 'alert:fulfilled'));
  });

  await t.test('Emits stock:updated event', () => {
    emittedEvents.length = 0;
    roomEmissions.length = 0;

    emitStockUpdated('hosp-1', { bloodType: 'A+', unitsAvailable: 10 });
    assert.ok(emittedEvents.some(e => e.event === 'stock:updated'));
    assert.ok(roomEmissions.some(r => r.room === 'hospital:hosp-1' && r.event === 'stock:updated'));
  });

  await t.test('Emits donation:confirmed and donor:no_show events', () => {
    emittedEvents.length = 0;
    roomEmissions.length = 0;

    emitDonationConfirmed('alert-1', { donorId: 'donor-1', unitsDonated: 1, hospitalId: 'hosp-1' });
    assert.ok(emittedEvents.some(e => e.event === 'donation:confirmed'));

    emitDonorNoShow('alert-1', { donorId: 'donor-1', reason: 'Unreachable' });
    assert.ok(emittedEvents.some(e => e.event === 'donor:no_show'));
  });
});
