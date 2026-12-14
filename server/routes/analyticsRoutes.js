import { Router } from 'express';
import {
  getDashboardStats,
  getRequestAnalytics,
  getDeliveryAnalytics,
  getVolunteerAnalytics,
  exportRequestsCSV,
  getActivityLogs,
} from '../controllers/analyticsController.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorizeRoles('admin'));

router.get('/dashboard', getDashboardStats);
router.get('/requests', getRequestAnalytics);
router.get('/deliveries', getDeliveryAnalytics);
router.get('/volunteers', getVolunteerAnalytics);
router.get('/export-csv', exportRequestsCSV);
router.get('/activity-logs', getActivityLogs);

export default router;
