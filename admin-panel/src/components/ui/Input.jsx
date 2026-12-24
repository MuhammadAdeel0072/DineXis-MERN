import React, { useId } from 'react';

/**
 * Shared admin text field: label is programmatically associated with the
 * input, required fields are marked in text (not colour alone), and
 * hint/error text is linked with aria-describedby + aria-invalid.
 */
const Input = ({
    label,
    icon: Icon,
    type = 'text',
    value,
    onChange,
    required = false,
    placeholder,
    hint,
    error,
    id,
    className = '',
    inputClassName = '',
    ...props
}) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

    return (
        <div className={`space-y-2 min-w-0 ${className}`}>
            {label && (
                <label htmlFor={inputId} className="dx-label !mb-0 ml-1">
                    {label}
                    {required && (
                        <span className="text-error normal-case tracking-normal"> *<span className="sr-only"> (required)</span></span>
                    )}
                </label>
            )}
            <div className="relative group/input">
                {Icon && (
                    <Icon
                        aria-hidden="true"
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-muted/60 group-focus-within/input:text-gold transition-colors"
                        size={20}
                    />
                )}
                <input
                    id={inputId}
                    type={type}
                    value={value}
                    onChange={onChange}
                    required={required}
                    placeholder={placeholder}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy}
                    className={`dx-input !rounded-2xl !py-4 text-base ${Icon ? '!pl-12' : ''} font-medium placeholder:text-muted/60 ${error ? '!border-error/60' : ''} ${inputClassName}`}
                    {...props}
                />
            </div>
            {hint && !error && (
                <p id={hintId} className="text-xs text-muted ml-1">{hint}</p>
            )}
            {error && (
                <p id={errorId} role="alert" className="text-xs font-semibold text-error ml-1">{error}</p>
            )}
        </div>
    );
};

export default Input;
