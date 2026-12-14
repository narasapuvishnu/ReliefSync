import mongoose from 'mongoose';

export const VOLUNTEER_SKILLS = [
  'First Aid',
  'Medical Assistance',
  'Food Distribution',
  'Transportation',
  'Logistics',
  'Communication',
  'General Assistance',
  'Technical Support',
];

export const TRANSPORTATION_TYPES = [
  'on_foot',
  'bicycle',
  'two_wheeler',
  'car',
  'van',
  'ambulance',
  'boat',
  'other',
];

const volunteerProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    skills: {
      type: [String],
      enum: VOLUNTEER_SKILLS,
      default: ['General Assistance'],
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'suspended'],
      default: 'pending',
    },
    verificationNotes: {
      type: String,
      trim: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    verifiedAt: {
      type: Date,
    },
    availability: {
      type: String,
      enum: ['available', 'busy', 'offline'],
      default: 'offline',
    },
    transportationType: {
      type: String,
      enum: TRANSPORTATION_TYPES,
      default: 'two_wheeler',
    },
    emergencyContact: {
      name: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      relation: { type: String, trim: true, default: '' },
    },
    locationConsent: {
      type: Boolean,
      default: false,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      // GeoJSON format: [longitude, latitude]
      coordinates: {
        type: [Number],
        default: [79.4192, 13.6288],
        validate: {
          validator: (coords) =>
            Array.isArray(coords) &&
            coords.length === 2 &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90,
          message: 'Coordinates must be [longitude, latitude]',
        },
      },
    },
    lastLocationUpdatedAt: {
      type: Date,
    },
    serviceRadiusKm: {
      type: Number,
      default: 25,
      min: 1,
      max: 200,
    },
    activeAssignmentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxConcurrentAssignments: {
      type: Number,
      default: 2,
      min: 1,
      max: 5,
    },
    completedDeliveries: {
      type: Number,
      default: 0,
      min: 0,
    },
    declinedAssignments: {
      type: Number,
      default: 0,
      min: 0,
    },
    reliabilityScore: {
      type: Number,
      default: 85,
      min: 0,
      max: 100,
    },
    averageResponseMinutes: {
      type: Number,
      default: 15,
      min: 0,
    },
  },
  { timestamps: true }
);

volunteerProfileSchema.index({ location: '2dsphere' });
volunteerProfileSchema.index({ verificationStatus: 1, availability: 1 });

export default mongoose.model('VolunteerProfile', volunteerProfileSchema);
