import { useLoad } from './useLoad';

const KEY = 'dinexis_branch';
const chosen = () => localStorage.getItem(KEY) || 'all';

/** Every branch that is open, and the one the owner is looking at. */
export const useBranches = () => {
  const { data } = useLoad('/branches');
  const branches = data?.branches || [];
  const several = branches.length > 1;
  return {
    branches, several, chosen: several && branches.some((b) => b._id === chosen()) ? chosen() : 'all',
    // Every page shows other records now, so all of them are loaded again.
    choose: (id) => { localStorage.setItem(KEY, id); window.location.reload(); },
    nameOf: (id) => branches.find((b) => b._id === (id || 'main'))?.name || '',
  };
};
