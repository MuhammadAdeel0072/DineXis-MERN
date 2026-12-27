import { Link } from 'react-router-dom';
import { ShoppingBag, Calendar, Settings as SettingsIcon, UtensilsCrossed } from 'lucide-react';

const Section = ({ title, icon, children }) => {
    const Icon = icon;
    return (
    <section aria-label={title} className="dx-card p-5 sm:p-10 mb-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-gold/40" aria-hidden="true" />
        <div className="flex items-center gap-4 mb-6">
            <div className="w-11 h-11 shrink-0 bg-gold/10 rounded-2xl flex items-center justify-center border border-gold/20">
                <Icon className="w-5 h-5 text-gold" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-serif font-black text-white tracking-tight">{title}</h2>
        </div>
        <div className="space-y-4">{children}</div>
    </section>
    );
};

const FAQItem = ({ question, children }) => (
    <div className="p-5 sm:p-6 bg-white/[0.02] border border-white/5 rounded-3xl">
        <h3 className="text-white font-bold text-lg mb-2">{question}</h3>
        <div className="dx-help space-y-3">{children}</div>
    </div>
);

const Help = () => (
    <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-16 max-w-4xl">
        <div className="mb-10">
            <h1 className="text-4xl sm:text-5xl font-serif font-black text-white mb-3">Help</h1>
            <p className="dx-help max-w-2xl">
                Answers to common questions about ordering food, booking a table,
                meal plans, and your account. Each answer links to the page where
                you can do it.
            </p>
        </div>

        <Section title="Orders" icon={ShoppingBag}>
            <FAQItem question="How do I place an order?">
                <p>Browse the menu, add dishes to your cart, then go to checkout and confirm your delivery details and payment method.</p>
                <p><Link to="/menu" className="dx-btn-primary w-full sm:w-auto">Browse the menu</Link></p>
            </FAQItem>
            <FAQItem question="How do I track my order?">
                <p>Open your orders and choose “Track” on the order you are waiting for. You will see every step so far, and can cancel until the kitchen starts. After delivery you can rate the order there.</p>
                <p><Link to="/orders" className="dx-btn-ghost w-full sm:w-auto">View my orders</Link></p>
            </FAQItem>
            <FAQItem question="What does delivery cost?">
                <p>At checkout, choose your area. The fee, and any smallest order for that area, is shown before you confirm.</p>
            </FAQItem>
            <FAQItem question="Can I order the same food again?">
                <p>Yes. In your order history, choose “Reorder” on a past order. The same items go into your cart so you can check them before paying.</p>
                <p><Link to="/order-history" className="dx-btn-ghost w-full sm:w-auto">View order history</Link></p>
            </FAQItem>
        </Section>

        <Section title="Table bookings" icon={Calendar}>
            <FAQItem question="How do I book a table?">
                <p>Choose a date, time, and number of guests on the reservation page, then confirm your booking.</p>
                <p><Link to="/reservation" className="dx-btn-primary w-full sm:w-auto">Book a table</Link></p>
            </FAQItem>
            <FAQItem question="Where can I see or cancel my booking?">
                <p>Your bookings are listed on the reservation page and in your profile under “Booking history”. If a booking cannot be changed online, contact the restaurant.</p>
                <p><Link to="/profile" className="dx-btn-ghost w-full sm:w-auto">Open my profile</Link></p>
            </FAQItem>
        </Section>

        <Section title="Meal plans" icon={UtensilsCrossed}>
            <FAQItem question="What is a meal plan?">
                <p>A meal plan delivers your chosen dishes on the days and at the time you pick, for one week up to two months. You can pause, resume, edit, or stop a plan at any time.</p>
                <p><Link to="/plans" className="dx-btn-ghost w-full sm:w-auto">View my meal plans</Link></p>
            </FAQItem>
        </Section>

        <Section title="Account and settings" icon={SettingsIcon}>
            <FAQItem question="How do I update my name, photo, or password?">
                <p>Open Settings to change your name and photo, top up your wallet, or change your password.</p>
                <p><Link to="/settings" className="dx-btn-primary w-full sm:w-auto">Open settings</Link></p>
            </FAQItem>
            <FAQItem question="How do I delete my account?">
                <p>In Settings, under “Login and security”, choose “Delete account”. You will be asked to type DELETE to confirm. Deleting your account is permanent and cannot be undone.</p>
            </FAQItem>
            <FAQItem question="How do I sign in?">
                <p>Enter your email on the sign-in page and we will email you a one-time code. Enter that code to sign in — you do not need a password.</p>
                <p><Link to="/signin" className="dx-btn-ghost w-full sm:w-auto">Go to sign in</Link></p>
            </FAQItem>
        </Section>
    </div>
);

export default Help;
