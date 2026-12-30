import { useState, useEffect, useCallback } from 'react';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { CreditCard, Save, RefreshCw, Landmark, Wallet } from 'lucide-react';

const EMPTY_CONFIG = {
  easypaisaNumber: '',
  jazzcashNumber: '',
  bankAccount: '',
  accountTitle: '',
  bankName: ''
};

const FIELDS = [
  { key: 'easypaisaNumber', label: 'EasyPaisa number', icon: Wallet, placeholder: '03xx xxxxxxx', type: 'tel', autoComplete: 'tel', hint: 'Customers see this number when paying by EasyPaisa.' },
  { key: 'jazzcashNumber', label: 'JazzCash number', icon: Wallet, placeholder: '03xx xxxxxxx', type: 'tel', autoComplete: 'tel', hint: 'Customers see this number when paying by JazzCash.' },
  { key: 'bankName', label: 'Bank name', icon: Landmark, placeholder: 'e.g. Meezan Bank', wide: true },
  { key: 'bankAccount', label: 'Account number / IBAN', icon: CreditCard, placeholder: 'IBAN or account number' },
  { key: 'accountTitle', label: 'Account title', placeholder: 'Full registered name on the account' }
];

const PaymentAccounts = () => {
  const [config, setConfig] = useState(EMPTY_CONFIG);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saved, setSaved] = useState(false);

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await api.get('/payments/config');
      // Merge over defaults so controlled inputs never receive undefined.
      setConfig({ ...EMPTY_CONFIG, ...(data || {}) });
    } catch (error) {
      console.error('Failed to fetch payment config', error);
      setLoadError('Payment details could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const validate = () => {
    const errors = {};
    const digits = (v) => String(v || '').replace(/[\s-]/g, '');
    for (const key of ['easypaisaNumber', 'jazzcashNumber']) {
      const value = digits(config[key]);
      if (value && !/^03\d{9}$/.test(value)) {
        errors[key] = 'Enter an 11-digit mobile number starting with 03, or leave this blank.';
      }
    }
    // Bank details are shown to customers as a set; a partial set misleads them.
    const bankValues = ['bankName', 'bankAccount', 'accountTitle'].map((k) => String(config[k] || '').trim());
    if (bankValues.some(Boolean) && !bankValues.every(Boolean)) {
      for (const key of ['bankName', 'bankAccount', 'accountTitle']) {
        if (!String(config[key] || '').trim()) errors[key] = 'Fill in all bank details, or clear them all.';
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return; // prevent duplicate submits
    setSaved(false);
    if (!validate()) {
      toast.error('Please fix the highlighted payment details.');
      return;
    }
    setSaving(true);
    const loadingToast = toast.loading('Saving payment details...');
    try {
      const { data } = await api.put('/payments/config', config);
      if (data) setConfig({ ...EMPTY_CONFIG, ...data });
      socket.emit('adminAction', { type: 'paymentUpdate' });
      toast.dismiss(loadingToast);
      toast.success('Payment details saved. Customers will see the updated details.');
      setSaved(true);
    } catch (error) {
      toast.dismiss(loadingToast);
      // Input is preserved so the admin can correct and retry.
      toast.error(error.response?.data?.message || 'Payment details could not be saved. Your entries are kept — try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return (
    <div role="status" aria-label="Loading payment details" className="max-w-4xl mx-auto space-y-6">
      <div className="dx-skeleton h-16 w-72 max-w-full" />
      <div className="dx-skeleton h-96" />
      <span className="sr-only">Loading payment details…</span>
    </div>
  );

  return (
    <div className="max-w-3xl space-y-5">
      <p className="text-soft">The account details customers see when they pay by EasyPaisa, JazzCash or bank transfer.</p>

      {loadError && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1 text-sm">{loadError}</p>
          <button type="button" onClick={fetchConfig} className="dx-btn-ghost shrink-0">
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      <form onSubmit={handleSave} noValidate className="dx-card p-5 md:p-7 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-8">
          {FIELDS.map((field) => {
            const Icon = field.icon;
            const error = fieldErrors[field.key];
            const describedBy = error ? `payment-${field.key}-error` : field.hint ? `payment-${field.key}-hint` : undefined;
            return (
              <div key={field.key} className={`${field.wide ? 'md:col-span-2 pt-4 border-t border-line' : ''}`}>
                <label htmlFor={`payment-${field.key}`} className="dx-label">{field.label}</label>
                <div className="relative group">
                  {Icon && <Icon aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-soft group-focus-within:text-rust transition-colors" />}
                  <input
                    id={`payment-${field.key}`}
                    name={field.key}
                    type={field.type || 'text'}
                    autoComplete={field.autoComplete}
                    inputMode={field.type === 'tel' ? 'tel' : undefined}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy}
                    className={`dx-input ${Icon ? '!pl-12' : ''} ${error ? '!border-danger' : ''}`}
                    placeholder={field.placeholder}
                    value={config[field.key] ?? ''}
                    onChange={(e) => {
                      setConfig({ ...config, [field.key]: e.target.value });
                      setSaved(false);
                      if (fieldErrors[field.key]) setFieldErrors({ ...fieldErrors, [field.key]: undefined });
                    }}
                  />
                </div>
                {error ? (
                  <p id={`payment-${field.key}-error`} role="alert" className="text-sm text-danger mt-2">{error}</p>
                ) : field.hint ? (
                  <p id={`payment-${field.key}-hint`} className="dx-hint">{field.hint}</p>
                ) : null}
              </div>
            );
          })}
        </div>

        <p className="text-sm text-soft">
          Leave a method blank if you do not accept it. Customers are then not offered it.
        </p>

        {saved && (
          <p role="status" className="px-4 py-3.5 rounded-2xl bg-ok-bg text-[15px] font-semibold">
            Payment details saved successfully.
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-line">
          <button
            type="button"
            onClick={fetchConfig}
            disabled={saving}
            className="dx-btn-ghost"
          >
            Discard changes
          </button>
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving || undefined}
            className="dx-btn-primary !px-6 sm:!px-10"
          >
            {saving ? <RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Save className="w-5 h-5" aria-hidden="true" />}
            <span>{saving ? 'Saving…' : 'Save payment details'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default PaymentAccounts;
