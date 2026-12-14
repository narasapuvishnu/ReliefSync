import mongoose from 'mongoose';

export const RELIEF_CATEGORIES = [
  'Drinking Water',
  'Food Packets',
  'Medical Kits',
  'First Aid Kits',
  'Blankets',
  'Hygiene Kits',
  'Baby Supplies',
  'Emergency Shelter Kits',
  'Water Purification',
  'Other Essentials',
];

const inventoryItemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: RELIEF_CATEGORIES,
      required: true,
    },
    availableQuantity: {
      type: Number,
      required: true,
      min: [0, 'Available quantity cannot be negative'],
      default: 0,
    },
    reservedQuantity: {
      type: Number,
      required: true,
      min: [0, 'Reserved quantity cannot be negative'],
      default: 0,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      default: 'kits',
    },
    minimumThreshold: {
      type: Number,
      required: true,
      min: 0,
      default: 20,
    },
    distributionCenter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DistributionCenter',
      required: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    lastUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

inventoryItemSchema.index({ itemName: 1, distributionCenter: 1 }, { unique: true });
inventoryItemSchema.index({ category: 1, isArchived: 1 });

export default mongoose.model('InventoryItem', inventoryItemSchema);
