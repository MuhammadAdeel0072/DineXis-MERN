import toast from 'react-hot-toast';
import api from '../services/api';
import { errorText, openReceipt } from '../utils/orderText';

/** Open the bill or receipt on paper of A4 size, or for an 80 mm till roll. */
const ReceiptButtons = ({ order, verb = '' }) => {
  const name = order.isPaid ? 'receipt' : 'bill';
  const label = verb ? `${verb}${name}` : name[0].toUpperCase() + name.slice(1);
  const open = (size) => openReceipt(api, order, size)
    .then((opened) => { if (!opened) toast.error('Allow pop-ups to open the receipt'); })
    .catch((err) => toast.error(errorText(err, 'The receipt could not be opened')));
  return (
    <>
      <button type="button" onClick={() => open()} className="dx-btn-ghost dx-small">{label}</button>
      <button type="button" onClick={() => open('80mm')} aria-label={`${label} on a till roll`} className="dx-btn-ghost dx-small">Till roll</button>
    </>
  );
};

export default ReceiptButtons;
