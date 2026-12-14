import mongoose from 'mongoose';

const inventoryTransactionSchema = new mongoose.Schema(
  {
    inventoryItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      required: true,
    },
    distributionCenter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DistributionCenter',
      required: true,
    },
    type: {
      type: String,
      enum: ['restock', 'reserve', 'deduct', 'release', 'adjustment'],
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
    },
    previousAvailable: {
      type: Number,
      required: true,
    },
    newAvailable: {
      type: Number,
      required: true,
    },
    previousReserved: {
      type: Number,
      required: true,
    },
    newReserved: {
      type: Number,
      required: true,
    },
    sosRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SOSRequest',
    },
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    remarks: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

inventoryTransactionSchema.index({ inventoryItem: 1, createdAt: -1 });
inventoryTransactionSchema.index({ sosRequest: 1 });

export default mongoose.model('InventoryTransaction', inventoryTransactionSchema);
