import { useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useBranches } from '../hooks/useBranches';

/** The owner looks at all branches or works in one. Others have one branch. */
const BranchPicker = () => {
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
    <select aria-label="Branch" value={chosen} onChange={(e) => choose(e.target.value)} className="dx-input min-w-0 !w-auto max-w-[9rem] sm:max-w-[14rem] lg:ml-72">
      <option value="all">All branches</option>
      {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
    </select>
  );
};

export default BranchPicker;
