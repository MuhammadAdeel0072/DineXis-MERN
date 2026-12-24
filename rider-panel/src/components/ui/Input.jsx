import { useId } from 'react';

// Shared labelled input: label is programmatically associated, errors and
// hints are linked with aria-describedby, target height is at least 48px.
const Input = ({
    label,
    icon: Icon,
    type = 'text',
    value,
    onChange,
    required = false,
    placeholder,
    error,
    hint,
    id,
    className = '',
    ...props
}) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const describedBy = [
        error ? `${inputId}-error` : null,
        hint ? `${inputId}-hint` : null,
    ].filter(Boolean).join(' ') || undefined;

    return (
        <div className={className}>
            {label && (
                <label htmlFor={inputId} className="dx-label">
                    {label}
                    {required && <span aria-hidden="true" className="text-error"> *</span>}
                </label>
            )}
            <div className="relative">
                {Icon && (
                    <Icon
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                        size={20}
                        aria-hidden="true"
                    />
                )}
                <input
                    id={inputId}
                    type={type}
                    value={value}
                    onChange={onChange}
                    required={required}
                    placeholder={placeholder}
                    aria-invalid={!!error}
                    aria-describedby={describedBy}
                    className={`dx-input min-h-[52px] ${Icon ? 'pl-12' : ''}`}
                    {...props}
                />
            </div>
            {hint && !error && <p id={`${inputId}-hint`} className="dx-hint">{hint}</p>}
            {error && <p id={`${inputId}-error`} className="dx-field-error">{error}</p>}
        </div>
    );
};

export default Input;
