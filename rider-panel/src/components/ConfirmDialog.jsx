import { Answer, Sheet } from './ui';

/** A question before something that cannot be undone. */
const ConfirmDialog = ({ open, title, message, yes, no = 'Back', onConfirm, onCancel }) => (
  <Sheet open={open} title={title} onClose={onCancel}>
    <p className="dx-text text-soft">{message}</p>
    <Answer no={no} yes={yes} onNo={onCancel} onYes={onConfirm} />
  </Sheet>
);

export default ConfirmDialog;
