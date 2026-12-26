// Text components: import * as Typography from './Typography', then <Typography.H1>.
import { typographyClasses } from '../utils/typographyClasses';

export const H1 = ({ children, className = '' }) => (
  <h1 className={`${typographyClasses.heading1} ${className}`}>{children}</h1>
);

export const H2 = ({ children, className = '' }) => (
  <h2 className={`${typographyClasses.heading2} ${className}`}>{children}</h2>
);

export const H3 = ({ children, className = '' }) => (
  <h3 className={`${typographyClasses.heading3} ${className}`}>{children}</h3>
);

export const H4 = ({ children, className = '' }) => (
  <h4 className={`${typographyClasses.heading4} ${className}`}>{children}</h4>
);

export const Body = ({ children, className = '', size = 'md' }) => (
  <p className={`${size === 'md' ? typographyClasses.body : typographyClasses.bodySmall} ${className}`}>
    {children}
  </p>
);

export const Label = ({ children, className = '', size = 'md' }) => (
  <span className={`${size === 'md' ? typographyClasses.label : typographyClasses.labelSmall} ${className}`}>
    {children}
  </span>
);

export const Caption = ({ children, className = '' }) => (
  <span className={`${typographyClasses.caption} ${className}`}>{children}</span>
);

// Accent text wrapper
export const AccentText = ({ children, color = 'gold', className = '' }) => {
  const colorClass = color === 'white' ? typographyClasses.accentWhite : typographyClasses.accentGold;
  return <span className={`${colorClass} ${className}`}>{children}</span>;
};
