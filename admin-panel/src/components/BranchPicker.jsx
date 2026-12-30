import { useEffect } from 'react';
import { ChevronDown, Store } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';

/** The owner looks at all branches or works in one. Others have one branch. */
const BranchPicker = ({ className = '' }) => {
  const { can } = useAuth();
  const { branches, several, chosen, choose } = useBranches();
  const owner = can('owner');
  // A branch that was closed since cannot stay chosen.
  useEffect(() => {
    const saved = localStorage.getItem('dinexis_branch');
    if (owner && branches.length && saved && saved !== chosen) choose(chosen);
  }, [owner, branches, chosen, choose]);
  if (!owner || !several) return null;
  return (
    <div className={`relative ${className}`}>
      <Store className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] pointer-events-none" aria-hidden="true" />
      <select aria-label="Branch" value={chosen} onChange={(e) => choose(e.target.value)} className="dx-btn-ghost appearance-none w-full !justify-start !pl-11 !pr-10 !text-left truncate">
        <option value="all">All branches</option>
        {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
      </select>
      <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-soft pointer-events-none" aria-hidden="true" />
    </div>
  );
};

export default BranchPicker;
