import InventoryItem from '../models/InventoryItem.js';
import DistributionCenter from '../models/DistributionCenter.js';
import InventoryTransaction from '../models/InventoryTransaction.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { runWithTransaction } from '../utils/transaction.js';
import { checkAndNotifyLowStock } from '../services/inventoryService.js';
import { logActivity } from '../services/activityService.js';
import { emitSocketEvent } from '../services/notificationService.js';

export const listInventory = asyncHandler(async (req, res) => {
  const { category, centerId, includeArchived, search } = req.query;
  const query = {};
  if (includeArchived !== 'true') query.isArchived = false;
  if (category && category !== 'All') query.category = category;
  if (centerId && centerId !== 'All') query.distributionCenter = centerId;
  if (search) query.itemName = new RegExp(search.trim(), 'i');

  const items = await InventoryItem.find(query)
    .populate('distributionCenter', 'name code address city location')
    .sort({ category: 1, itemName: 1 })
    .lean();

  const centers = await DistributionCenter.find({ isActive: true }).sort({ name: 1 }).lean();

  res.json({
    success: true,
    count: items.length,
    items,
    centers,
  });
});

export const createDistributionCenter = asyncHandler(async (req, res) => {
  const { name, code, address, city = 'Tirupati', contactPhone, managerName, coordinates } =
    req.body;

  const coords =
    Array.isArray(coordinates) && coordinates.length === 2
      ? [Number(coordinates[0]), Number(coordinates[1])]
      : [79.4192, 13.6288];

  const center = await DistributionCenter.create({
    name,
    code,
    address,
    city,
    contactPhone,
    managerName,
    location: { type: 'Point', coordinates: coords },
  });

  await logActivity({
    actor: req.user,
    action: 'DISTRIBUTION_CENTER_CREATED',
    entityType: 'DistributionCenter',
    entityId: center._id,
    details: { name: center.name, code: center.code },
    ipAddress: req.ip,
  });

  res.status(201).json({ success: true, center });
});

export const listDistributionCenters = asyncHandler(async (req, res) => {
  const centers = await DistributionCenter.find({ isActive: true }).sort({ name: 1 }).lean();
  res.json({ success: true, centers });
});

export const createInventoryItem = asyncHandler(async (req, res) => {
  const {
    itemName,
    category,
    availableQuantity = 0,
    unit = 'kits',
    minimumThreshold = 20,
    distributionCenterId,
  } = req.body;

  if (Number(availableQuantity) < 0) {
    throw new AppError('Available quantity cannot be negative.', 400);
  }

  const center = await DistributionCenter.findById(distributionCenterId);
  if (!center) throw new AppError('Distribution center not found.', 404);

  const item = await runWithTransaction(async (session) => {
    const [created] = await InventoryItem.create(
      [
        {
          itemName,
          category,
          availableQuantity: Number(availableQuantity),
          reservedQuantity: 0,
          unit,
          minimumThreshold: Number(minimumThreshold),
          distributionCenter: center._id,
          lastUpdatedBy: req.user._id,
        },
      ],
      session ? { session } : {}
    );

    if (created.availableQuantity > 0) {
      await InventoryTransaction.create(
        [
          {
            inventoryItem: created._id,
            distributionCenter: center._id,
            type: 'restock',
            quantity: created.availableQuantity,
            previousAvailable: 0,
            newAvailable: created.availableQuantity,
            previousReserved: 0,
            newReserved: 0,
            performedBy: req.user._id,
            remarks: 'Initial stock creation',
          },
        ],
        session ? { session } : {}
      );
    }

    return created;
  });

  await checkAndNotifyLowStock(item);
  emitSocketEvent('role:admin', 'inventory:updated', { itemId: item._id });

  const populated = await InventoryItem.findById(item._id).populate(
    'distributionCenter',
    'name code address'
  );

  res.status(201).json({ success: true, item: populated });
});

export const updateInventoryItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    itemName,
    category,
    unit,
    minimumThreshold,
    stockDelta,
    newAvailableQuantity,
    remarks = 'Stock updated by administrator',
  } = req.body;

  const updated = await runWithTransaction(async (session) => {
    const item = await InventoryItem.findById(id).session(session || null);
    if (!item) throw new AppError('Inventory item not found.', 404);

    const prevAvail = item.availableQuantity;
    let nextAvail = prevAvail;
    let txType = null;
    let txQty = 0;

    if (stockDelta !== undefined && stockDelta !== null && Number(stockDelta) !== 0) {
      const delta = Number(stockDelta);
      nextAvail = prevAvail + delta;
      if (nextAvail < 0) {
        throw new AppError('Stock adjustment would result in negative inventory.', 400);
      }
      txType = delta > 0 ? 'restock' : 'adjustment';
      txQty = Math.abs(delta);
    } else if (newAvailableQuantity !== undefined && newAvailableQuantity !== null) {
      const target = Number(newAvailableQuantity);
      if (target < 0) {
        throw new AppError('Available quantity cannot be negative.', 400);
      }
      if (target !== prevAvail) {
        nextAvail = target;
        txType = target > prevAvail ? 'restock' : 'adjustment';
        txQty = Math.abs(target - prevAvail);
      }
    }

    if (itemName) item.itemName = itemName;
    if (category) item.category = category;
    if (unit) item.unit = unit;
    if (minimumThreshold !== undefined) item.minimumThreshold = Number(minimumThreshold);
    item.availableQuantity = nextAvail;
    item.lastUpdatedBy = req.user._id;
    await item.save(session ? { session } : {});

    if (txType) {
      await InventoryTransaction.create(
        [
          {
            inventoryItem: item._id,
            distributionCenter: item.distributionCenter,
            type: txType,
            quantity: txQty,
            previousAvailable: prevAvail,
            newAvailable: nextAvail,
            previousReserved: item.reservedQuantity,
            newReserved: item.reservedQuantity,
            performedBy: req.user._id,
            remarks,
          },
        ],
        session ? { session } : {}
      );
    }

    return item;
  });

  await checkAndNotifyLowStock(updated);
  emitSocketEvent('role:admin', 'inventory:updated', { itemId: updated._id });

  const populated = await InventoryItem.findById(updated._id).populate(
    'distributionCenter',
    'name code address'
  );

  res.json({ success: true, item: populated });
});

export const archiveInventoryItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const item = await InventoryItem.findById(id);
  if (!item) throw new AppError('Inventory item not found.', 404);
  if (item.reservedQuantity > 0) {
    throw new AppError('Cannot archive an item with active reserved stock.', 400);
  }

  item.isArchived = true;
  item.lastUpdatedBy = req.user._id;
  await item.save();

  await logActivity({
    actor: req.user,
    action: 'INVENTORY_ARCHIVED',
    entityType: 'InventoryItem',
    entityId: item._id,
    details: { itemName: item.itemName },
  });

  emitSocketEvent('role:admin', 'inventory:updated', { itemId: item._id });

  res.json({ success: true, message: 'Inventory item archived.', item });
});

export const getLowStockItems = asyncHandler(async (req, res) => {
  const items = await InventoryItem.find({
    isArchived: false,
    $expr: { $lte: ['$availableQuantity', '$minimumThreshold'] },
  })
    .populate('distributionCenter', 'name code')
    .sort({ availableQuantity: 1 })
    .lean();

  res.json({ success: true, count: items.length, items });
});

export const getInventoryTransactions = asyncHandler(async (req, res) => {
  const { itemId, limit = 100 } = req.query;
  const query = itemId ? { inventoryItem: itemId } : {};

  const transactions = await InventoryTransaction.find(query)
    .populate('inventoryItem', 'itemName category unit')
    .populate('distributionCenter', 'name code')
    .populate('sosRequest', 'requestId')
    .populate('performedBy', 'name role')
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(limit) || 100, 300))
    .lean();

  res.json({ success: true, count: transactions.length, transactions });
});
