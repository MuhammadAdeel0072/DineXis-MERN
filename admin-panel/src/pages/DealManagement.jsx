import { useState, useEffect, useCallback, useRef } from 'react';
import api, { socket } from '../services/api';
import { Plus, Edit, Trash2, Search, X, Tag, Save, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';

const STATES = {
  live: ['Running', 'dx-badge dx-badge-success'],
  scheduled: ['Not started', 'dx-badge dx-badge-info'],
  ended: ['Ended', 'dx-badge dx-badge-error'],
  off: ['Switched off', 'dx-badge'],
};
const dealDates = (deal) => {
  const day = (value) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  if (!deal.startDate && !deal.endDate) return 'No dates';
  return `${deal.startDate ? day(deal.startDate) : 'Always'} to ${deal.endDate ? day(deal.endDate) : 'no end date'}`;
};

const emptyForm = () => ({
  title: '',
  description: '',
  discountPercentage: 0,
  discountAmount: 0,
  productId: '',
  category: '',
  isActive: true,
  startDate: new Date().toISOString().split('T')[0],
  endDate: '',
  image: ''
});

const DealManagement = () => {
  const [deals, setDeals] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const firstFieldRef = useRef(null);

  const fetchDeals = useCallback(async () => {
    try {
      const { data } = await api.get('/deals');
      setDeals(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (error) {
      console.error('Failed to fetch deals', error);
      setLoadError('Deals could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const { data } = await api.get('/products');
      setProducts(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch products', error);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const { data } = await api.get('/categories');
      if (Array.isArray(data)) {
        setCategories(data.map((cat) => (typeof cat === 'string' ? cat : cat.name)).filter(Boolean));
      }
    } catch (error) {
      console.error('Failed to fetch categories', error);
    }
  }, []);

  useEffect(() => {
    fetchDeals();
    fetchProducts();
    fetchCategories();
    socket.on('dealCreated', fetchDeals);
    socket.on('dealUpdated', fetchDeals);
    socket.on('dealDeleted', fetchDeals);
    return () => {
      socket.off('dealCreated', fetchDeals);
      socket.off('dealUpdated', fetchDeals);
      socket.off('dealDeleted', fetchDeals);
    };
  }, [fetchDeals, fetchProducts, fetchCategories]);

  // Focus the first field when the dialog opens; Esc closes it.
  useEffect(() => {
    if (!isModalOpen) return undefined;
    firstFieldRef.current?.focus();
    const onKeyDown = (e) => { if (e.key === 'Escape' && !saving) handleCloseModal(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, saving]);

  const handleOpenModal = (deal = null) => {
    setFieldErrors({});
    if (deal) {
      setEditingDeal(deal);
      setFormData({
        title: deal.title || '',
        description: deal.description || '',
        discountPercentage: deal.discountPercentage || 0,
        discountAmount: deal.discountAmount || 0,
        productId: deal.productId?._id || deal.productId || '',
        category: deal.category || '',
        isActive: deal.isActive !== false,
        startDate: deal.startDate ? deal.startDate.split('T')[0] : new Date().toISOString().split('T')[0],
        endDate: deal.endDate ? deal.endDate.split('T')[0] : '',
        image: deal.image || ''
      });
    } else {
      setEditingDeal(null);
      setFormData(emptyForm());
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingDeal(null);
    setFieldErrors({});
  };

  const setField = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const validate = () => {
    const errors = {};
    const pct = Number(formData.discountPercentage) || 0;
    const amount = Number(formData.discountAmount) || 0;
    if (!formData.title.trim()) errors.title = 'Give the deal a title customers will recognise.';
    if (pct < 0 || pct > 100) errors.discountPercentage = 'Percentage discount must be between 0 and 100.';
    if (amount < 0) errors.discountAmount = 'Fixed discount cannot be negative.';
    if (pct === 0 && amount === 0) {
      errors.discountPercentage = 'Set a percentage or a fixed amount discount.';
    }
    if (formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      errors.endDate = 'End date must be on or after the start date.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!validate()) {
      toast.error('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    const loadingToast = toast.loading(editingDeal ? 'Updating deal...' : 'Creating deal...');
    try {
      const payload = {
        ...formData,
        title: formData.title.trim(),
        discountPercentage: parseFloat(formData.discountPercentage) || 0,
        discountAmount: parseFloat(formData.discountAmount) || 0,
        productId: formData.productId || null,
        category: formData.category || null
      };
      if (editingDeal) {
        await api.put(`/deals/${editingDeal._id}`, payload);
      } else {
        await api.post('/deals', payload);
      }
      toast.dismiss(loadingToast);
      toast.success(editingDeal ? 'Deal updated.' : 'Deal created. Customers can now see it if it is active.');
      socket.emit('adminAction', { type: 'dealUpdate' });
      fetchDeals();
      handleCloseModal();
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'The deal could not be saved. Your entries are kept — try again.');
      console.error('Failed to save deal', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (deal) => {
    if (deletingId) return;
    if (!window.confirm(`Delete the deal “${deal.title}”? Customers will no longer see this offer. This cannot be undone.`)) return;
    setDeletingId(deal._id);
    const loadingToast = toast.loading('Deleting deal...');
    try {
      await api.delete(`/deals/${deal._id}`);
      toast.dismiss(loadingToast);
      toast.success(`Deal “${deal.title}” deleted.`);
      socket.emit('adminAction', { type: 'dealUpdate' });
      fetchDeals();
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'The deal could not be deleted. Try again.');
      console.error('Failed to delete deal', error);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredDeals = deals.filter((deal) =>
    (deal.title || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (deal.productId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (deal.category || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getProductName = (productId) => {
    if (!productId) return 'Category deal';
    if (typeof productId === 'object' && productId.name) return productId.name;
    const product = products.find((p) => p._id === productId._id || p._id === productId);
    return product?.name || 'Menu item';
  };

  const labelledField = ({ id, label, required, error, hint, children, wide }) => (
    <div className={`space-y-2 ${wide ? 'md:col-span-2' : ''}`}>
      <label htmlFor={id} className="dx-label !mb-0">
        {label}
        {required && <span className="text-error normal-case tracking-normal"> *<span className="sr-only"> (required)</span></span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-error">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );

  const inputProps = (id, error, hint) => ({
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
    className: `dx-input !rounded-2xl !py-4 ${error ? '!border-error/60' : ''}`
  });

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Deal <span className="text-gold">Management</span></h1>
          <p className="text-muted mt-2 text-sm">Create promotions and special offers for customers.</p>
        </div>
        <button type="button" onClick={() => handleOpenModal()} className="dx-btn-primary w-full sm:w-auto shrink-0">
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span>Create deal</span>
        </button>
      </header>

      {loadError && (
        <div className="dx-alert-error" role="alert">
          <p className="flex-1 text-sm">{loadError}</p>
          <button type="button" onClick={() => { setLoading(true); fetchDeals(); }} className="dx-btn-ghost shrink-0">
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      <div className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-white/5 bg-white/5">
          <div className="relative w-full max-w-md">
            <label htmlFor="deal-search" className="sr-only">Search deals by title, item or category</label>
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gold w-5 h-5" aria-hidden="true" />
            <input
              id="deal-search"
              type="search"
              placeholder="Search deals…"
              className="dx-input !pl-12 !rounded-2xl"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Deals and promotions</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                {['Deal title', 'Applies to', 'Discount', 'Status', 'Actions'].map((h, i) => (
                  <th key={h} scope="col" className={`py-5 px-4 sm:px-6 text-xs font-black uppercase tracking-[0.15em] text-gold ${i === 2 || i === 3 ? 'text-center' : i === 4 ? 'text-right' : 'text-left'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan="5" className="px-8 py-10">
                    <div role="status" aria-label="Loading deals" className="space-y-3">
                      <div className="dx-skeleton h-14" />
                      <div className="dx-skeleton h-14" />
                      <span className="sr-only">Loading deals…</span>
                    </div>
                  </td>
                </tr>
              ) : filteredDeals.length === 0 ? (
                <tr>
                  <td colSpan="5" className="dx-empty">
                    {loadError ? (
                      'Deals could not be loaded.'
                    ) : searchTerm ? (
                      <>
                        <p className="font-bold text-soft-white">No deals match “{searchTerm}”</p>
                        <p className="text-sm mt-2">Try a different search, or clear it to see all deals.</p>
                        <button type="button" onClick={() => setSearchTerm('')} className="dx-btn-ghost mt-5">Clear search</button>
                      </>
                    ) : (
                      <>
                        <p className="font-bold text-soft-white">No deals yet</p>
                        <p className="text-sm mt-2">Create your first deal to offer customers a discount on an item or category.</p>
                        <button type="button" onClick={() => handleOpenModal()} className="dx-btn-primary mt-5">
                          <Plus className="w-4 h-4" aria-hidden="true" /> Create deal
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                filteredDeals.map((deal) => (
                  <tr key={deal._id} className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-4 sm:px-6 py-4 sm:py-6">
                      <div className="flex items-start space-x-3">
                        <Tag className="w-5 h-5 text-gold shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="font-bold text-soft-white group-hover:text-gold transition-colors text-base break-words">{deal.title}</p>
                          {deal.description && <p className="text-muted text-sm mt-1 break-words">{deal.description}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 sm:px-6 py-4 sm:py-6 text-sm text-muted font-medium break-words">
                      {deal.productId ? getProductName(deal.productId) : (deal.category || 'All products')}
                    </td>
                    <td className="px-4 sm:px-6 py-4 sm:py-6 font-bold text-gold text-center text-base whitespace-nowrap">
                      {deal.discountPercentage > 0 ? `${deal.discountPercentage}% off` : `Rs. ${deal.discountAmount} off`}
                    </td>
                    <td className="px-4 sm:px-6 py-4 sm:py-6 text-center">
                      <span className={(STATES[deal.state] || STATES.off)[1]}>{(STATES[deal.state] || STATES.off)[0]}</span>
                      <p className="text-xs text-muted mt-2">{dealDates(deal)}</p>
                    </td>
                    <td className="px-4 sm:px-6 py-4 sm:py-6 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenModal(deal)}
                          aria-label={`Edit deal ${deal.title}`}
                          className="dx-touch inline-flex items-center justify-center rounded-xl text-muted hover:text-gold hover:bg-gold/10 transition-all"
                        >
                          <Edit className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(deal)}
                          disabled={deletingId === deal._id}
                          aria-busy={deletingId === deal._id || undefined}
                          aria-label={`Delete deal ${deal.title}`}
                          className="dx-touch inline-flex items-center justify-center rounded-xl text-muted hover:text-crimson hover:bg-crimson/10 transition-all disabled:opacity-50"
                        >
                          <Trash2 className="w-5 h-5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 lg:p-10">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !saving && handleCloseModal()}
              className="absolute inset-0 bg-charcoal/80 backdrop-blur-md"
              aria-hidden="true"
            ></motion.div>

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="deal-dialog-title"
              initial={{ scale: 0.9, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 50 }}
              className="glass rounded-[32px] w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain relative z-10 shadow-[0_32px_128px_rgba(0,0,0,0.5)] border border-white/10"
            >
              <div className="sticky top-0 bg-charcoal p-5 md:p-8 border-b border-white/5 flex items-center justify-between gap-3 z-20">
                <h2 id="deal-dialog-title" className="text-xl md:text-3xl font-serif font-bold text-gold tracking-tighter min-w-0 break-words">
                  {editingDeal ? 'Edit deal' : 'Create new deal'}
                </h2>
                <button type="button" onClick={handleCloseModal} disabled={saving} aria-label="Close deal form" className="btn-close-gold shrink-0">
                  <X className="w-5 h-5 md:w-6 md:h-6" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-8 lg:p-12 space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                  {labelledField({
                    id: 'deal-title', label: 'Deal title', required: true, error: fieldErrors.title, wide: true,
                    children: (
                      <input
                        {...inputProps('deal-title', fieldErrors.title)}
                        ref={firstFieldRef}
                        required
                        placeholder="e.g. Summer Feast Sale"
                        value={formData.title}
                        onChange={(e) => setField('title', e.target.value)}
                      />
                    )
                  })}

                  {labelledField({
                    id: 'deal-description', label: 'Description', wide: true,
                    children: (
                      <textarea
                        {...inputProps('deal-description')}
                        placeholder="Describe this deal for customers…"
                        rows="3"
                        className={`${inputProps('deal-description').className} resize-none`}
                        value={formData.description}
                        onChange={(e) => setField('description', e.target.value)}
                      />
                    )
                  })}

                  {labelledField({
                    id: 'deal-product', label: 'Applies to menu item (optional)',
                    hint: 'Choose an item, a category, or leave both blank for all products.',
                    children: (
                      <select
                        {...inputProps('deal-product', null, 'hint')}
                        className={`${inputProps('deal-product').className} [&>option]:bg-black [&>option]:text-white`}
                        value={formData.productId}
                        onChange={(e) => setField('productId', e.target.value)}
                      >
                        <option value="">No specific item</option>
                        {products.map((product) => (
                          <option key={product._id} value={product._id}>{product.name}</option>
                        ))}
                      </select>
                    )
                  })}

                  {labelledField({
                    id: 'deal-category', label: 'Or category (optional)',
                    children: (
                      <select
                        {...inputProps('deal-category')}
                        className={`${inputProps('deal-category').className} [&>option]:bg-black [&>option]:text-white`}
                        value={formData.category}
                        onChange={(e) => setField('category', e.target.value)}
                      >
                        <option value="">No specific category</option>
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    )
                  })}

                  {labelledField({
                    id: 'deal-discount-pct', label: 'Discount percentage', error: fieldErrors.discountPercentage,
                    hint: 'Set this or a fixed amount — one discount is required.',
                    children: (
                      <input
                        {...inputProps('deal-discount-pct', fieldErrors.discountPercentage, 'hint')}
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        inputMode="decimal"
                        placeholder="0"
                        value={formData.discountPercentage}
                        onChange={(e) => setField('discountPercentage', e.target.value)}
                      />
                    )
                  })}

                  {labelledField({
                    id: 'deal-discount-amount', label: 'Or fixed amount off (Rs.)', error: fieldErrors.discountAmount,
                    children: (
                      <input
                        {...inputProps('deal-discount-amount', fieldErrors.discountAmount)}
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        placeholder="0"
                        value={formData.discountAmount}
                        onChange={(e) => setField('discountAmount', e.target.value)}
                      />
                    )
                  })}

                  {labelledField({
                    id: 'deal-start', label: 'Start date',
                    children: (
                      <input
                        {...inputProps('deal-start')}
                        type="date"
                        value={formData.startDate}
                        onChange={(e) => setField('startDate', e.target.value)}
                      />
                    )
                  })}

                  {labelledField({
                    id: 'deal-end', label: 'End date', error: fieldErrors.endDate,
                    hint: 'Leave blank if the deal has no end date.',
                    children: (
                      <input
                        {...inputProps('deal-end', fieldErrors.endDate, 'hint')}
                        type="date"
                        min={formData.startDate || undefined}
                        value={formData.endDate}
                        onChange={(e) => setField('endDate', e.target.value)}
                      />
                    )
                  })}

                  <div className="glass p-4 sm:p-6 rounded-2xl border border-white/5 md:col-span-2">
                    <label htmlFor="deal-active" className="flex items-center gap-4 cursor-pointer min-h-[44px]">
                      <input
                        id="deal-active"
                        type="checkbox"
                        className="w-6 h-6 shrink-0 accent-[#D4AF37]"
                        checked={formData.isActive}
                        onChange={(e) => setField('isActive', e.target.checked)}
                      />
                      <span className="text-soft-white">
                        <span className="font-bold block">Deal is active</span>
                        <span className="text-sm text-muted">Customers can use this deal while it is active and in date.</span>
                      </span>
                    </label>
                  </div>
                </div>

                <div className="sticky bottom-0 z-20 flex flex-col-reverse sm:flex-row justify-end gap-3 -mx-5 -mb-5 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:-mb-8 sm:px-8 lg:-mx-12 lg:-mb-12 lg:px-12 bg-charcoal/95 backdrop-blur border-t border-white/5">
                  <button type="button" onClick={handleCloseModal} disabled={saving} className="dx-btn-ghost">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    aria-busy={saving || undefined}
                    className="dx-btn-primary !px-6 sm:!px-10"
                  >
                    {saving ? <RefreshCw className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Save className="w-5 h-5" aria-hidden="true" />}
                    <span>{saving ? 'Saving…' : editingDeal ? 'Save changes' : 'Create deal'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default DealManagement;
