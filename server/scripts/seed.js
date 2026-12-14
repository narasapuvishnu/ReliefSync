import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import User from '../models/User.js';
import VolunteerProfile, { VOLUNTEER_SKILLS, TRANSPORTATION_TYPES } from '../models/VolunteerProfile.js';
import DistributionCenter from '../models/DistributionCenter.js';
import InventoryItem, { RELIEF_CATEGORIES } from '../models/InventoryItem.js';
import InventoryTransaction from '../models/InventoryTransaction.js';
import SOSRequest, { EMERGENCY_TYPES } from '../models/SOSRequest.js';
import Assignment from '../models/Assignment.js';
import DeliveryVerification from '../models/DeliveryVerification.js';
import StatusHistory from '../models/StatusHistory.js';
import Notification from '../models/Notification.js';
import ActivityLog from '../models/ActivityLog.js';
import SyncOperation from '../models/SyncOperation.js';
import { computeOtpDigest } from '../utils/crypto.js';
import { computePriorityScore } from '../services/statusService.js';

// Tirupati, Andhra Pradesh, India center: [79.4192, 13.6288]
const TIRUPATI_LOCATIONS = [
  { name: 'Alipiri Toll Gate', coords: [79.4065, 13.6525] },
  { name: 'SVIMS Campus Sector', coords: [79.4052, 13.6378] },
  { name: 'Tirupati Railway Station Zone', coords: [79.4195, 13.6286] },
  { name: 'Korlagunta Colony', coords: [79.4312, 13.6245] },
  { name: 'MR Palli Circle', coords: [79.4088, 13.6194] },
  { name: 'Renigunta Junction Sector', coords: [79.5112, 13.6352] },
  { name: 'Tiruchanur Padmavathi Puram', coords: [79.4508, 13.6064] },
  { name: 'Chandragiri Main Road', coords: [79.3182, 13.5835] },
  { name: 'Balaji Colony', coords: [79.4148, 13.6331] },
  { name: 'Bairagipatteda', coords: [79.4234, 13.6221] },
  { name: 'KT Road', coords: [79.4152, 13.6431] },
  { name: 'Karakambadi Road', coords: [79.4615, 13.6584] },
  { name: 'Kapila Theertham Road', coords: [79.4196, 13.6485] },
  { name: 'Avilala Tank Area', coords: [79.4165, 13.6012] },
  { name: 'Settipalli Ward', coords: [79.4622, 13.6214] },
];

const VOLUNTEER_NAMES = [
  'Ravi Kumar',
  'Priya Nair',
  'Karthik Reddy',
  'Ananya Sharma',
  'Suresh Babu',
  'Meena Kumari',
  'Vikram Naidu',
  'Deepika Rao',
  'Arjun Varma',
  'Lakshmi Narayana',
  'Harish Chowdary',
  'Sneha Patel',
  'Rohan Deshmukh',
  'Kavya Krishnan',
  'Manoj Verma',
  'Divya Sree',
  'Prakash Raju',
  'Neha Gupta',
  'Siddharth Iyer',
  'Tejaswini M',
];

const CITIZEN_NAMES = [
  'Venkatesh Rao',
  'Padmavathi Devi',
  'Ramesh Naidu',
  'Sujatha Reddy',
  'Nagaraju K',
  'Bhavani Prasad',
  'Kalyani M',
  'Subba Rao',
  'Anitha Kumari',
  'Srinivasulu P',
  'Rajeshwari T',
  'Mahesh Babu',
  'Geetha Rani',
  'Kishore Kumar',
  'Sandhya V',
  'Murali Mohan',
  'Usha Kiran',
  'Ganesh Acharya',
  'Revathi N',
  'Pavan Kalyan',
];

function jitterCoords([lng, lat], idx) {
  const angle = (idx * 137.5 * Math.PI) / 180;
  const dist = 0.004 + (idx % 5) * 0.003;
  return [
    Math.round((lng + Math.cos(angle) * dist) * 10000) / 10000,
    Math.round((lat + Math.sin(angle) * dist) * 10000) / 10000,
  ];
}

export async function runSeed() {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ReliefAdmin!2026';
  const volunteerPassword = process.env.SEED_VOLUNTEER_PASSWORD || 'ReliefVol!2026';
  const citizenPassword = process.env.SEED_CITIZEN_PASSWORD || 'ReliefCitizen!2026';
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'commander@reliefsync.demo';

  // Clear collections cleanly
  await Promise.all([
    User.deleteMany({}),
    VolunteerProfile.deleteMany({}),
    DistributionCenter.deleteMany({}),
    InventoryItem.deleteMany({}),
    InventoryTransaction.deleteMany({}),
    SOSRequest.deleteMany({}),
    Assignment.deleteMany({}),
    DeliveryVerification.deleteMany({}),
    StatusHistory.deleteMany({}),
    Notification.deleteMany({}),
    ActivityLog.deleteMany({}),
    SyncOperation.deleteMany({}),
  ]);

  const [adminHash, volHash, citHash] = await Promise.all([
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(volunteerPassword, 10),
    bcrypt.hash(citizenPassword, 10),
  ]);

  // 1. Administrator
  const admin = await User.create({
    name: 'Commander Rajeshwar Rao',
    email: adminEmail,
    phone: '+91-98480-10001',
    passwordHash: adminHash,
    role: 'admin',
    city: 'Tirupati',
    isEmailVerified: true,
    isDemoAccount: true,
  });

  // 2. 5 Distribution Centers around Tirupati
  const centersData = [
    {
      name: 'Tirupati Central Relief Depot',
      code: 'TPT-CTR',
      address: 'Near RTC Bus Stand, Tirupati',
      city: 'Tirupati',
      contactPhone: '+91-877-2220101',
      managerName: 'S. Venkatramana',
      location: { type: 'Point', coordinates: [79.4232, 13.6295] },
    },
    {
      name: 'SVIMS Emergency Medical Hub',
      code: 'TPT-MED',
      address: 'Alipiri Road, SVIMS Campus, Tirupati',
      city: 'Tirupati',
      contactPhone: '+91-877-2287777',
      managerName: 'Dr. K. Madhavi',
      location: { type: 'Point', coordinates: [79.4048, 13.6382] },
    },
    {
      name: 'Renigunta Logistics Base',
      code: 'RNG-LOG',
      address: 'Renigunta Industrial Estate, Tirupati',
      city: 'Tirupati',
      contactPhone: '+91-877-2271450',
      managerName: 'P. Narasimha',
      location: { type: 'Point', coordinates: [79.5112, 13.6355] },
    },
    {
      name: 'Tiruchanur Flood Aid Station',
      code: 'TCR-AID',
      address: 'Padmavathi Puram Main Rd, Tiruchanur',
      city: 'Tirupati',
      contactPhone: '+91-877-2239012',
      managerName: 'R. Bhaskar',
      location: { type: 'Point', coordinates: [79.4508, 13.6064] },
    },
    {
      name: 'Chandragiri Community Hub',
      code: 'CDG-HUB',
      address: 'Fort Road, Chandragiri, Tirupati',
      city: 'Tirupati',
      contactPhone: '+91-877-2279200',
      managerName: 'L. Subramanyam',
      location: { type: 'Point', coordinates: [79.3185, 13.5839] },
    },
  ];
  const centers = await DistributionCenter.insertMany(centersData);

  // 3. 10 Inventory Categories distributed across the 5 centers
  const categoryUnits = {
    'Drinking Water': 'cases',
    'Food Packets': 'packs',
    'Medical Kits': 'kits',
    'First Aid Kits': 'kits',
    Blankets: 'units',
    'Hygiene Kits': 'kits',
    'Baby Supplies': 'packs',
    'Emergency Shelter Kits': 'tents',
    'Water Purification': 'boxes',
    'Other Essentials': 'kits',
  };

  const inventoryItems = [];
  for (let i = 0; i < RELIEF_CATEGORIES.length; i++) {
    const cat = RELIEF_CATEGORIES[i];
    const center = centers[i % centers.length];
    const isLowStockSample = i === 2 || i === 7; // Medical Kits & Emergency Shelter Kits low stock alert demo
    const qty = isLowStockSample ? 12 : 120 + i * 25;
    const item = await InventoryItem.create({
      itemName: cat,
      category: cat,
      availableQuantity: qty,
      reservedQuantity: 0,
      unit: categoryUnits[cat],
      minimumThreshold: 25,
      distributionCenter: center._id,
      lastUpdatedBy: admin._id,
    });
    inventoryItems.push(item);

    await InventoryTransaction.create({
      inventoryItem: item._id,
      distributionCenter: center._id,
      type: 'restock',
      quantity: qty,
      previousAvailable: 0,
      newAvailable: qty,
      previousReserved: 0,
      newReserved: 0,
      performedBy: admin._id,
      remarks: 'Initial Tirupati preparedness stock',
    });
  }

  // Also add Drinking Water & Food Packets to SVIMS & Central so dispatchers have choices
  const extraWater = await InventoryItem.create({
    itemName: 'Bottled Water 20L',
    category: 'Drinking Water',
    availableQuantity: 180,
    reservedQuantity: 0,
    unit: 'cans',
    minimumThreshold: 30,
    distributionCenter: centers[1]._id,
    lastUpdatedBy: admin._id,
  });
  inventoryItems.push(extraWater);

  // 4. 15 Verified Volunteers + 5 Pending Volunteers
  const volunteerUsers = [];
  const volunteerProfiles = [];

  for (let i = 0; i < 20; i++) {
    const isVerified = i < 15;
    const email = i === 0 ? 'volunteer@reliefsync.demo' : `volunteer${i + 1}@reliefsync.demo`;
    const loc = TIRUPATI_LOCATIONS[i % TIRUPATI_LOCATIONS.length];
    const coords = jitterCoords(loc.coords, i);

    const user = await User.create({
      name: VOLUNTEER_NAMES[i],
      email,
      phone: `+91-98481-${String(10010 + i).padStart(5, '0')}`,
      passwordHash: volHash,
      role: 'volunteer',
      city: 'Tirupati',
      isEmailVerified: true,
      isDemoAccount: i === 0,
    });
    volunteerUsers.push(user);

    const skills = [
      VOLUNTEER_SKILLS[i % VOLUNTEER_SKILLS.length],
      VOLUNTEER_SKILLS[(i + 2) % VOLUNTEER_SKILLS.length],
      VOLUNTEER_SKILLS[(i + 4) % VOLUNTEER_SKILLS.length],
    ];

    const availability = !isVerified
      ? 'offline'
      : i < 11
      ? 'available'
      : i < 13
      ? 'available'
      : 'offline';

    const profile = await VolunteerProfile.create({
      user: user._id,
      skills: [...new Set(skills)],
      verificationStatus: isVerified ? 'approved' : 'pending',
      verifiedBy: isVerified ? admin._id : undefined,
      verifiedAt: isVerified ? new Date(Date.now() - 86400000 * 5) : undefined,
      availability,
      transportationType: TRANSPORTATION_TYPES[(i + 2) % TRANSPORTATION_TYPES.length],
      emergencyContact: {
        name: `Family of ${VOLUNTEER_NAMES[i]}`,
        phone: `+91-94400-${String(20000 + i).padStart(5, '0')}`,
        relation: 'Spouse/Parent',
      },
      locationConsent: true,
      location: { type: 'Point', coordinates: coords },
      lastLocationUpdatedAt: new Date(),
      serviceRadiusKm: 25,
      completedDeliveries: isVerified ? 3 + (i % 9) : 0,
      reliabilityScore: isVerified ? 88 + (i % 12) : 85,
      averageResponseMinutes: isVerified ? 10 + (i % 14) : 15,
    });
    volunteerProfiles.push(profile);
  }

  // 5. 20 Citizens
  const citizens = [];
  for (let i = 0; i < 20; i++) {
    const email = i === 0 ? 'citizen@reliefsync.demo' : `citizen${i + 1}@reliefsync.demo`;
    const citizen = await User.create({
      name: CITIZEN_NAMES[i],
      email,
      phone: `+91-97010-${String(30000 + i).padStart(5, '0')}`,
      passwordHash: citHash,
      role: 'citizen',
      city: 'Tirupati',
      isEmailVerified: true,
      isDemoAccount: i === 0,
    });
    citizens.push(citizen);
  }

  // 6. 30 SOS Requests across Tirupati with realistic ongoing & completed deliveries
  const statusPlan = [
    ...Array(8).fill('Requested'),
    ...Array(5).fill('Assigned'),
    ...Array(5).fill('En Route'),
    ...Array(9).fill('Delivered'),
    ...Array(2).fill('Reassignment Required'),
    'Cancelled',
  ];

  const urgencies = ['Critical', 'High', 'Medium'];
  const sosList = [];

  for (let i = 0; i < 30; i++) {
    const citizen = citizens[i % citizens.length];
    const loc = TIRUPATI_LOCATIONS[i % TIRUPATI_LOCATIONS.length];
    const coords = jitterCoords(loc.coords, i + 7);
    const urgency = i < 9 ? 'Critical' : urgencies[i % 3];
    const emergencyType = EMERGENCY_TYPES[i % EMERGENCY_TYPES.length];
    const targetStatus = statusPlan[i];

    const createdAt = new Date(Date.now() - (30 - i) * 3600 * 1000 * 2);
    const reqItem = inventoryItems[i % 8];

    const sos = await SOSRequest.create({
      requestId: `SOS-2026-${String(1001 + i)}`,
      citizen: citizen._id,
      isGuestRequest: false,
      requesterName: citizen.name,
      contactNumber: citizen.phone,
      requesterEmail: citizen.email,
      emergencyType,
      urgency,
      requiredItems: [
        { itemName: reqItem.itemName, quantity: 2 + (i % 4), unit: reqItem.unit },
        { itemName: 'Drinking Water', quantity: 3, unit: 'cases' },
      ],
      affectedPeople: 2 + (i % 6),
      description: `Urgent ${emergencyType.toLowerCase()} support needed near ${loc.name}, Tirupati.`,
      location: { type: 'Point', coordinates: coords },
      locationSource: 'gps',
      address: `${loc.name}, Tirupati, Andhra Pradesh`,
      landmark: `Near Ward ${(i % 12) + 1} Junction`,
      status: targetStatus,
      priorityScore: computePriorityScore(urgency, createdAt),
      createdAt,
      updatedAt: createdAt,
      deliveredAt: targetStatus === 'Delivered' ? new Date(createdAt.getTime() + 45 * 60000) : undefined,
      cancelledAt: targetStatus === 'Cancelled' ? new Date(createdAt.getTime() + 20 * 60000) : undefined,
    });
    sosList.push(sos);

    await StatusHistory.create({
      sosRequest: sos._id,
      previousStatus: null,
      newStatus: 'Requested',
      updatedBy: citizen._id,
      updatedByRole: 'citizen',
      remarks: 'Emergency SOS submitted',
      timestamp: createdAt,
    });

    if (['Assigned', 'En Route', 'Delivered'].includes(targetStatus)) {
      const volIndex = i % 10; // Assign across top 10 verified volunteers
      const volUser = volunteerUsers[volIndex];
      const volProf = volunteerProfiles[volIndex];
      const center = centers[i % centers.length];
      const invItem = inventoryItems[i % 8];
      const allocQty = 2;

      const assignStatus =
        targetStatus === 'Assigned'
          ? i % 2 === 0
            ? 'accepted'
            : 'pending_acceptance'
          : targetStatus === 'En Route'
          ? 'en_route'
          : 'delivered';

      const invStatus =
        targetStatus === 'Assigned' && i % 2 !== 0 ? 'pending' : 'accepted';

      const assignment = await Assignment.create({
        sosRequest: sos._id,
        volunteer: volUser._id,
        volunteerProfile: volProf._id,
        assignedBy: admin._id,
        distributionCenter: center._id,
        allocatedItems: [
          {
            inventoryItem: invItem._id,
            itemName: invItem.itemName,
            quantity: allocQty,
            unit: invItem.unit,
          },
        ],
        invitationStatus: invStatus,
        deliveryStatus: assignStatus,
        matchScore: 86 + (i % 12),
        distanceKm: 1.4 + (i % 5) * 0.7,
        recommendationReason: 'Nearby verified volunteer with matching skills',
        acceptedAt: invStatus === 'accepted' ? new Date(createdAt.getTime() + 6 * 60000) : undefined,
        startedAt:
          ['En Route', 'Delivered'].includes(targetStatus)
            ? new Date(createdAt.getTime() + 14 * 60000)
            : undefined,
        deliveredAt:
          targetStatus === 'Delivered' ? new Date(createdAt.getTime() + 45 * 60000) : undefined,
        isActive: targetStatus !== 'Delivered',
      });

      sos.currentAssignment = assignment._id;
      sos.assignedVolunteer = volUser._id;
      await sos.save();

      await StatusHistory.create({
        sosRequest: sos._id,
        assignment: assignment._id,
        previousStatus: 'Requested',
        newStatus: 'Assigned',
        updatedBy: admin._id,
        updatedByRole: 'admin',
        remarks: `Assigned to ${volUser.name}`,
        timestamp: new Date(createdAt.getTime() + 5 * 60000),
      });

      if (targetStatus !== 'Delivered') {
        // Reserve inventory for ongoing deliveries
        const prevAvail = invItem.availableQuantity;
        const prevRes = invItem.reservedQuantity;
        invItem.availableQuantity = Math.max(0, prevAvail - allocQty);
        invItem.reservedQuantity = prevRes + allocQty;
        await invItem.save();

        await InventoryTransaction.create({
          inventoryItem: invItem._id,
          distributionCenter: invItem.distributionCenter,
          type: 'reserve',
          quantity: allocQty,
          previousAvailable: prevAvail,
          newAvailable: invItem.availableQuantity,
          previousReserved: prevRes,
          newReserved: invItem.reservedQuantity,
          sosRequest: sos._id,
          assignment: assignment._id,
          performedBy: admin._id,
          remarks: `Reserved for ongoing ${sos.requestId}`,
        });

        volProf.activeAssignmentCount += 1;
        if (volProf.activeAssignmentCount >= volProf.maxConcurrentAssignments) {
          volProf.availability = 'busy';
        }
        await volProf.save();
      } else {
        await StatusHistory.create({
          sosRequest: sos._id,
          assignment: assignment._id,
          previousStatus: 'Assigned',
          newStatus: 'En Route',
          updatedBy: volUser._id,
          updatedByRole: 'volunteer',
          remarks: 'Volunteer en route to delivery location',
          timestamp: new Date(createdAt.getTime() + 14 * 60000),
        });
        await StatusHistory.create({
          sosRequest: sos._id,
          assignment: assignment._id,
          previousStatus: 'En Route',
          newStatus: 'Delivered',
          updatedBy: volUser._id,
          updatedByRole: 'volunteer',
          remarks: 'Verified via 6-digit recipient OTP',
          timestamp: new Date(createdAt.getTime() + 45 * 60000),
        });

        await DeliveryVerification.create({
          assignment: assignment._id,
          sosRequest: sos._id,
          otpDigest: computeOtpDigest('000000', assignment._id),
          expiresAt: new Date(createdAt.getTime() + 50 * 60000),
          verifiedAt: new Date(createdAt.getTime() + 45 * 60000),
          verifiedBy: volUser._id,
          verificationMethod: 'otp',
          isConsumed: true,
        });
      }
    }
  }

  // 7. Sample Notifications & Activity Logs
  await Notification.insertMany([
    {
      recipient: admin._id,
      type: 'critical_emergency',
      title: 'Critical Flood SOS in Alipiri Sector',
      message: 'SOS-2026-1001 requires immediate dispatch and medical supplies.',
      severity: 'critical',
      relatedSOS: sosList[0]._id,
    },
    {
      recipient: admin._id,
      type: 'low_inventory',
      title: 'Low Stock Alert: Medical Kits',
      message: 'Medical Kits dropped to 12 kits at Renigunta Logistics Base (threshold: 25).',
      severity: 'warning',
    },
    {
      recipient: admin._id,
      type: 'volunteer_approval',
      title: '5 Volunteers Pending Verification',
      message: 'Review newly registered Tirupati volunteers in Volunteer Management.',
      severity: 'info',
    },
    {
      recipient: volunteerUsers[0]._id,
      type: 'new_assignment',
      title: 'Active Relief Task Assigned',
      message: 'Check your Volunteer Dashboard for assigned Tirupati delivery details.',
      severity: 'warning',
      relatedSOS: sosList[8]._id,
    },
    {
      recipient: citizens[0]._id,
      type: 'delivery_started',
      title: 'Relief Dispatch Update',
      message: 'Your SOS request is actively coordinated by the Tirupati Command Center.',
      severity: 'info',
      relatedSOS: sosList[0]._id,
    },
  ]);

  await ActivityLog.insertMany([
    {
      actor: admin._id,
      actorRole: 'admin',
      actorName: admin.name,
      action: 'SYSTEM_SEED_INITIALIZED',
      entityType: 'System',
      details: { city: 'Tirupati', centers: centers.length, sosCount: sosList.length },
    },
    {
      actor: admin._id,
      actorRole: 'admin',
      actorName: admin.name,
      action: 'VOLUNTEER_APPROVED',
      entityType: 'VolunteerProfile',
      entityId: volunteerProfiles[0]._id,
      details: { volunteerName: volunteerUsers[0].name },
    },
  ]);

  return {
    adminEmail,
    volunteerEmail: volunteerUsers[0].email,
    citizenEmail: citizens[0].email,
    counts: {
      users: 1 + volunteerUsers.length + citizens.length,
      centers: centers.length,
      inventoryItems: inventoryItems.length,
      sosRequests: sosList.length,
    },
  };
}

// Run directly via CLI (`node scripts/seed.js`)
const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  connectDB()
    .then(async () => {
      const summary = await runSeed();
      console.log('ReliefSync Tirupati demo data seeded:', JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
