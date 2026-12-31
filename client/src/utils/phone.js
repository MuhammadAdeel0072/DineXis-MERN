/**
 * A Pakistani mobile number as the restaurant dials it: 03001234567.
 * Takes +92, 0092, 92, spaces, dashes and brackets. Empty when it is not one.
 */
export const mobileNumber = (value) => {
  const typed = String(value ?? '').trim();
  if (/[^\d\s()+.-]/.test(typed)) return '';
  const [, rest] = /^(?:(?:00)?92)?0?(3\d{9})$/.exec(typed.replace(/\D/g, '')) || [];
  return rest ? `0${rest}` : '';
};

/** The number saved in a profile, ready for a form. An unusual one is shown as it is. */
export const savedPhone = (user) => {
  const saved = user?.phone || user?.phoneNumber || '';
  return mobileNumber(saved) || saved;
};

export const PHONE_HELP = 'Enter a valid mobile number, like 0300 1234567.';
