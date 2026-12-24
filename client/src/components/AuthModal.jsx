import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

/**
 * AuthModal — prompts the customer to sign in (email one-time code).
 * No separate sign-up step is needed for customers.
 */
const AuthModal = ({ onClose }) => {
    const closeRef = useRef(null);

    useEffect(() => {
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    return createPortal(
        <div className="dx-modal-backdrop z-[100] bg-black/90" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="auth-title"
                aria-describedby="auth-desc"
                className="dx-card dx-modal-panel w-full max-w-md rounded-[2rem] p-6 sm:p-10 relative text-center"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    aria-label="Close sign-in prompt"
                    className="dx-touch absolute top-4 right-4 flex items-center justify-center rounded-2xl text-muted hover:text-white hover:bg-white/5 border border-white/10"
                >
                    <X size={22} aria-hidden="true" />
                </button>

                <h2 id="auth-title" className="text-3xl sm:text-4xl font-serif font-black tracking-tight mb-2">
                    <span className="text-white">Dine</span><span className="text-gold">Xis</span>
                </h2>
                <p id="auth-desc" className="dx-help mb-8">
                    Sign in with your email to order food, book a table, and track your orders.
                    We will email you a one-time code — no password needed.
                </p>

                <div className="flex flex-col gap-3">
                    <Link to="/signin" onClick={onClose} className="dx-btn-primary w-full py-4 text-sm uppercase tracking-widest">
                        Sign in with email
                    </Link>
                    <button type="button" onClick={onClose} className="dx-btn-ghost w-full">
                        Continue browsing
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default AuthModal;
