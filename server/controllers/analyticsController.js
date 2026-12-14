import SOSRequest from '../models/SOSRequest.js';
import VolunteerProfile from '../models/VolunteerProfile.js';
import Assignment from '../models/Assignment.js';
import InventoryItem from '../models/InventoryItem.js';
import ActivityLog from '../models/ActivityLog.js';
import { asyncHandler } from '../utils/errors.js';

function buildDateRangeFilter(startDate, endDate) {
  if (!startDate && !endDate) return {};
  const createdAt = {};
  if (startDate) createdAt.$gte = new Date(startDate);
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    createdAt.$lte = end;
  }
  return { createdAt };
}

export const getDashboardStats = asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;
  const dateFilter = buildDateRangeFilter(startDate, endDate);

  const [
    totalSOS,
    criticalEmergencies,
    pendingRequests,
    activeVolunteers,
    availableVolunteers,
    ongoingDeliveries,
    completedDeliveries,
    inventoryAgg,
    deliveredSOSList,
  ] = await Promise.all([
    SOSRequest.countDocuments(dateFilter),
    SOSRequest.countDocuments({
      ...dateFilter,
      urgency: 'Critical',
      status: { $nin: ['Delivered', 'Cancelled'] },
    }),
    SOSRequest.countDocuments({
      ...dateFilter,
      status: { $in: ['Requested', 'Reassignment Required'] },
    }),
    VolunteerProfile.countDocuments({ verificationStatus: 'approved' }),
    VolunteerProfile.countDocuments({
      verificationStatus: 'approved',
      availability: 'available',
    }),
    Assignment.countDocuments({
      isActive: true,
      deliveryStatus: { $in: ['pending_acceptance', 'accepted', 'en_route'] },
    }),
    SOSRequest.countDocuments({ ...dateFilter, status: 'Delivered' }),
    InventoryItem.aggregate([
      { $match: { isArchived: false } },
      {
        $group: {
          _id: null,
          totalAvailable: { $sum: '$availableQuantity' },
          totalReserved: { $sum: '$reservedQuantity' },
        },
      },
    ]),
    SOSRequest.find({
      ...dateFilter,
      status: 'Delivered',
      deliveredAt: { $ne: null },
    })
      .select('createdAt deliveredAt')
      .lean(),
  ]);

  let avgResponseMinutes = 0;
  if (deliveredSOSList.length > 0) {
    const totalMinutes = deliveredSOSList.reduce((acc, doc) => {
      const diff = (new Date(doc.deliveredAt) - new Date(doc.createdAt)) / 60000;
      return acc + Math.max(1, diff);
    }, 0);
    avgResponseMinutes = Math.round(totalMinutes / deliveredSOSList.length);
  }

  const nonCancelled = await SOSRequest.countDocuments({
    ...dateFilter,
    status: { $ne: 'Cancelled' },
  });
  const deliveryCompletionRate =
    nonCancelled > 0 ? Math.round((completedDeliveries / nonCancelled) * 1000) / 10 : 0;

  res.json({
    success: true,
    stats: {
      totalSOS,
      criticalEmergencies,
      pendingRequests,
      activeVolunteers,
      availableVolunteers,
      ongoingDeliveries,
      completedDeliveries,
      availableReliefKits: inventoryAgg[0]?.totalAvailable || 0,
      reservedReliefKits: inventoryAgg[0]?.totalReserved || 0,
      avgResponseMinutes,
      deliveryCompletionRate,
    },
  });
});

export const getRequestAnalytics = asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;
  const dateFilter = buildDateRangeFilter(startDate, endDate);

  const [byUrgency, byType, byStatus, overTime] = await Promise.all([
    SOSRequest.aggregate([
      { $match: dateFilter },
      { $group: { _id: '$urgency', count: { $sum: 1 } } },
    ]),
    SOSRequest.aggregate([
      { $match: dateFilter },
      { $group: { _id: '$emergencyType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    SOSRequest.aggregate([
      { $match: dateFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    SOSRequest.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          total: { $sum: 1 },
          critical: {
            $sum: { $cond: [{ $eq: ['$urgency', 'Critical'] }, 1, 0] },
          },
          delivered: {
            $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  res.json({
    success: true,
    byUrgency: byUrgency.map((d) => ({ name: d._id, value: d.count })),
    byType: byType.map((d) => ({ name: d._id, count: d.count })),
    byStatus: byStatus.map((d) => ({ name: d._id, count: d.count })),
    overTime: overTime.map((d) => ({
      date: d._id,
      total: d.total,
      critical: d.critical,
      delivered: d.delivered,
    })),
  });
});

export const getDeliveryAnalytics = asyncHandler(async (req, res) => {
  const [byDeliveryStatus, inventoryByCategory] = await Promise.all([
    Assignment.aggregate([
      { $group: { _id: '$deliveryStatus', count: { $sum: 1 } } },
    ]),
    InventoryItem.aggregate([
      { $match: { isArchived: false } },
      {
        $group: {
          _id: '$category',
          available: { $sum: '$availableQuantity' },
          reserved: { $sum: '$reservedQuantity' },
        },
      },
      { $sort: { available: -1 } },
    ]),
  ]);

  res.json({
    success: true,
    deliveryPerformance: byDeliveryStatus.map((d) => ({
      status: d._id,
      count: d.count,
    })),
    inventoryDistribution: inventoryByCategory.map((d) => ({
      category: d._id,
      available: d.available,
      reserved: d.reserved,
    })),
  });
});

export const getVolunteerAnalytics = asyncHandler(async (req, res) => {
  const [byAvailability, byVerification, topVolunteers] = await Promise.all([
    VolunteerProfile.aggregate([
      { $match: { verificationStatus: 'approved' } },
      { $group: { _id: '$availability', count: { $sum: 1 } } },
    ]),
    VolunteerProfile.aggregate([
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
    VolunteerProfile.find({ verificationStatus: 'approved' })
      .populate('user', 'name city')
      .sort({ completedDeliveries: -1, reliabilityScore: -1 })
      .limit(8)
      .lean(),
  ]);

  res.json({
    success: true,
    byAvailability: byAvailability.map((d) => ({ name: d._id, value: d.count })),
    byVerification: byVerification.map((d) => ({ name: d._id, count: d.count })),
    topVolunteers: topVolunteers.map((v) => ({
      name: v.user?.name || 'Volunteer',
      city: v.user?.city || '',
      completedDeliveries: v.completedDeliveries,
      reliabilityScore: v.reliabilityScore,
      availability: v.availability,
    })),
  });
});

export const exportRequestsCSV = asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.query;
  const dateFilter = buildDateRangeFilter(startDate, endDate);

  const requests = await SOSRequest.find(dateFilter)
    .populate('assignedVolunteer', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'RequestID',
    'RequesterName',
    'Contact',
    'EmergencyType',
    'Urgency',
    'Status',
    'AffectedPeople',
    'Address',
    'AssignedVolunteer',
    'CreatedAt',
    'DeliveredAt',
  ];

  const rows = requests.map((r) =>
    [
      r.requestId,
      r.requesterName,
      r.contactNumber,
      r.emergencyType,
      r.urgency,
      r.status,
      r.affectedPeople,
      r.address,
      r.assignedVolunteer?.name || 'Unassigned',
      r.createdAt ? new Date(r.createdAt).toISOString() : '',
      r.deliveredAt ? new Date(r.deliveredAt).toISOString() : '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="reliefsync-sos-report.csv"');
  res.send(csv);
});

export const getActivityLogs = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 80, 250);
  const logs = await ActivityLog.find().sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ success: true, count: logs.length, logs });
});
