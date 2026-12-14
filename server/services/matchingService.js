import VolunteerProfile from '../models/VolunteerProfile.js';
import SOSRequest from '../models/SOSRequest.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

const EMERGENCY_SKILL_MAP = {
  'Medical Emergency': ['Medical Assistance', 'First Aid'],
  Flood: ['First Aid', 'Food Distribution', 'Logistics', 'Transportation'],
  Earthquake: ['First Aid', 'Medical Assistance', 'Logistics', 'Communication'],
  Cyclone: ['Logistics', 'Food Distribution', 'Transportation', 'Communication'],
  Fire: ['First Aid', 'Medical Assistance', 'Communication', 'Transportation'],
  Landslide: ['First Aid', 'Logistics', 'Transportation', 'Communication'],
  'Food Shortage': ['Food Distribution', 'Logistics', 'Transportation'],
  Other: ['General Assistance', 'Logistics', 'Food Distribution'],
};

const ITEM_SKILL_MAP = {
  'Medical Kits': ['Medical Assistance', 'First Aid'],
  'First Aid Kits': ['First Aid', 'Medical Assistance'],
  'Food Packets': ['Food Distribution', 'Logistics'],
  'Drinking Water': ['Food Distribution', 'Transportation'],
  'Emergency Shelter Kits': ['Logistics', 'Transportation'],
  Blankets: ['Food Distribution', 'General Assistance'],
  'Hygiene Kits': ['General Assistance', 'Food Distribution'],
  'Baby Supplies': ['General Assistance', 'Medical Assistance'],
};

const TRANSPORT_SUITABILITY = {
  'Medical Emergency': {
    ambulance: 5,
    car: 4.5,
    van: 4.5,
    two_wheeler: 3.5,
    boat: 2,
    bicycle: 2,
    on_foot: 1.5,
    other: 2.5,
  },
  Flood: {
    boat: 5,
    van: 4.5,
    car: 3.5,
    two_wheeler: 3,
    on_foot: 2,
    bicycle: 2,
    ambulance: 4,
    other: 2.5,
  },
  default: {
    van: 5,
    car: 4.5,
    two_wheeler: 4,
    ambulance: 4,
    boat: 3,
    bicycle: 2.5,
    on_foot: 2,
    other: 3,
  },
};

export function getRequiredSkillsForSOS(sosRequest) {
  const skills = new Set(EMERGENCY_SKILL_MAP[sosRequest.emergencyType] || ['General Assistance']);
  for (const item of sosRequest.requiredItems || []) {
    const mapped = ITEM_SKILL_MAP[item.itemName];
    if (mapped) {
      mapped.forEach((s) => skills.add(s));
    }
  }
  return Array.from(skills);
}

export function scoreVolunteerCandidate(profile, sosRequest, distanceKm, maxRadiusKm) {
  const requiredSkills = getRequiredSkillsForSOS(sosRequest);
  const volunteerSkills = profile.skills || [];
  const relevantSkills = volunteerSkills.filter((s) => requiredSkills.includes(s));

  // 1. Distance proximity (40 points)
  const effectiveRadius = Math.min(profile.serviceRadiusKm || maxRadiusKm, maxRadiusKm);
  const normalizedDistance = Math.max(0, 1 - distanceKm / Math.max(effectiveRadius, 1));
  const distanceScore = Math.round(normalizedDistance * 40 * 10) / 10;

  // 2. Skill compatibility (30 points)
  let skillRatio = 0;
  if (requiredSkills.length > 0) {
    skillRatio = Math.min(1, relevantSkills.length / Math.min(requiredSkills.length, 2));
  }
  if (relevantSkills.length === 0 && volunteerSkills.includes('General Assistance')) {
    skillRatio = 0.4;
  }
  const skillScore = Math.round(skillRatio * 30 * 10) / 10;

  // 3. Current workload (15 points)
  const maxWorkload = profile.maxConcurrentAssignments || 2;
  const activeCount = profile.activeAssignmentCount || 0;
  const workloadScore = Math.round(Math.max(0, 1 - activeCount / maxWorkload) * 15 * 10) / 10;

  // 4. Previous completion reliability (10 points)
  const reliability = typeof profile.reliabilityScore === 'number' ? profile.reliabilityScore : 85;
  const reliabilityScore = Math.round((Math.min(100, Math.max(0, reliability)) / 100) * 10 * 10) / 10;

  // 5. Transportation suitability (5 points)
  const transportTable =
    TRANSPORT_SUITABILITY[sosRequest.emergencyType] || TRANSPORT_SUITABILITY.default;
  const transportScore = transportTable[profile.transportationType] ?? 3;

  const totalScore = Math.min(
    100,
    Math.round(distanceScore + skillScore + workloadScore + reliabilityScore + transportScore)
  );

  const reasons = [];
  if (distanceKm <= 3) reasons.push(`Very close (${distanceKm.toFixed(1)} km away)`);
  else reasons.push(`${distanceKm.toFixed(1)} km from incident`);

  if (relevantSkills.length > 0) {
    reasons.push(`Matches ${relevantSkills.slice(0, 2).join(', ')}`);
  } else if (volunteerSkills.includes('General Assistance')) {
    reasons.push('General assistance ready');
  }

  if (activeCount === 0) reasons.push('Zero active tasks');
  if ((profile.completedDeliveries || 0) >= 5) {
    reasons.push(`${profile.completedDeliveries} completed deliveries`);
  }

  return {
    matchingScore: totalScore,
    distanceKm: Math.round(distanceKm * 100) / 100,
    relevantSkills: relevantSkills.length > 0 ? relevantSkills : volunteerSkills.slice(0, 2),
    reason: reasons.join(' · '),
    breakdown: {
      distanceScore,
      skillScore,
      workloadScore,
      reliabilityScore,
      transportScore,
    },
  };
}

export async function recommendVolunteersForSOS(requestId, { limit = 5, radiusKm } = {}) {
  const sosRequest = await SOSRequest.findById(requestId).lean();
  if (!sosRequest) {
    throw new AppError('SOS request not found.', 404);
  }

  const maxRadiusKm = Number(radiusKm) || env.defaultServiceRadiusKm || 25;
  const [lng, lat] = sosRequest.location.coordinates;
  const requiredSkills = getRequiredSkillsForSOS(sosRequest);

  const candidates = await VolunteerProfile.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceMeters',
        maxDistance: maxRadiusKm * 1000,
        spherical: true,
        query: {
          verificationStatus: 'approved',
          availability: 'available',
        },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'userDoc',
      },
    },
    { $unwind: '$userDoc' },
    {
      $match: {
        'userDoc.isSuspended': false,
        $expr: {
          $and: [
            { $lt: ['$activeAssignmentCount', '$maxConcurrentAssignments'] },
            { $lte: [{ $divide: ['$distanceMeters', 1000] }, '$serviceRadiusKm'] },
          ],
        },
      },
    },
  ]);

  const qualified = candidates.filter((profile) => {
    const vSkills = profile.skills || [];
    const hasSkillMatch = vSkills.some((s) => requiredSkills.includes(s));
    const hasGeneralFallback =
      sosRequest.emergencyType !== 'Medical Emergency' &&
      (vSkills.includes('General Assistance') ||
        vSkills.includes('Transportation') ||
        vSkills.includes('Logistics'));
    return hasSkillMatch || hasGeneralFallback;
  });

  const scored = qualified.map((profile) => {
    const distanceKm = (profile.distanceMeters || 0) / 1000;
    const score = scoreVolunteerCandidate(profile, sosRequest, distanceKm, maxRadiusKm);
    return {
      volunteerId: profile.userDoc._id,
      profileId: profile._id,
      name: profile.userDoc.name,
      phone: profile.userDoc.phone,
      city: profile.userDoc.city,
      availability: profile.availability,
      transportationType: profile.transportationType,
      completedDeliveries: profile.completedDeliveries || 0,
      activeAssignmentCount: profile.activeAssignmentCount || 0,
      allSkills: profile.skills,
      location: profile.location,
      ...score,
    };
  });

  scored.sort((a, b) => b.matchingScore - a.matchingScore || a.distanceKm - b.distanceKm);
  return scored.slice(0, limit);
}
