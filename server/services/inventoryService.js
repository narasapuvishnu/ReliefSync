import InventoryItem from '../models/InventoryItem.js';
import InventoryTransaction from '../models/InventoryTransaction.js';
import { notifyAdmins } from './notificationService.js';
import { AppError } from '../utils/errors.js';

async function checkAndNotifyLowStock(item) {
  if (!item) return;
  if (item.availableQuantity <= item.minimumThreshold) {
    await notifyAdmins({
      type: 'low_inventory',
      title: `Low Stock Alert: ${item.itemName}`,
      message: `${item.itemName} has dropped to ${item.availableQuantity} ${item.unit} (threshold: ${item.minimumThreshold} ${item.unit}).`,
      severity: item.availableQuantity === 0 ? 'critical' : 'warning',
    });
  }
}

/**
 * Atomically reserves stock from availableQuantity -> reservedQuantity.
 */
export async function reserveInventoryItems(
  allocations,
  { sosRequestId, assignmentId, performedBy, remarks = 'Reserved for SOS dispatch' },
  session = null
) {
  const reservedItems = [];
  const lowStockItems = [];

  for (const alloc of allocations || []) {
    const qty = Number(alloc.quantity);
    if (!alloc.inventoryItem || !qty || qty <= 0) {
      throw new AppError('Invalid inventory allocation quantity or item reference.', 400);
    }

    const updated = await InventoryItem.findOneAndUpdate(
      {
        _id: alloc.inventoryItem,
        isArchived: false,
        availableQuantity: { $gte: qty },
      },
      {
        $inc: {
          availableQuantity: -qty,
          reservedQuantity: qty,
        },
        $set: {
          lastUpdatedBy: performedBy || null,
        },
      },
      {
        new: true,
        ...(session ? { session } : {}),
      }
    );

    if (!updated) {
      const existing = await InventoryItem.findById(alloc.inventoryItem).session(session || null);
      if (!existing || existing.isArchived) {
        throw new AppError('Selected inventory item is unavailable or archived.', 404);
      }
      throw new AppError(
        `Insufficient stock for ${existing.itemName}. Available: ${existing.availableQuantity} ${existing.unit}, Requested: ${qty} ${existing.unit}.`,
        409
      );
    }

    const prevAvailable = updated.availableQuantity + qty;
    const prevReserved = updated.reservedQuantity - qty;

    await InventoryTransaction.create(
      [
        {
          inventoryItem: updated._id,
          distributionCenter: updated.distributionCenter,
          type: 'reserve',
          quantity: qty,
          previousAvailable: prevAvailable,
          newAvailable: updated.availableQuantity,
          previousReserved: prevReserved,
          newReserved: updated.reservedQuantity,
          sosRequest: sosRequestId,
          assignment: assignmentId,
          performedBy,
          remarks,
        },
      ],
      session ? { session } : {}
    );

    reservedItems.push({
      inventoryItem: updated._id,
      itemName: updated.itemName,
      quantity: qty,
      unit: updated.unit,
    });

    if (updated.availableQuantity <= updated.minimumThreshold) {
      lowStockItems.push(updated);
    }
  }

  return { reservedItems, lowStockItems };
}

/**
 * Deducts previously reserved stock upon verified delivery.
 */
export async function deductReservedInventory(
  allocatedItems,
  { sosRequestId, assignmentId, performedBy, remarks = 'Delivered and verified via OTP' },
  session = null
) {
  for (const alloc of allocatedItems || []) {
    if (!alloc.inventoryItem || !alloc.quantity) continue;
    const qty = Number(alloc.quantity);

    const updated = await InventoryItem.findOneAndUpdate(
      {
        _id: alloc.inventoryItem,
        reservedQuantity: { $gte: qty },
      },
      {
        $inc: { reservedQuantity: -qty },
        $set: { lastUpdatedBy: performedBy || null },
      },
      { new: true, ...(session ? { session } : {}) }
    );

    if (!updated) {
      throw new AppError(
        `Reserved inventory mismatch for ${alloc.itemName}. Cannot complete deduction.`,
        409
      );
    }

    await InventoryTransaction.create(
      [
        {
          inventoryItem: updated._id,
          distributionCenter: updated.distributionCenter,
          type: 'deduct',
          quantity: qty,
          previousAvailable: updated.availableQuantity,
          newAvailable: updated.availableQuantity,
          previousReserved: updated.reservedQuantity + qty,
          newReserved: updated.reservedQuantity,
          sosRequest: sosRequestId,
          assignment: assignmentId,
          performedBy,
          remarks,
        },
      ],
      session ? { session } : {}
    );
  }
}

/**
 * Releases reserved stock back to availableQuantity on cancellation or reassignment.
 */
export async function releaseReservedInventory(
  allocatedItems,
  { sosRequestId, assignmentId, performedBy, remarks = 'Released reservation' },
  session = null
) {
  for (const alloc of allocatedItems || []) {
    if (!alloc.inventoryItem || !alloc.quantity) continue;
    const qty = Number(alloc.quantity);

    const updated = await InventoryItem.findOneAndUpdate(
      {
        _id: alloc.inventoryItem,
        reservedQuantity: { $gte: qty },
      },
      {
        $inc: {
          reservedQuantity: -qty,
          availableQuantity: qty,
        },
        $set: { lastUpdatedBy: performedBy || null },
      },
      { new: true, ...(session ? { session } : {}) }
    );

    if (updated) {
      await InventoryTransaction.create(
        [
          {
            inventoryItem: updated._id,
            distributionCenter: updated.distributionCenter,
            type: 'release',
            quantity: qty,
            previousAvailable: updated.availableQuantity - qty,
            newAvailable: updated.availableQuantity,
            previousReserved: updated.reservedQuantity + qty,
            newReserved: updated.reservedQuantity,
            sosRequest: sosRequestId,
            assignment: assignmentId,
            performedBy,
            remarks,
          },
        ],
        session ? { session } : {}
      );
    }
  }
}

export { checkAndNotifyLowStock };
