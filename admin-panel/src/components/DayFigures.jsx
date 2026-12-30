import { Kpi } from './ui';
import { accountName, differenceText, money } from '../utils/moneyText';

export const Line = ({ label, children, strong = false }) => (
  <p className={`flex justify-between gap-4 py-1.5 ${strong ? 'font-bold' : 'text-[15px]'}`}>
    <span className={strong ? 'text-ink' : 'text-soft'}>{label}</span>
    <span className={`text-right dx-break ${strong ? 'dx-h2' : 'font-semibold'}`}>{children}</span>
  </p>
);

export const Panel = ({ title, children, className = '' }) => (
  <section aria-label={title} className={`dx-card p-5 md:p-[22px] ${className}`}><h2 className="dx-h3 mb-3">{title}</h2>{children}</section>
);

/** A day's money: sales, accounts, expenses and cash. */
const DayFigures = ({ figures, lead }) => {
  const { sales, accounts, expenses, cash, orders, profit } = figures;
  const counted = cash.drawers.filter((d) => d.status !== 'open');
  const anyCount = counted.length > 0 || cash.settlements.length > 0;
  return (
    <div className="space-y-[22px]">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Kpi label="Sales" value={money(sales.net)} note="After tax and refunds" />
        <Kpi label="Expenses" value={money(expenses.total)} note={profit ? 'Only what was recorded' : 'Without salaries'} />
        {profit && <Kpi label="Sales less expenses" value={money(profit.result)} note="Profit only if every cost was recorded" tone={profit.result < 0 ? 'text-danger' : 'text-ink'} />}
        <Kpi label="Cash check" value={anyCount ? differenceText(cash.difference) : 'Not counted yet'} note="Counted drawers and rider cash" tone={anyCount && cash.difference !== 0 ? 'text-danger' : 'text-ink'} />
        {!profit && <Kpi label="Orders" value={orders.placed} note={`${orders.cancelled} cancelled`} />}
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-[22px] items-start">
        <div className="space-y-[22px] min-w-0">
        {lead}
      <section aria-label="Accounts" className="dx-card overflow-hidden">
        <h2 className="dx-h3 p-5">Where the money moved</h2>
        <div className="dx-table-wrap">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-soft">
              {['Account', 'Payments', 'Received', 'Refunds', 'Expenses', 'Net'].map((h, i) => <th key={h} scope="col" className={`px-4 sm:px-6 py-3 font-bold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.account} className="border-t border-line text-ink tabular-nums">
                  <th scope="row" className="px-4 sm:px-6 py-3 text-left font-semibold">{accountName(a.account)}{a.ownerOnly && <span className="block text-xs font-normal text-soft">Without payments only the owner sees</span>}</th>
                  <td className="px-4 sm:px-6 py-3 text-right">{a.payments}</td>
                  {['received', 'refunds', 'expenses', 'net'].map((key) => <td key={key} className={`px-4 sm:px-6 py-3 text-right whitespace-nowrap ${key === 'net' ? 'font-bold' : ''}`}>{money(a[key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
        <Panel title="Drawers and rider cash">
          {!cash.drawers.length && !cash.settlements.length && <p className="text-sm text-soft">No cash shift was opened.</p>}
          <ul className="divide-y divide-line">
            {cash.drawers.map((d) => (
              <li key={d._id} className="py-2 text-sm">
                <p className="flex justify-between gap-4"><span className="text-ink font-semibold break-words min-w-0">{d.cashier}</span>
                  <span className={d.status === 'open' ? 'text-rust' : d.difference === 0 ? 'text-ok' : 'text-danger'}>{d.status === 'open' ? 'Still open' : differenceText(d.difference)}</span></p>
                {d.status !== 'open' && <p className="text-xs text-soft">Expected {money(d.expected)}, counted {money(d.counted)}{d.reason ? `. ${d.reason}` : ''}{d.approvedBy ? `. Approved by ${d.approvedBy}` : ''}</p>}
              </li>
            ))}
            {cash.settlements.map((s, i) => (
              <li key={i} className="py-2 text-sm">
                <p className="flex justify-between gap-4"><span className="text-ink font-semibold break-words min-w-0">{s.rider} (rider)</span><span className={s.difference === 0 ? 'text-ok' : 'text-danger'}>{differenceText(s.difference)}</span></p>
                <p className="text-xs text-soft">Owed {money(s.expected)}, handed in {money(s.received)}{s.reason ? `. ${s.reason}` : ''}</p>
              </li>
            ))}
          </ul>
        </Panel>
        </div>
        <div className="space-y-[22px] min-w-0">
        <Panel title="Sales">
          <Line label={`Received in ${sales.payments} ${sales.payments === 1 ? 'payment' : 'payments'}`}>{money(sales.received)}</Line>
          <Line label="Refunds">{money(-sales.refunds)}</Line>
          <Line label="Tax collected, less tax given back">{money(-sales.tax)}</Line>
          <div className="border-t border-line mt-2 pt-2"><Line strong label="Sales">{money(sales.net)}</Line></div>
          <Line label="Orders placed">{orders.placed}</Line>
          <Line label="Orders cancelled">{orders.cancelled}</Line>
        </Panel>
        <Panel title="Expenses">
          {Object.keys(expenses.byCategory).length === 0 && <p className="text-sm text-soft">No expenses recorded.</p>}
          {Object.entries(expenses.byCategory).map(([category, amount]) => <Line key={category} label={category}>{money(amount)}</Line>)}
          <div className="border-t border-line mt-2 pt-2"><Line strong label="Expenses">{money(expenses.total)}</Line></div>
          {cash.takenOut.length > 0 && (
            <div className="mt-4">
              <h3 className="dx-label">Taken from drawers, not recorded as an expense</h3>
              {cash.takenOut.map((t, i) => <Line key={i} label={`${t.reason} (${t.cashier})`}>{money(t.amount)}</Line>)}
            </div>
          )}
        </Panel>
        <Panel title="Where the cash is">
          <Line label="Taken into drawers">{money(cash.inDrawers)}</Line>
          <Line label="Handed in by riders">{money(cash.fromRiders)}</Line>
          <Line label="Still with riders">{money(cash.withRiders)}</Line>
          {cash.noDrawer !== 0 && <Line label="Taken without a drawer">{money(cash.noDrawer)}</Line>}
          <div className="border-t border-line mt-2 pt-2"><Line strong label="Cash from customers">{money(cash.received)}</Line></div>
        </Panel>
        </div>
      </div>
    </div>
  );
};

export default DayFigures;
