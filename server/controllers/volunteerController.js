import VolunteerProfile from '../models/VolunteerProfile.js';
import User from '../models/User.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { recommendVolunteersForSOS } from '../services/matchingService.js';
import { logActivity } from '../services/activityService.js';
import { createNotification, emitSocketEvent } from '../services/notificationService.js';

export const listVolunteers = asyncHandler(async (req, res) => {
  const { verificationStatus, availability, skill, search } = req.query;
  const profileQuery = {};

  if (verificationStatus && verificationStatus !== 'All') {
    profileQuery.verificationStatus = verificationStatus;
  }
  if (availability && availability !== 'All') {
    profileQuery.availability = availability;
  }
  if (skill && skill !== 'All') {
    profileQuery.skills = skill;
  }

  let profiles = await VolunteerProfile.find(profileQuery)
    .populate('user', 'name email phone city isSuspended createdAt')
    .sort({ createdAt: -1 })
    .lean();

  if (search) {
    const q = search.trim().toLowerCase();
    profiles = profiles.filter(
      (p) =>
        p.user?.name?.toLowerCase().includes(q) ||
        p.user?.email?.toLowerCase().includes(q) ||
        p.user?.city?.toLowerCase().includes(q)
    );
  }

  res.json({
    success: true,
    count: profiles.length,
    volunteers: profiles,
  });
});

export const getNearbyVolunteers = asyncHandler(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Number(req.query.radiusKm) || 25;

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    throw new AppError('Valid lat and lng query parameters are required.', 400);
  }

  const nearby = await VolunteerProfile.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceMeters',
        maxDistance: radiusKm * 1000,
        spherical: true,
        query: { verificationStatus: 'approved', availability: 'available' },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    { $match: { 'user.isSuspended': false } },
    {
      $project: {
        'user.passwordHash': 0,
      },
    },
    { $limit: 50 },
  ]);

  res.json({
    success: true,
    count: nearby.length,
    volunteers: nearby.map((v) => ({
      ...v,
      distanceKm: Math.round((v.distanceMeters / 1000) * 100) / 100,
    })),
  });
});

export const recommendVolunteers = asyncHandler(async (req, res) => {
  const { requestId } = req.params;
  const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : undefined;
  const recommendations = await recommendVolunteersForSOS(requestId, { limit: 5, radiusKm });

  res.json({
    success: true,
    count: recommendations.length,
    recommendations,
  });
});

export const updateAvailability = asyncHandler(async (req, res) => {
  const { availability } = req.body;
  if (!['available', 'offline'].includes(availability)) {
    throw new AppError("Availability must be 'available' or 'offline'.", 400);
  }

  const profile = await VolunteerProfile.findOne({ user: req.user._id });
  if (!profile) {
    throw new AppError('Volunteer profile not found.', 404);
  }

  if (profile.verificationStatus !== 'approved') {
    throw new AppError(
      'Your volunteer account must be approved by an administrator before going online.',
      403
    );
  }

  if (availability === 'offline' && profile.activeAssignmentCount > 0) {
    throw new AppError(
      'Complete or hand off active assignments before switching offline.',
      400
    );
  }

  profile.availability =
    availability === 'available' && profile.activeAssignmentCount >= profile.maxConcurrentAssignments
      ? 'busy'
      : availability;
  await profile.save();

  emitSocketEvent('role:admin', 'volunteer:updated', {
    volunteerId: req.user._id,
    availability: profile.availability,
  });

  res.json({
    success: true,
    availability: profile.availability,
    volunteerProfile: profile,
  });
});

export const updateLocation = asyncHandler(async (req, res) => {
  const { coordinates, locationConsent } = req.body;
  const profile = await VolunteerProfile.findOne({ user: req.user._id });
  if (!profile) throw new AppError('Volunteer profile not found.', 404);

  if (typeof locationConsent === 'boolean') {
    profile.locationConsent = locationConsent;
  }

  if (!profile.locationConsent) {
    throw new AppError('Location sharing consent is required before updating GPS coordinates.', 403);
  }

  if (!Array.isArray(coordinates) || coordinates.length !== 2) {
    throw new AppError('Coordinates [longitude, latitude] are required.', 400);
  }

  const [lng, lat] = coordinates.map(Number);
  if (Number.isNaN(lng) || Number.isNaN(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
    throw new AppError('Invalid geographic coordinates.', 400);
  }

  profile.location = { type: 'Point', coordinates: [lng, lat] };
  profile.lastLocationUpdatedAt = new Date();
  await profile.save();

  emitSocketEvent('role:admin', 'volunteer:location', {
    volunteerId: req.user._id,
    coordinates: [lng, lat],
    updatedAt: profile.lastLocationUpdatedAt,
  });

  res.json({
    success: true,
    location: profile.location,
    lastLocationUpdatedAt: profile.lastLocationUpdatedAt,
  });
});

export const verifyVolunteer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, notes = '' } = req.body;

  if (!['approved', 'rejected', 'suspended'].includes(status)) {
    throw new AppError("Status must be 'approved', 'rejected', or 'suspended'.", 400);
  }

  const profile = await VolunteerProfile.findById(id).populate('user');
  if (!profile) {
    throw new AppError('Volunteer profile not found.', 404);
  }

  profile.verificationStatus = status;
  profile.verificationNotes = notes;
  profile.verifiedBy = req.user._id;
  profile.verifiedAt = new Date();
  if (status === 'suspended' || status === 'rejected') {
    profile.availability = 'offline';
  }
  await profile.save();

  if (status === 'suspended') {
    await User.findByIdAndUpdate(profile.user._id, { isSuspended: true });
  } else if (status === 'approved') {
    await User.findByIdAndUpdate(profile.user._id, { isSuspended: false });
  }

  await logActivity({
    actor: req.user,
    action: `VOLUNTEER_${status.toUpperCase()}`,
    entityType: 'VolunteerProfile',
    entityId: profile._id,
    details: { volunteerName: profile.user?.name, status, notes },
    ipAddress: req.ip,
  });

  await createNotification({
    recipientIds: [profile.user._id],
    type: 'volunteer_approval',
    title:
      status === 'approved'
        ? 'Volunteer Application Approved'
        : `Volunteer Status Updated: ${status}`,
    message:
      status === 'approved'
        ? 'You are now verified! Toggle your availability online to receive emergency assignments.'
        : `Your volunteer verification status is now '${status}'. ${notes}`.trim(),
    severity: status === 'approved' ? 'success' : 'warning',
  });

  emitSocketEvent('role:admin', 'volunteer:updated', { profileId: profile._id, status });

  res.json({
    success: true,
    message: `Volunteer ${status} successfully.`,
    volunteerProfile: profile,
  });
});
