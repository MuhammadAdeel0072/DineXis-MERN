import { Bars } from './ui';

const STAGES = ['Placed', 'Preparing', 'Ready', 'On the way', 'Delivered'];
const PICKUP_STAGES = ['Placed', 'Preparing', 'Ready to collect', 'Collected'];
const AT = {
  PENDING: 0, RECEIVED: 0, CONFIRMED: 0, PREPARING: 1, COOKING: 1, COOKED: 2, READY_FOR_DELIVERY: 2, READY: 2, PACKED: 2, DISPATCHED: 2,
  ASSIGNED: 2, ACCEPTED: 2, RIDER_ASSIGNED: 2, PICKED_UP: 3, OUT_FOR_DELIVERY: 3, ARRIVED: 3, CASH_COLLECTED: 3, DELIVERY_FAILED: 3, DELIVERED: 5, COMPLETED: 5,
};

/** How far the order is, as bars. */
const OrderStatusStepper = ({ currentStatus, orderType }) => <Bars label="Order progress" showNames={false} steps={orderType === 'pickup' ? PICKUP_STAGES : STAGES} now={AT[currentStatus?.toUpperCase()] ?? 0} />;

export default OrderStatusStepper;
