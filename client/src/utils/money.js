/** "Rs. 1,350" */
export const money = (amount) => (Number.isFinite(Number(amount)) && amount !== null ? `${amount < 0 ? '−' : ''}Rs. ${Math.abs(Number(amount)).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '—');
export const clock = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const day = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
/** "20:00" as "8:00 PM" */
export const hour = (time) => { const [h, m = '00'] = String(time).split(':'); return `${h % 12 || 12}:${m} ${h % 24 >= 12 ? 'PM' : 'AM'}`; };
