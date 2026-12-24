// Shared button: dx-* design system, minimum 48px target for
// gloved (chef) / one-handed mobile (rider) use.
const Button = ({
    children,
    type = 'button',
    disabled = false,
    loading = false,
    loadingLabel = 'Working…',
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
        sm: 'min-h-[48px] px-4 text-sm',
        md: 'min-h-[52px] px-6 text-sm',
        lg: 'min-h-[56px] px-8 text-base',
    };

    return (
        <button
            type={type}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={`dx-btn ${variantClasses[variant] || variantClasses.primary} ${sizeClasses[size] || sizeClasses.md} ${className}`}
            {...props}
        >
            {loading ? (
                <>
                    <span className="w-5 h-5 border-2 border-current/30 border-t-current rounded-full animate-spin" aria-hidden="true" />
                    <span>{loadingLabel}</span>
                </>
            ) : (
                <>
                    {Icon && <Icon size={20} aria-hidden="true" />}
                    {children}
                </>
            )}
        </button>
    );
};

export default Button;
