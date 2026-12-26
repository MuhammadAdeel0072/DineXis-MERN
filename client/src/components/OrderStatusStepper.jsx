import { Check, Package, Clock, Truck, MapPin, UserCheck, XCircle } from 'lucide-react';

const STAGES = [
    { status: 'PREPARING', label: 'Preparing', icon: Clock },
    { status: 'READY_FOR_DELIVERY', label: 'Ready to go', icon: Package },
    { status: 'ASSIGNED', label: 'Rider assigned', icon: UserCheck },
    { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery', icon: Truck },
    { status: 'DELIVERED', label: 'Delivered', icon: MapPin },
];

const PICKUP_STAGES = [
    { status: 'PREPARING', label: 'Preparing', icon: Clock },
    { status: 'READY_FOR_DELIVERY', label: 'Ready to collect', icon: Package },
    { status: 'DELIVERED', label: 'Collected', icon: Check },
];

const STAGE_MAP = {
    PENDING: 0, RECEIVED: 0, CONFIRMED: 0, PREPARING: 0, COOKING: 0, COOKED: 1,
    READY_FOR_DELIVERY: 1, READY: 1, PACKED: 1, DISPATCHED: 1,
    ASSIGNED: 2, ACCEPTED: 2, RIDER_ASSIGNED: 2,
    PICKED_UP: 3, OUT_FOR_DELIVERY: 3, ARRIVED: 3, CASH_COLLECTED: 3, DELIVERY_FAILED: 3,
    DELIVERED: 4, COMPLETED: 4,
};

const OrderStatusStepper = ({ currentStatus, orderType }) => {
    const normalized = currentStatus?.toUpperCase();

    if (normalized === 'CANCELLED') {
        return (
            <div role="status" className="dx-alert-error">
                <XCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <p><strong>This order was cancelled.</strong> If you paid online, please contact the restaurant about your payment.</p>
            </div>
        );
    }

    const isPickup = orderType === 'pickup';
    const stages = isPickup ? PICKUP_STAGES : STAGES;
    const currentIndex = Math.min(STAGE_MAP[normalized] ?? 0, stages.length - 1);
    const currentLabel = stages[currentIndex].label;

    return (
        <div className="py-6 sm:py-10 px-0 sm:px-4">
            <p className="sr-only" role="status">Order status: {currentLabel}. Step {currentIndex + 1} of {stages.length}.</p>
            <ol aria-label="Order progress" className="relative flex justify-between">
                <li aria-hidden="true" className="absolute top-[22px] left-0 right-0 h-[2px] bg-white/10 z-0 list-none">
                    <div
                        className="h-full bg-gold transition-all duration-500"
                        style={{ width: `${(currentIndex / (stages.length - 1)) * 100}%` }}
                    />
                </li>
                {stages.map((stage, idx) => {
                    const isCompleted = idx < currentIndex;
                    const isActive = idx === currentIndex;
                    const Icon = stage.icon;
                    const stateText = isCompleted ? 'completed' : isActive ? 'current step' : 'not yet';
                    return (
                        <li
                            key={stage.status}
                            aria-current={isActive ? 'step' : undefined}
                            className="relative z-10 flex flex-1 flex-col items-center gap-2 sm:gap-3 min-w-0 px-0.5"
                        >
                            <span
                                className={`w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-2xl flex items-center justify-center border-2 ${
                                    isActive || isCompleted
                                        ? 'bg-gold border-gold text-charcoal'
                                        : 'bg-surface-2 border-white/10 text-muted'
                                }`}
                            >
                                {isCompleted
                                    ? <Check className="w-5 h-5 stroke-[3]" aria-hidden="true" />
                                    : <Icon className="w-5 h-5" aria-hidden="true" />}
                            </span>
                            <span className={`text-center text-[11px] font-bold uppercase tracking-normal sm:tracking-wide dx-break leading-tight ${
                                isActive ? 'text-white' : isCompleted ? 'text-gold' : 'text-muted'
                            }`}>
                                {stage.label}
                                <span className="sr-only"> ({stateText})</span>
                            </span>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
};

export default OrderStatusStepper;
