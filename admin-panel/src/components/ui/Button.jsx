import React from 'react';

/**
 * Shared admin button. Keeps its label visible while loading (with a
 * spinner) so the action being waited on is never ambiguous, blocks
 * duplicate submits, and always meets the 44px touch target.
 */
const Button = ({
    children,
    type = 'button',
    disabled = false,
    loading = false,
    loadingLabel,
    variant = 'primary',
    size = 'md',
    icon: Icon,
    className = '',
    ...props
}) => {
    const variantClasses = {
        primary: 'dx-btn-primary',
        ghost: 'dx-btn-ghost',
        danger: 'dx-btn-danger',
    };
    const sizeClasses = {
        sm: 'px-4 text-xs',
        md: 'px-6 text-sm',
        lg: 'px-8 py-4 text-base',
    };

    return (
        <button
            type={type}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={`${variantClasses[variant] || variantClasses.primary} uppercase tracking-widest ${sizeClasses[size] || sizeClasses.md} ${className}`}
            {...props}
        >
            {loading && (
                <span
                    aria-hidden="true"
                    className="w-5 h-5 shrink-0 border-2 border-current/30 border-t-current rounded-full animate-spin"
                />
            )}
            {!loading && Icon && <Icon size={20} aria-hidden="true" className="shrink-0" />}
            <span className="min-w-0 break-words">{loading && loadingLabel ? loadingLabel : children}</span>
        </button>
    );
};

export default Button;
