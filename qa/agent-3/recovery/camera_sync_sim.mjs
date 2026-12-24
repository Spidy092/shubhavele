#!/usr/bin/env node
/**
 * Agent 3: Independent synthetic camera sync & offline recovery simulator (NO hardware certified).
 * Tests invariants:
 * - Device enrollment & revocation
 * - Partial file rejection
 * - Duplicate filename with different bytes preserved separately
 * - Duplicate content digest deduplicated safely
 * - Two cameras, two concurrent events, repeated restart recovery
 * - Lost upload response reconciliation (idempotent receipt check)
 * - Corrupted queue record isolated without poisoning valid items
 * - Cloud availability NEVER reported true without verified remote receipt
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

class SyntheticCloudSink {
  constructor() {
    this.receipts = new Map(); // digest|eventId -> { receiptId, bytes, studioId, eventId }
    this.online = true;
    this.dropNextResponse = false;
  }
  upload({ studioId, eventId, filename, content, deviceRevoked }) {
    if (deviceRevoked) return { ok: false, code: 'device_revoked' };
    if (!this.online) return { ok: false, code: 'offline' };
    const digest = sha(content);
    const key = `${studioId}:${eventId}:${digest}`;
    if (!this.receipts.has(key)) {
      this.receipts.set(key, {
        receiptId: `rcpt-${this.receipts.size + 1}`,
        studioId,
        eventId,
        filename,
        digest,
        bytes: content.length,
        verifiedAt: Date.now(),
      });
    }
    const receipt = this.receipts.get(key);
    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new Error('simulated_network_drop_after_commit');
    }
    return { ok: true, receipt };
  }
  lookupReceipt({ studioId, eventId, digest }) {
    return this.receipts.get(`${studioId}:${eventId}:${digest}`) ?? null;
  }
}

class LocalSpoolQueue {
  constructor() {
    this.devices = new Map();
    this.items = new Map(); // queueId -> item
    this.corruptCount = 0;
  }
  enroll(deviceId, studioId) {
    this.devices.set(deviceId, { deviceId, studioId, revoked: false });
  }
  revoke(deviceId) {
    const d = this.devices.get(deviceId);
    if (d) d.revoked = true;
  }
  ingest({ deviceId, eventId, filename, content, isComplete = true }) {
    const device = this.devices.get(deviceId);
    if (!device || device.revoked) return { accepted: false, reason: 'device_unauthorized' };
    if (!isComplete || !content || content.length === 0) return { accepted: false, reason: 'partial_or_empty_file' };
    const digest = sha(content);
    const queueId = `${device.studioId}:${eventId}:${digest}`;
    if (this.items.has(queueId)) return { accepted: true, deduplicated: true, queueId, state: this.items.get(queueId).state };
    this.items.set(queueId, {
      queueId,
      studioId: device.studioId,
      eventId,
      deviceId,
      filename,
      digest,
      content,
      state: 'queued',
      cloudAvailable: false,
      receiptId: null,
      attempts: 0,
    });
    return { accepted: true, deduplicated: false, queueId, state: 'queued' };
  }
  injectCorruptRecord() {
    this.items.set('corrupt-1', null);
  }
  restartAndDrain(sink) {
    const report = { uploaded: 0, reconciled: 0, failed: 0, isolatedCorrupt: 0 };
    for (const [id, item] of this.items.entries()) {
      if (!item || typeof item.digest !== 'string') {
        this.corruptCount++;
        report.isolatedCorrupt++;
        this.items.delete(id);
        continue;
      }
      if (item.cloudAvailable && item.receiptId) continue;
      // Always reconcile against remote receipt before retrying upload.
      if (sink.online) {
        const existing = sink.lookupReceipt({ studioId: item.studioId, eventId: item.eventId, digest: item.digest });
        if (existing && existing.bytes === item.content.length) {
          item.receiptId = existing.receiptId;
          item.state = 'verified';
          item.cloudAvailable = true;
          report.reconciled++;
          continue;
        }
      }
      const device = this.devices.get(item.deviceId);
      item.attempts++;
      try {
        const res = sink.upload({
          studioId: item.studioId,
          eventId: item.eventId,
          filename: item.filename,
          content: item.content,
          deviceRevoked: !device || device.revoked,
        });
        if (res.ok && res.receipt?.receiptId && res.receipt.bytes === item.content.length) {
          item.receiptId = res.receipt.receiptId;
          item.state = 'verified';
          item.cloudAvailable = true;
          report.uploaded++;
        } else {
          item.cloudAvailable = false;
          item.state = res.code === 'device_revoked' ? 'blocked_revoked' : 'queued';
          report.failed++;
        }
      } catch {
        // Uncertain outcome: NEVER mark cloudAvailable=true!
        item.cloudAvailable = false;
        item.state = 'needs_reconcile';
        report.failed++;
      }
    }
    return report;
  }
}

test('synthetic camera sync enforces partial rejection, duplicate-name separation, and content dedup', () => {
  const q = new LocalSpoolQueue();
  q.enroll('cam-a', 'st-1');
  q.enroll('cam-b', 'st-1');
  assert.deepEqual(q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'PARTIAL.TMP', content: Buffer.from('abc'), isComplete: false }), { accepted: false, reason: 'partial_or_empty_file' });
  const r1 = q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'IMG_0001.JPG', content: Buffer.from('camera-a-bytes') });
  const r2 = q.ingest({ deviceId: 'cam-b', eventId: 'ev-1', filename: 'IMG_0001.JPG', content: Buffer.from('camera-b-bytes') });
  const r3 = q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'COPY_OF_A.JPG', content: Buffer.from('camera-a-bytes') });
  assert.equal(r1.deduplicated, false);
  assert.equal(r2.deduplicated, false);
  assert.notEqual(r1.queueId, r2.queueId);
  assert.equal(r3.deduplicated, true);
  assert.equal(q.items.size, 2);
});

test('synthetic camera sync isolates lost response, offline outage, corrupt row, and repeated restarts without false cloudAvailable', () => {
  const sink = new SyntheticCloudSink();
  const q = new LocalSpoolQueue();
  q.enroll('cam-a', 'st-1');
  q.enroll('cam-b', 'st-2');
  const a = q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'A1.JPG', content: Buffer.from('bytes-a1') });
  const b = q.ingest({ deviceId: 'cam-b', eventId: 'ev-2', filename: 'B1.JPG', content: Buffer.from('bytes-b1') });
  q.injectCorruptRecord();

  // Offline restart
  sink.online = false;
  const off = q.restartAndDrain(sink);
  assert.equal(off.isolatedCorrupt, 1);
  assert.equal(q.items.get(a.queueId).cloudAvailable, false);
  assert.equal(q.items.get(b.queueId).cloudAvailable, false);

  // Back online, drop first response after server commit
  sink.online = true;
  sink.dropNextResponse = true;
  const r1 = q.restartAndDrain(sink);
  assert.equal(r1.failed, 1);
  assert.equal(q.items.get(a.queueId).cloudAvailable, false);
  assert.equal(q.items.get(a.queueId).state, 'needs_reconcile');
  assert.equal(q.items.get(b.queueId).cloudAvailable, true);

  // Second restart reconciles committed receipt without duplicate sink entry
  const r2 = q.restartAndDrain(sink);
  assert.equal(r2.reconciled, 1);
  assert.equal(r2.uploaded, 0);
  assert.equal(q.items.get(a.queueId).cloudAvailable, true);
  assert.equal(sink.receipts.size, 2);
});

test('synthetic camera sync blocks revoked device ingest and pending upload', () => {
  const sink = new SyntheticCloudSink();
  const q = new LocalSpoolQueue();
  q.enroll('cam-a', 'st-1');
  const pending = q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'A2.JPG', content: Buffer.from('bytes-a2') });
  q.revoke('cam-a');
  assert.deepEqual(q.ingest({ deviceId: 'cam-a', eventId: 'ev-1', filename: 'A3.JPG', content: Buffer.from('bytes-a3') }), { accepted: false, reason: 'device_unauthorized' });
  const drain = q.restartAndDrain(sink);
  assert.equal(drain.failed, 1);
  assert.equal(q.items.get(pending.queueId).state, 'blocked_revoked');
  assert.equal(q.items.get(pending.queueId).cloudAvailable, false);
  assert.equal(sink.receipts.size, 0);
});
