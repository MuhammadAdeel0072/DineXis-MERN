export const addressText = (a) => [a.street || a.address, a.landmark, a.area, a.city, a.state, a.zipCode].filter(Boolean).join(', ');
