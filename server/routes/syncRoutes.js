import { Router } from 'express';
import { processOfflineSync, getSyncStatus } from '../controllers/syncController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.post('/', processOfflineSync);
router.get('/status', getSyncStatus);

export default router;
