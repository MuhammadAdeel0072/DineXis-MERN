import Dialog from './Dialog';
import ReceiptButtons from './ReceiptButtons';
import { orderName, rupees } from '../utils/orderText';

/** Shown after a sale or a payment: the change, and the receipt. */
const SaleDone = ({ order, payment, closeText = 'Next order', onClose }) => (
  <Dialog title={`Order ${orderName(order)}`} onClose={onClose}>
    <div className="space-y-4 text-center">
      {payment?.change > 0 && <p className="bg-ok-bg text-ok rounded-[20px] p-4 dx-h2">Give back {rupees(payment.change)}</p>}
      <p className="text-ink">{order.isPaid ? `Paid. Receipt ${order.receiptNumber}.` : order.paymentStatus === 'pending' ? `Sent to the kitchen. ${order.paidAmount > 0 ? `${rupees(order.paidAmount)} is paid. ` : ''}Check the transfer under Payments before handing over.` : 'Sent to the kitchen. Not paid yet.'}</p>
      <div className="flex flex-wrap gap-3">
        <ReceiptButtons order={order} verb="Open " />
        <button type="button" data-autofocus onClick={onClose} className="dx-btn-primary flex-1">{closeText}</button>
      </div>
    </div>
  </Dialog>
);

export default SaleDone;
