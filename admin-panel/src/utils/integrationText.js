export const ENVIRONMENT = { sandbox: 'Sandbox', production: 'Live' };
export const when = (at) => (at ? new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
