import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-for-reliefsync-integration-tests';

import app from '../app.js';
import { initSocketIO } from '../sockets/index.js';
import User from '../models/User.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import DistributionCenter from '../models/DistributionCenter.js';
import InventoryItem from '../models/InventoryItem.js';
import DeliveryVerification from '../models/DeliveryVerification.js';
import Notification from '../models/Notification.js';
import { runSeed } from '../scripts/seed.js';

let replSet;
let httpServer;
let adminAgent;
let citizenAgent;
let volunteerAgent;
let pendingVolunteerAgent;
let center;
let waterItem;
let adminUser;
let volunteerUser;
let volunteerProfile;
let pendingProfile;
let sosId;
let assignmentId;

beforeAll(async () => {
  const localMongod = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';
  const dbDir = path.resolve('node_modules/.test-mongod');
  fs.mkdirSync(dbDir, { recursive: true });
  process.env.TEMP = dbDir;
  process.env.TMP = dbDir;

  const binaryOpts = fs.existsSync(localMongod) ? { systemBinary: localMongod } : undefined;
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    ...(binaryOpts ? { binary: binaryOpts } : {}),
  });
  const uri = replSet.getUri();
  await mongoose.connect(uri);

  httpServer = http.createServer(app);
  initSocketIO(httpServer);

  adminAgent = request.agent(app);
  citizenAgent = request.agent(app);
  volunteerAgent = request.agent(app);
  pendingVolunteerAgent = request.agent(app);

  // Create seeded admin (cannot self-register as admin)
  const adminHash = await bcrypt.hash('AdminPass!2026', 10);
  adminUser = await User.create({
    name: 'Test Commander',
    email: 'admin@test.demo',
    phone: '+91-9000000001',
    passwordHash: adminHash,
    role: 'admin',
    city: 'Tirupati',
    isEmailVerified: true,
  });

  center = await DistributionCenter.create({
    name: 'Central Test Depot',
    code: 'TST-01',
    address: 'RTC Bus Stand, Tirupati',
    location: { type: 'Point', coordinates: [79.4232, 13.6295] },
  });

  waterItem = await InventoryItem.create({
    itemName: 'Drinking Water',
    category: 'Drinking Water',
    availableQuantity: 20,
    reservedQuantity: 0,
    unit: 'cases',
    minimumThreshold: 5,
    distributionCenter: center._id,
  });
}, 60000);

afterAll(async () => {
  if (httpServer) httpServer.close();
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

describe('ReliefSync End-to-End API Integration Tests', () => {
  it('blocks self-registration as admin and allows citizen & volunteer registration', async () => {
    const adminAttempt = await request(app).post('/api/auth/register').send({
      name: 'Rogue Admin',
      email: 'rogue@test.demo',
      phone: '+91-9000000099',
      password: 'Password123',
      role: 'admin',
    });
    expect(adminAttempt.status).toBe(403);

    const citRes = await citizenAgent.post('/api/auth/register').send({
      name: 'Citizen One',
      email: 'citizen1@test.demo',
      phone: '+91-9000000002',
      password: 'Password123',
      role: 'citizen',
      city: 'Tirupati',
    });
    expect(citRes.status).toBe(201);
    expect(citRes.body.user.role).toBe('citizen');

    const volRes = await volunteerAgent.post('/api/auth/register').send({
      name: 'Volunteer Ravi',
      email: 'vol1@test.demo',
      phone: '+91-9000000003',
      password: 'Password123',
      role: 'volunteer',
      city: 'Tirupati',
      skills: ['First Aid', 'Logistics'],
      transportationType: 'two_wheeler',
      locationConsent: true,
      coordinates: [79.42, 13.63],
    });
    expect(volRes.status).toBe(201);
    expect(volRes.body.user.volunteerProfile.verificationStatus).toBe('pending');
    volunteerUser = volRes.body.user;
    volunteerProfile = volRes.body.user.volunteerProfile;

    const pendRes = await pendingVolunteerAgent.post('/api/auth/register').send({
      name: 'Pending Vol',
      email: 'vol2@test.demo',
      phone: '+91-9000000004',
      password: 'Password123',
      role: 'volunteer',
      skills: ['First Aid'],
      locationConsent: true,
      coordinates: [79.421, 13.631],
    });
    expect(pendRes.status).toBe(201);
    pendingProfile = pendRes.body.user.volunteerProfile;
  });

  it('authenticates admin and enforces role-based access restrictions', async () => {
    const loginRes = await adminAgent.post('/api/auth/login').send({
      email: 'admin@test.demo',
      password: 'AdminPass!2026',
    });
    expect(loginRes.status).toBe(200);

    // Citizen cannot access admin SOS list or inventory
    const forbiddenSOS = await citizenAgent.get('/api/sos');
    expect(forbiddenSOS.status).toBe(403);

    const forbiddenInv = await citizenAgent.get('/api/inventory');
    expect(forbiddenInv.status).toBe(403);

    // Unapproved volunteer cannot go online
    const blockedOnline = await volunteerAgent
      .patch('/api/volunteers/availability')
      .send({ availability: 'available' });
    expect(blockedOnline.status).toBe(403);
  });

  it('approves volunteer, allows online toggle, and supports SOS creation + guest tracking', async () => {
    const approveRes = await adminAgent
      .patch(`/api/volunteers/${volunteerProfile._id}/verify`)
      .send({ status: 'approved' });
    expect(approveRes.status).toBe(200);

    const onlineRes = await volunteerAgent
      .patch('/api/volunteers/availability')
      .send({ availability: 'available' });
    expect(onlineRes.status).toBe(200);
    expect(onlineRes.body.availability).toBe('available');

    // Citizen creates SOS
    const sosRes = await citizenAgent.post('/api/sos').send({
      requesterName: 'Citizen One',
      contactNumber: '+91-9000000002',
      requesterEmail: 'citizen1@test.demo',
      emergencyType: 'Flood',
      urgency: 'Critical',
      affectedPeople: 4,
      address: 'Korlagunta, Tirupati',
      coordinates: [79.425, 13.628],
      requiredItems: [{ itemName: 'Drinking Water', quantity: 5, unit: 'cases' }],
    });
    expect(sosRes.status).toBe(201);
    sosId = sosRes.body.sosRequest._id;

    // Admin notification was generated
    const adminNotifs = await Notification.find({ recipient: adminUser._id });
    expect(adminNotifs.length).toBeGreaterThan(0);

    // Quick guest SOS returns private trackingToken
    const guestRes = await request(app).post('/api/sos').send({
      requesterName: 'Guest Victim',
      contactNumber: '+91-9888877777',
      emergencyType: 'Medical Emergency',
      urgency: 'High',
      affectedPeople: 1,
      address: 'Alipiri Gate, Tirupati',
      coordinates: [79.406, 13.652],
      requiredItems: [{ itemName: 'First Aid Kits', quantity: 1, unit: 'kits' }],
    });
    expect(guestRes.status).toBe(201);
    expect(guestRes.body.trackingToken).toBeTruthy();

    // Guest tracking without token is denied; with token succeeds
    const deniedTrack = await request(app).get(`/api/sos/${guestRes.body.sosRequest.requestId}`);
    expect(deniedTrack.status).toBe(403);
    const okTrack = await request(app).get(
      `/api/sos/${guestRes.body.sosRequest.requestId}?token=${guestRes.body.trackingToken}`
    );
    expect(okTrack.status).toBe(200);
  });

  it('recommends only verified available volunteers and prevents inventory shortages & concurrent assignments', async () => {
    const recRes = await adminAgent.get(`/api/volunteers/recommend/${sosId}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendations.length).toBe(1);
    expect(recRes.body.recommendations[0].name).toBe('Volunteer Ravi');
    expect(recRes.body.recommendations[0].matchingScore).toBeGreaterThan(50);

    // Ensure pending volunteer is NOT recommended
    const hasPending = recRes.body.recommendations.some(
      (r) => String(r.profileId) === String(pendingProfile._id)
    );
    expect(hasPending).toBe(false);

    // Inventory shortage handling (request 999 when only 20 available)
    const shortageRes = await adminAgent.post('/api/assignments').send({
      sosRequestId: sosId,
      volunteerId: volunteerUser._id,
      distributionCenterId: center._id,
      allocatedItems: [{ inventoryItem: waterItem._id, quantity: 999 }],
    });
    expect(shortageRes.status).toBe(409);

    // Valid assignment & inventory reservation
    const assignRes = await adminAgent.post('/api/assignments').send({
      sosRequestId: sosId,
      volunteerId: volunteerUser._id,
      distributionCenterId: center._id,
      allocatedItems: [{ inventoryItem: waterItem._id, quantity: 5 }],
    });
    expect(assignRes.status).toBe(201);
    assignmentId = assignRes.body.assignment._id;

    const updatedWater = await InventoryItem.findById(waterItem._id);
    expect(updatedWater.availableQuantity).toBe(15);
    expect(updatedWater.reservedQuantity).toBe(5);

    // Concurrent assignment prevention
    const dupAssign = await adminAgent.post('/api/assignments').send({
      sosRequestId: sosId,
      volunteerId: volunteerUser._id,
    });
    expect([400, 409]).toContain(dupAssign.status);
  });

  it('enforces valid status transitions, handles offline sync idempotency, and prevents offline OTP completion', async () => {
    // Cannot skip Assigned -> Delivered directly
    const invalidJump = await adminAgent
      .patch(`/api/sos/${sosId}/status`)
      .send({ status: 'Delivered' });
    expect(invalidJump.status).toBe(400);

    // Sync queue: accept + start delivery + pending_otp_confirmation
    const syncPayload = {
      operations: [
        {
          idempotencyKey: 'key-accept-1',
          operationType: 'accept_assignment',
          targetId: assignmentId,
        },
        {
          idempotencyKey: 'key-start-1',
          operationType: 'start_delivery',
          targetId: assignmentId,
        },
        {
          idempotencyKey: 'key-otp-offline-1',
          operationType: 'pending_otp_confirmation',
          targetId: assignmentId,
        },
      ],
    };

    const syncRes = await volunteerAgent.post('/api/sync').send(syncPayload);
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.results[0].status).toBe('applied');
    expect(syncRes.body.results[1].status).toBe('applied');
    expect(syncRes.body.results[2].status).toBe('queued_for_verification');

    // Duplicate sync prevention
    const dupSync = await volunteerAgent.post('/api/sync').send({
      operations: [syncPayload.operations[1]],
    });
    expect(dupSync.status).toBe(200);
    expect(dupSync.body.results[0].deduplicated).toBe(true);
  });

  it('handles OTP generation, volunteer isolation, invalid/expired checks, and verified delivery', async () => {
    const genRes = await volunteerAgent.post(`/api/delivery/${assignmentId}/generate-otp`);
    expect(genRes.status).toBe(200);
    expect(genRes.body.otp).toBeUndefined();

    // Volunteer MUST NOT be able to fetch recipient OTP
    const volOtpPeek = await volunteerAgent.get(`/api/delivery/${assignmentId}/recipient-otp`);
    expect(volOtpPeek.status).toBe(403);

    // Citizen fetches recipient OTP
    const citOtpRes = await citizenAgent.get(`/api/delivery/${assignmentId}/recipient-otp`);
    expect(citOtpRes.status).toBe(200);
    expect(citOtpRes.body.otp).toMatch(/^\d{6}$/);
    const validOtp = citOtpRes.body.otp;

    // Invalid OTP attempt
    const wrongOtp = validOtp === '000000' ? '111111' : '000000';
    const failVerify = await volunteerAgent
      .post(`/api/delivery/${assignmentId}/verify-otp`)
      .send({ otp: wrongOtp });
    expect(failVerify.status).toBe(400);

    // Expired OTP rejection test
    await DeliveryVerification.updateOne(
      { assignment: assignmentId },
      { expiresAt: new Date(Date.now() - 1000) }
    );
    const expiredRes = await volunteerAgent
      .post(`/api/delivery/${assignmentId}/verify-otp`)
      .send({ otp: validOtp });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.message).toMatch(/expired/i);

    // Restore future expiry and verify valid OTP
    await DeliveryVerification.updateOne(
      { assignment: assignmentId },
      { expiresAt: new Date(Date.now() + 300000) }
    );
    const okVerify = await volunteerAgent
      .post(`/api/delivery/${assignmentId}/verify-otp`)
      .send({ otp: validOtp });
    expect(okVerify.status).toBe(200);
    expect(okVerify.body.sosRequest.status).toBe('Delivered');

    // Reserved inventory deducted and volunteer completedDeliveries incremented
    const finalWater = await InventoryItem.findById(waterItem._id);
    expect(finalWater.availableQuantity).toBe(15);
    expect(finalWater.reservedQuantity).toBe(0);

    const updatedVol = await VolunteerProfile.findById(volunteerProfile._id);
    expect(updatedVol.completedDeliveries).toBe(1);
    expect(updatedVol.activeAssignmentCount).toBe(0);
    expect(updatedVol.availability).toBe('available');
  });

  it('seeds Tirupati demo dataset and serves real-DB public stats, health, and analytics', async () => {
    const summary = await runSeed();
    expect(summary.counts.users).toBe(41);
    expect(summary.counts.centers).toBe(5);
    expect(summary.counts.sosRequests).toBe(30);

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('healthy');

    const pubRes = await request(app).get('/api/public/stats');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.stats.totalRequests).toBe(30);
    expect(pubRes.body.stats.verifiedVolunteers).toBe(15);

    const seededAdmin = request.agent(app);
    const loginRes = await seededAdmin.post('/api/auth/login').send({
      email: summary.adminEmail,
      password: process.env.SEED_ADMIN_PASSWORD || 'ReliefAdmin!2026',
    });
    expect(loginRes.status).toBe(200);

    const dashRes = await seededAdmin.get('/api/analytics/dashboard');
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.stats.totalSOS).toBe(30);
    expect(dashRes.body.stats.completedDeliveries).toBe(9);
  });
});
