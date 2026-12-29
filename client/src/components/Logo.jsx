/** The orange tile with a fork and a knife. */
const Logo = ({ className = 'text-[1.625rem]' }) => (
  <span className="inline-flex items-center gap-2.5">
    <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#f7941d" /><path d="M9 8v4a3 3 0 0 0 6 0V8M12 8v16M22 24V8c-2.6 1-4 3.600-4 7v2.500h4" fill="none" stroke="#2b1b10" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <span className={`font-head font-bold tracking-tight ${className}`}>DineXis</span>
  </span>
);

export default Logo;
