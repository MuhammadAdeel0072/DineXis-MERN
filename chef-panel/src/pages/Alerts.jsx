import { useState } from "react";
import { Check } from "lucide-react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import { Empty } from "../components/ui";
import { useAlertContext } from "../hooks/useAlertContext";
import { clock } from "../utils/orderText";

const COLOUR = { error: 'bg-danger-bg', warning: 'bg-warn-bg', info: 'bg-info-bg' };

const Alerts = () => {
  const { alerts, markRead, clearAll } = useAlertContext();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="dx-title max-lg:sr-only">Alerts</h1>
        {alerts.length > 0 && <button type="button" onClick={() => setAsking(true)} className="dx-btn-ghost ml-auto">Clear all</button>}
      </div>
      {alerts.length === 0 ? <Empty title="No alerts">Late, cancelled and new orders are listed here.</Empty> : (
        <ul aria-label="Alerts" className="space-y-4">
          {alerts.map((alert) => (
            <li key={alert.id} className={`flex flex-wrap items-center gap-4 p-5 rounded-3xl ${COLOUR[alert.kind] || COLOUR.info}`}>
              <div className="flex-1 min-w-[10rem]">
                <h2 className="dx-name dx-break">{alert.title}{!alert.read && <span className="inline-block w-2.5 h-2.5 ml-2.5 mb-0.5 rounded-full bg-brand"><span className="sr-only">(unread)</span></span>}</h2>
                <p className="dx-text dx-break">{alert.message}</p>
                <time dateTime={new Date(alert.timestamp).toISOString()} className="text-sm">{clock(alert.timestamp)}</time>
              </div>
              <span className="flex gap-3">
              {!alert.read && <button type="button" onClick={() => markRead(alert.id)} aria-label={`Mark as read: ${alert.title}`} title="Mark as read" className="dx-round"><Check className="w-5 h-5" aria-hidden="true" /></button>}
              <Link to={`/orders/${alert.orderId}`} onClick={() => markRead(alert.id)} aria-label={`Open: ${alert.title}`} className="dx-btn-ghost">Open</Link>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={asking} title="Clear all alerts?" message="The list becomes empty. The orders do not change." yes="Clear all" onCancel={() => setAsking(false)} onConfirm={() => { clearAll(); setAsking(false); toast.success('Alerts cleared'); }} />
    </>
  );
};

export default Alerts;
