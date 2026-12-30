// Words for meal plans.
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const STATUS = {
  ACTIVE: ['Active', 'dx-badge-success'], PAUSED: ['Paused', 'dx-badge-warning'], CANCELLED: ['Cancelled', 'dx-badge-error'],
  COMPLETED: ['Completed', 'dx-badge-info'], EXPIRED: ['Expired', ''], PENDING: ['Waiting for payment', 'dx-badge-gold'],
};
export const PAYMENT = { PAID: ['Paid', 'dx-badge-success'], FAILED: ['Failed', 'dx-badge-error'], PENDING: ['Waiting', 'dx-badge-warning'] };
export const isEnding = (plan) => plan.status === 'ACTIVE' && plan.remainingDays <= 3;

export const clockText = (time) => {
  const [hours, minutes] = String(time || '').split(':').map(Number);
  return Number.isFinite(hours) ? new Date(2000, 0, 1, hours, minutes || 0).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
};

/** "Tomorrow, 1:00 PM" for a plan that runs, or why there is none. */
export const nextDelivery = (plan, now = new Date()) => {
  if (plan.status !== 'ACTIVE') return STATUS[plan.status]?.[0] || plan.status;
  const [hours, minutes] = String(plan.deliveryTime || '0:0').split(':').map(Number);
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hours, minutes || 0);
    const day = DAYS[(at.getDay() + 6) % 7];
    if (at > now && plan.deliveryDays?.includes(day)) return `${ahead === 0 ? 'Today' : ahead === 1 ? 'Tomorrow' : day.slice(0, 3)}, ${clockText(plan.deliveryTime)}`;
  }
  return 'No delivery days';
};
