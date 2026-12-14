import SOSRequest from '../models/SOSRequest.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import DistributionCenter from '../models/DistributionCenter.js';
import InventoryItem from '../models/InventoryItem.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/errors.js';

export const getPublicStats = asyncHandler(async (req, res) => {
  const [
    totalRequests,
    deliveredCount,
    activeRequestsCount,
    verifiedVolunteers,
    centers,
    inventoryAgg,
    recentZones,
  ] = await Promise.all([
    SOSRequest.countDocuments(),
    SOSRequest.countDocuments({ status: 'Delivered' }),
    SOSRequest.countDocuments({ status: { $in: ['Requested', 'Assigned', 'En Route'] } }),
    VolunteerProfile.countDocuments({ verificationStatus: 'approved' }),
    DistributionCenter.find({ isActive: true }).select('name city location').lean(),
    InventoryItem.aggregate([
      { $match: { isArchived: false } },
      { $group: { _id: null, totalAvailable: { $sum: '$availableQuantity' } } },
    ]),
    // Anonymized coordinates rounded (~1km) for public landing map preview without exposing victims
    SOSRequest.find({ status: { $in: ['Requested', 'Assigned', 'En Route'] } })
      .select('emergencyType urgency status location.coordinates createdAt')
      .sort({ createdAt: -1 })
      .limit(18)
      .lean(),
  ]);

  const anonymizedMapZones = recentZones.map((z, idx) => ({
    id: `zone-${idx}`,
    emergencyType: z.emergencyType,
    urgency: z.urgency,
    status: z.status,
    coordinates: [
      Math.round(z.location.coordinates[0] * 100) / 100,
      Math.round(z.location.coordinates[1] * 100) / 100,
    ],
  }));

  res.json({
    success: true,
    demoMode: env.demoMode,
    stats: {
      totalRequests,
      deliveredCount,
      activeRequestsCount,
      verifiedVolunteers,
      distributionCenters: centers.length,
      availableReliefUnits: inventoryAgg[0]?.totalAvailable || 0,
    },
    centers,
    anonymizedMapZones,
  });
});
