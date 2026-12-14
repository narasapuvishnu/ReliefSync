import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import OfflineBanner from '../components/OfflineBanner';
import StatusTimeline from '../components/StatusTimeline';
import { UrgencyBadge, StatusBadge } from '../components/StatusBadges';
import { offlineDb } from '../offline/db';
import { enqueueOfflineOperation, flushOfflineSyncQueue } from '../offline/syncEngine';
import api from '../services/api';

describe('ReliefSync Frontend UI & Offline Component Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the required offline banner when disconnected', () => {
    render(
      <OfflineBanner
        isOnline={false}
        pendingCount={2}
        lastSyncedAt="2026-12-14T10:00:00.000Z"
      />
    );
    expect(
      screen.getByText(
        /You are offline\. Saved assignments are available\. Pending updates will sync when connected\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/2 queued/i)).toBeInTheDocument();
  });

  it('renders status timeline and urgency/status accessibility labels', () => {
    render(
      <div>
        <UrgencyBadge urgency="Critical" />
        <StatusBadge status="En Route" />
        <StatusTimeline
          currentStatus="En Route"
          timeline={[
            { newStatus: 'Requested', remarks: 'SOS logged', timestamp: new Date().toISOString() },
            { newStatus: 'Assigned', remarks: 'Assigned Ravi', timestamp: new Date().toISOString() },
            { newStatus: 'En Route', remarks: 'Picked up supplies', timestamp: new Date().toISOString() },
          ]}
        />
      </div>
    );
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getAllByText('En Route').length).toBeGreaterThan(0);
    expect(screen.getByText('Live Status Audit Log')).toBeInTheDocument();
  });

  it('queues offline updates with idempotency keys and flushes them when online', async () => {
    const addSpy = vi.spyOn(offlineDb.syncQueue, 'add').mockResolvedValue(1);
    const getSpy = vi.spyOn(offlineDb.cachedTasks, 'get').mockResolvedValue({
      id: 'assign-1',
      userId: 'vol-1',
      deliveryStatus: 'accepted',
    });
    const putSpy = vi.spyOn(offlineDb.cachedTasks, 'put').mockResolvedValue('assign-1');

    const queued = await enqueueOfflineOperation({
      userId: 'vol-1',
      operationType: 'start_delivery',
      targetId: 'assign-1',
    });

    expect(queued.idempotencyKey).toMatch(/^start_delivery-/);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledWith('assign-1');
    expect(putSpy).toHaveBeenCalled();

    // Mock online flush
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    vi.spyOn(offlineDb.syncQueue, 'where').mockReturnValue({
      equals: () => ({
        and: () => ({
          toArray: async () => [{ ...queued, localId: 1 }],
        }),
      }),
    });
    const updateSpy = vi.spyOn(offlineDb.syncQueue, 'update').mockResolvedValue(1);
    const metaPutSpy = vi.spyOn(offlineDb.offlineMeta, 'put').mockResolvedValue('lastSynced_vol-1');
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        syncedAt: '2026-12-14T12:00:00.000Z',
        results: [{ idempotencyKey: queued.idempotencyKey, status: 'applied', message: 'Synced' }],
      },
    });

    const flushRes = await flushOfflineSyncQueue('vol-1');
    expect(postSpy).toHaveBeenCalledWith('/sync', expect.any(Object));
    expect(updateSpy).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'synced' }));
    expect(metaPutSpy).toHaveBeenCalled();
    expect(flushRes.synced).toBe(1);
  });
});
