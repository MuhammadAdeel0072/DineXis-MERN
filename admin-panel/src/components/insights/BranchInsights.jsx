import { useInsight } from '../../hooks/useInsight';
import { minutes, num, pct, rs } from '../../utils/insightText';
import { Bars, Delta, Empty, Frame, Panel, Table } from './parts';
import { Spark } from './charts';

const BranchInsights = ({ query }) => {
  const state = useInsight(`branches?${query}`);
  return (
    <Frame state={state}>{({ rows, reason }) => {
      if (reason === 'one') return <Empty title="You are looking at one branch" action={<button type="button" onClick={() => { localStorage.setItem('dinexis_branch', 'all'); window.location.reload(); }} className="dx-btn-primary">Look at all branches</button>}>Choose all branches to compare them side by side.</Empty>;
      if (!rows.length) return <Empty title="You have one branch">When you add another under Branches, they are compared here.</Empty>;
      const sorted = [...rows].sort((a, b) => b.sales.now - a.sales.now);
      return (
        <>
          <Panel title="Sales by branch"><Bars rows={sorted.map((r) => ({ key: r.branch._id, label: r.branch.name, value: r.sales.now, text: rs(r.sales.now), note: <><span>{num(r.bills.now)} bills</span><Delta {...r.sales} /></> }))} /></Panel>
          <Panel title="Side by side" note="An expense counts for the branch that recorded it. If one branch pays for all, its remainder looks lower than it is.">
            <Table wide label="Branches side by side" heads={['Branch', 'Trend', 'Average bill', 'Expenses', 'Left after expenses', 'Cancelled', 'Time to cook', 'Rating']}
              rows={sorted.map((r) => ({ key: r.branch._id, cells: [r.branch.name, <span key="s" className="inline-block"><Spark values={r.line} /></span>, rs(r.averageBill.now), rs(r.expenses), rs(r.leftOver), pct(r.cancelledShare, 1), minutes(r.kitchenMinutes), r.rating === null ? '–' : r.rating.toFixed(1)] }))} />
          </Panel>
        </>
      );
    }}</Frame>
  );
};

export default BranchInsights;
