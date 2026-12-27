/**
 * DineXis Branding Component
 * Implements consistent typography and logo across all panels
 */

// Logo component - renders DineXis branding
export const BrandLogo = ({ 
  size = 'md', 
  showTagline = false, 
  className = '',
  variant = 'default' // 'default', 'minimal', 'full'
}) => {
  const sizeMap = {
    sm: { dine: 'text-lg', xis: 'text-lg', tag: 'text-[8px]' },
    md: { dine: 'text-2xl md:text-3xl', xis: 'text-2xl md:text-3xl', tag: 'text-[9px] md:text-[10px]' },
    lg: { dine: 'text-4xl md:text-5xl', xis: 'text-4xl md:text-5xl', tag: 'text-[10px] md:text-[12px]' },
    xl: { dine: 'text-5xl md:text-6xl', xis: 'text-5xl md:text-6xl', tag: 'text-[12px] md:text-[14px]' },
  };

  const sizes = sizeMap[size];

  if (variant === 'minimal') {
    return (
      <div className={`inline-flex items-baseline gap-1 ${className}`}>
        <span className={`${sizes.dine} font-serif font-black tracking-tighter text-white`}>
          Dine
        </span>
        <span className={`${sizes.xis} font-serif font-black tracking-tighter text-gold`}>
          Xis
        </span>
      </div>
    );
  }

  if (variant === 'full') {
    return (
      <div className={`flex flex-col ${className}`}>
        <div className="inline-flex items-baseline gap-1">
          <span className={`${sizes.dine} font-serif font-bold text-white`}>
            Dine
          </span>
          <span className={`${sizes.xis} font-serif font-bold text-gold`}>
            Xis
          </span>
        </div>
        <p className={`${sizes.tag} font-black uppercase tracking-[0.3em] text-gold/40 mt-1 italic`}>
          Exquisite Taste, Premium Experience
        </p>
      </div>
    );
  }

  // Default variant - logo with optional tagline
  return (
    <div className={`flex flex-col ${className}`}>
      <div className="inline-flex items-baseline gap-1">
        <span className={`${sizes.dine} font-serif font-black tracking-tighter text-white`}>
          Dine
        </span>
        <span className={`${sizes.xis} font-serif font-black tracking-tighter text-gold`}>
          Xis
        </span>
      </div>
      {showTagline && (
        <p className={`${sizes.tag} font-black uppercase tracking-[0.3em] text-gold/40 mt-1 italic`}>
          Culinary Excellence
        </p>
      )}
    </div>
  );
};

export default BrandLogo;
