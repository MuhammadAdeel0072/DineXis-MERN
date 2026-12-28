import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import api from '../../services/api';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { useAuth } from '../../hooks/useAuth';
import { mayOpen } from '../../utils/pageAccess';
import { dayName } from '../../utils/moneyText';

const PAGES = { insights: 'Insights', menu: 'Menu', inventory: 'Stock', purchases: 'Stock', expenses: 'Expenses', orders: 'Orders', workforce: 'Roster' };
const PATHS = { insights: '/insights', menu: '/menu', inventory: '/stock', purchases: '/stock', expenses: '/expenses', orders: '/orders', workforce: '/roster' };

/**
 * Explains the open page in words, when the owner switched the assistant on.
 * It only writes: each suggestion waits for a person, and accepting one changes
 * nothing by itself.
 */
const Assistant = ({ topic, query }) => {
  const { data, load } = useLoad('/assistant');
  const { can } = useAuth();
  const { busy, save } = useSave();
  const [fresh, setFresh] = useState(null);
  if (!data?.on || !data.topics.some((t) => t.key === topic)) return null;
  const notes = data.notes.filter((n) => n.topic === topic);
  const note = notes.find((n) => n._id === fresh) || notes[0];
  const isFull = data.used >= data.limit;
  const ask = () => save(async () => (await api.post('/assistant', { topic, ...Object.fromEntries(new URLSearchParams(query)) })).data, null, (made) => { setFresh(made._id); load(); });
  const decide = (suggestion, accepted) => save(() => api.put(`/assistant/${note._id}/suggestions/${suggestion._id}`, { accepted }), accepted ? 'Kept as something to do' : 'Dismissed', load);
  return (
    <section aria-label="Assistant" className="ins-panel p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><h2 className="ins-h2 flex items-center gap-2"><Sparkles className="w-4 h-4 text-gold" aria-hidden="true" />Explain these figures</h2>
          <p className="text-sm text-muted mt-0.5 max-w-prose">Written by Claude from the totals on this page. It can be wrong, so check before you act.</p></div>
        <button type="button" disabled={busy || isFull} onClick={ask} className="dx-btn-ghost">{busy ? 'One moment…' : isFull ? 'Limit for this month reached' : note ? 'Explain again' : 'Explain'}</button>
      </div>
      {note && (
        <div className="mt-4 pt-4 border-t border-white/10 space-y-4 max-w-prose" aria-live="polite">
          <p className="text-soft-white">{note.summary}</p>
          {note.points.length > 0 && <ul className="list-disc pl-5 space-y-1 text-sm text-soft-white">{note.points.map((p, i) => <li key={i}>{p.text}</li>)}</ul>}
          {note.suggestions.length > 0 && (
            <div><h3 className="font-semibold text-soft-white">What you could look at</h3>
              <ul className="divide-y divide-white/10">{note.suggestions.map((s) => (
                <li key={s._id} className="py-3 space-y-2">
                  <div><p className={`font-medium ${s.state === 'dismissed' ? 'text-muted line-through' : 'text-soft-white'}`}>{s.title}</p><p className="text-sm text-muted">{s.why}</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.state === 'open' ? <>
                      <button type="button" disabled={busy} onClick={() => decide(s, true)} aria-label={`Keep: ${s.title}`} className="dx-btn-ghost">Keep</button>
                      <button type="button" disabled={busy} onClick={() => decide(s, false)} aria-label={`Dismiss: ${s.title}`} className="dx-btn-ghost">Dismiss</button>
                    </> : <span className="text-sm text-muted">{s.state === 'accepted' ? 'You kept this' : 'You dismissed this'}</span>}
                    {PATHS[s.page] && mayOpen(can, PATHS[s.page]) && <Link to={PATHS[s.page]} className="ins-link">Open {PAGES[s.page]}</Link>}
                  </div>
                </li>
              ))}</ul></div>
          )}
          {note.unknown.length > 0 && <p className="text-sm text-muted">Cannot be seen in these figures: {note.unknown.join(' ')}</p>}
          <p className="text-xs text-muted">About {dayName(note.period.from)}{note.period.to !== note.period.from ? ` to ${dayName(note.period.to)}` : ''}, written {new Date(note.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. {data.used} of {data.limit} answers used this month.</p>
        </div>
      )}
    </section>
  );
};

export default Assistant;
