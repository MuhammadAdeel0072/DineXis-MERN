import { Link } from 'react-router-dom';
import { ChevronRight, Star } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useInsight } from '../../hooks/useInsight';
import { mayOpen } from '../../utils/pageAccess';
import { num, pct, plural, rs } from '../../utils/insightText';
import { Bars, Delta, Figure, Figures, Frame, Panel, Whole } from './parts';

const date = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const share = (part, whole) => (whole > 0 ? part / whole : null);

const Guests = ({ query }) => {
  const { can } = useAuth();
  const state = useInsight(`guests?${query}`);
  return (
    <Frame state={state}>{({ now, before, ratings, lapsed, seesFeedback, period }) => {
      const each = (g) => (g.guests ? rs(g.sales / g.guests) : '–');
      const kinds = [['Came back', now.returning, 'var(--viz-now)'], ['First time', now.new, 'var(--viz-before)']];
      return (
        <>
          <div className="ins-panel overflow-hidden"><Figures>
            <Figure label="Guests with an account" about="Different people who paid for an order while signed in. Walk-in guests have no account and are counted as bills." value={num(now.guests)} hint={now.billsWithoutAccount ? `and ${plural(now.billsWithoutAccount, 'bill')} without one` : ''}><Delta now={now.guests} before={before.guests} /></Figure>
            <Figure label="Came back" about="Guests with an account who had also ordered before this period." value={pct(share(now.returning.guests, now.guests))}>{now.guests ? <Delta now={share(now.returning.guests, now.guests)} before={share(before.returning.guests, before.guests)} points /> : <span className="text-sm text-muted">No signed-in guests</span>}</Figure>
            <Figure label="First-time guests" value={num(now.new.guests)}><Delta now={now.new.guests} before={before.new.guests} /></Figure>
            <Figure label="Rating" value={ratings.average === null ? 'None yet' : `${ratings.average.toFixed(1)} of 5`} hint={ratings.count ? `From ${plural(ratings.count, 'guest')}` : ''}>{ratings.average === null ? <span className="text-sm text-muted">Guests rate after an order</span> : <Delta now={ratings.average} before={ratings.before} format={(n) => n.toFixed(1)} />}</Figure>
          </Figures></div>

          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <Panel title="New and returning guests" note="Guests with an account only.">
              {!now.guests ? <p className="text-sm text-muted">Nobody ordered with an account in this period. Online guests get one when they order.</p> : (
                <>
                  <Whole label="Share of sales" parts={kinds.map(([name, g, color]) => ({ name, value: g.sales, color }))} />
                  <div className="relative overflow-x-auto"><table className="ins-table"><thead><tr>{['', 'Guests', 'Sales', 'Each spent'].map((h) => <th key={h} scope="col">{h || <span className="sr-only">Kind</span>}</th>)}</tr></thead>
                    <tbody>{kinds.map(([name, g, color]) => <tr key={name}><th scope="row"><span className="inline-flex items-center gap-2 font-semibold"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />{name}</span></th><td>{num(g.guests)}</td><td>{rs(g.sales)}</td><td>{each(g)}</td></tr>)}</tbody></table></div>
                </>
              )}
            </Panel>
            <Panel title="What guests thought" actions={ratings.unanswered > 0 && mayOpen(can, '/feedback') && <Link to="/feedback" className="ins-link -my-2">Answer {plural(ratings.unanswered, 'unhappy guest')}<ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>
              {!ratings.count ? <p className="text-sm text-muted">No ratings in this period.</p> : (
                <ul className="space-y-2">{ratings.stars.map((s) => (
                  <li key={s.stars} className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-3 text-sm text-soft-white tabular-nums">
                    <span className="inline-flex items-center gap-1">{s.stars}<Star className="w-3.5 h-3.5 fill-current text-muted" aria-label="stars" /></span>
                    <span aria-hidden="true" className="h-2.5 rounded-r bg-white/5">{s.count > 0 && <span className="ins-grow block h-2.5 rounded-r" style={{ width: `max(3px, ${(s.count / ratings.count) * 100}%)`, background: 'var(--viz-now)' }} />}</span>
                    <span className="text-right">{s.count}</span>
                  </li>
                ))}</ul>
              )}
              {ratings.unhappy.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/10"><h3 className="text-sm font-semibold text-soft-white mb-2">What could be better</h3>
                  <ul className="space-y-3">{ratings.unhappy.map((r) => <li key={r.id} className="text-sm"><p className="text-soft-white break-words">“{r.comment}”</p><p className="text-muted">{plural(r.rating, 'star')}, {date(r.at)}. {r.answered ? 'Answered' : 'Not answered yet'}</p></li>)}</ul></div>
              )}
            </Panel>
          </div>

          {seesFeedback && (
            <Panel title="Regulars who stopped coming" note="Guests who ordered at least three times in the 12 weeks before this period, and not once in it.">
              {period.length < 28 ? <p className="text-sm text-muted">Choose four weeks or more. In a shorter period, a guest who did not order may simply be between visits.</p>
                : <Bars color="var(--viz-before)" empty="Every regular guest came back. Well done." rows={lapsed.people.map((p) => ({ key: p.id, label: p.name, value: p.spent, text: rs(p.spent), note: <span>{plural(p.orders, 'order')} in those weeks, the last on {date(p.last)}</span> }))} />}
              {lapsed.count > lapsed.people.length && <p className="mt-3 text-sm text-muted">And {lapsed.count - lapsed.people.length} more.</p>}
            </Panel>
          )}
        </>
      );
    }}</Frame>
  );
};

export default Guests;
