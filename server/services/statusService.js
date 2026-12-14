import { AppError } from '../utils/errors.js';

/**
 * Valid SOS request status transitions.
 * Primary flow: Requested -> Assigned -> En Route -> Delivered
 */
export const VALID_SOS_TRANSITIONS = {
  Requested: ['Assigned', 'Cancelled'],
  Assigned: ['En Route', 'Cancelled', 'Reassignment Required', 'Delivery Issue'],
  'En Route': ['Delivered', 'Cancelled', 'Reassignment Required', 'Delivery Issue'],
  'Reassignment Required': ['Assigned', 'Cancelled'],
  'Delivery Issue': ['Assigned', 'En Route', 'Reassignment Required', 'Delivered', 'Cancelled'],
  Delivered: [],
  Cancelled: [],
};

export function assertValidStatusTransition(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) {
    throw new AppError(`Request is already in '${currentStatus}' status.`, 400);
  }
  const allowed = VALID_SOS_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      `Invalid status transition from '${currentStatus}' to '${nextStatus}'.`,
      400
    );
  }
}

export function computePriorityScore(urgency, createdAt = new Date()) {
  const baseWeight = urgency === 'Critical' ? 1000 : urgency === 'High' ? 600 : 300;
  const ageMinutes = Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 60000);
  // Waiting time boosts priority without ever letting Medium overtake Critical immediately
  return Math.round(baseWeight + Math.min(ageMinutes * 1.5, 250));
}
