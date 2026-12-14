import { Router } from 'express';
import { body } from 'express-validator';
import {
  listInventory,
  createInventoryItem,
  updateInventoryItem,
  archiveInventoryItem,
  getLowStockItems,
  getInventoryTransactions,
  listDistributionCenters,
  createDistributionCenter,
} from '../controllers/inventoryController.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { RELIEF_CATEGORIES } from '../models/InventoryItem.js';

const router = Router();

router.use(authenticate, authorizeRoles('admin'));

router.get('/', listInventory);
router.get('/low-stock', getLowStockItems);
router.get('/transactions', getInventoryTransactions);
router.get('/centers', listDistributionCenters);

router.post(
  '/centers',
  [
    body('name').trim().notEmpty().withMessage('Center name is required'),
    body('code').trim().notEmpty().withMessage('Center code is required'),
    body('address').trim().notEmpty().withMessage('Center address is required'),
  ],
  validateRequest,
  createDistributionCenter
);

router.post(
  '/',
  [
    body('itemName').trim().notEmpty().withMessage('Item name is required'),
    body('category').isIn(RELIEF_CATEGORIES).withMessage('Valid relief category is required'),
    body('distributionCenterId').notEmpty().withMessage('Distribution center is required'),
    body('availableQuantity').isInt({ min: 0 }).withMessage('Quantity must be 0 or greater'),
  ],
  validateRequest,
  createInventoryItem
);

router.patch('/:id', updateInventoryItem);
router.delete('/:id', archiveInventoryItem);

export default router;
