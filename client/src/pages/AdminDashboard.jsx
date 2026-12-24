import { useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../services/apiClient';
import {
    LayoutDashboard, ShoppingBag, UtensilsCrossed, Plus, Edit, Trash2, X,
    PlusCircle, MinusCircle, Save, Loader2, ClipboardList,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { statusLabel } from '../utils/statusLabel';

/**
 * Legacy in-client admin page (/admin). The full admin tools live in the
 * admin panel; this page keeps its existing order list + menu editing,
 * which call the same admin-protected API routes.
 */
const AdminDashboard = () => {
    const [orders, setOrders] = useState([]);
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [formError, setFormError] = useState('');

    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const closeRef = useRef(null);

    const [name, setName] = useState('');
    const [category, setCategory] = useState('');
    const [price, setPrice] = useState('');
    const [description, setDescription] = useState('');
    const [image, setImage] = useState('');
    const [hasVariants, setHasVariants] = useState(false);
    const [variationGroups, setVariationGroups] = useState([]);

    const fetchData = useCallback(async () => {
        try {
            setLoading(true);
            setLoadError('');
            const [ordersRes, productsRes] = await Promise.all([
                apiClient.get('/orders'),
                apiClient.get('/products'),
            ]);
            setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
            setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
        } catch (err) {
            setLoadError(
                err.response?.status === 401 || err.response?.status === 403
                    ? 'You need an admin account to see this page. Sign in with an admin account and try again.'
                    : 'We could not load orders and menu items. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    useEffect(() => {
        if (!isProductModalOpen) return undefined;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape' && !saving) setIsProductModalOpen(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isProductModalOpen, saving]);

    const openModal = (product = null) => {
        setFormError('');
        if (product) {
            setEditingProduct(product);
            setName(product.name || '');
            setCategory(product.category || '');
            setPrice(product.price ?? '');
            setDescription(product.description || '');
            setImage(product.image || '');
            setHasVariants(product.hasVariants || false);
            setVariationGroups(structuredClone(product.variationGroups || []));
        } else {
            setEditingProduct(null);
            setName('');
            setCategory('');
            setPrice('');
            setDescription('');
            setImage('');
            setHasVariants(false);
            setVariationGroups([]);
        }
        setIsProductModalOpen(true);
    };

    const closeModal = () => {
        if (saving) return;
        setIsProductModalOpen(false);
        setEditingProduct(null);
    };

    const updateGroup = (gIndex, updater) =>
        setVariationGroups((prev) => prev.map((g, i) => (i === gIndex ? updater(structuredClone(g)) : g)));

    const handleAddGroup = () =>
        setVariationGroups((prev) => [...prev, { name: '', type: 'single', required: false, options: [{ name: '', price: 0, prepTime: 0 }] }]);

    const handleRemoveGroup = (gIndex) =>
        setVariationGroups((prev) => prev.filter((_, i) => i !== gIndex));

    const handleSaveProduct = async (e) => {
        e.preventDefault();
        if (saving) return;
        const numericPrice = Number(price);
        if (!name.trim() || !category.trim() || !description.trim() || !image.trim()) {
            setFormError('Please fill in the name, category, description, and image link.');
            return;
        }
        if (!hasVariants && (!Number.isFinite(numericPrice) || numericPrice < 0)) {
            setFormError('Enter a valid price (0 or more).');
            return;
        }
        if (hasVariants && variationGroups.some((g) => !g.name.trim() || g.options.some((o) => !o.name.trim()))) {
            setFormError('Every variation group and option needs a name.');
            return;
        }
        setFormError('');
        setSaving(true);
        const payload = {
            name: name.trim(),
            category: category.trim(),
            price: Number.isFinite(numericPrice) ? numericPrice : 0,
            description: description.trim(),
            image: image.trim(),
            hasVariants,
            variationGroups,
        };
        try {
            if (editingProduct) {
                await apiClient.put(`/products/${editingProduct._id}`, payload);
                toast.success('Menu item updated');
            } else {
                await apiClient.post('/products', payload);
                toast.success('Menu item added');
            }
            setIsProductModalOpen(false);
            setEditingProduct(null);
            fetchData();
        } catch (err) {
            // Keep the form open with the typed values so nothing is lost.
            setFormError(err.response?.data?.message || 'Could not save this menu item. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteProduct = async (product) => {
        if (deletingId) return;
        if (!window.confirm(`Delete “${product.name}” from the menu? Customers will no longer see it. This cannot be undone.`)) return;
        setDeletingId(product._id);
        try {
            await apiClient.delete(`/products/${product._id}`);
            toast.success('Menu item deleted');
            fetchData();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not delete this menu item.');
        } finally {
            setDeletingId(null);
        }
    };

    const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
    const stats = [
        { icon: ShoppingBag, label: 'Total orders', value: orders.length },
        { icon: ClipboardList, label: 'Orders in progress', value: activeOrders },
        { icon: UtensilsCrossed, label: 'Menu items', value: products.length },
    ];

    return (
        <div className="container mx-auto px-4 sm:px-6 py-10 sm:py-12 max-w-7xl">
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-white mb-2 flex items-center gap-3">
                <LayoutDashboard className="w-9 h-9 text-gold shrink-0" aria-hidden="true" /> Admin dashboard
            </h1>
            <p className="dx-help mb-10">Recent orders and menu items. For full management, use the admin panel.</p>

            {loading ? (
                <div role="status" aria-label="Loading admin dashboard" className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-36" />)}
                    </div>
                    <div className="dx-skeleton h-64" />
                    <p className="dx-help">Loading orders and menu items…</p>
                </div>
            ) : loadError ? (
                <div role="alert" className="dx-alert-error">
                    <p className="flex-1">{loadError}</p>
                    <button type="button" onClick={fetchData} className="dx-btn-ghost shrink-0">Retry</button>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-3 gap-2 sm:gap-6 mb-8 sm:mb-10">
                        {stats.map((stat) => {
                            const Icon = stat.icon;
                            return (
                            <div key={stat.label} className="dx-card p-4 sm:p-8 text-center min-w-0">
                                <Icon className="w-7 h-7 sm:w-10 sm:h-10 text-gold mx-auto mb-2 sm:mb-3" aria-hidden="true" />
                                <p className="text-xl sm:text-3xl font-bold text-white dx-break">{stat.value}</p>
                                <p className="text-muted text-xs sm:text-base leading-snug">{stat.label}</p>
                            </div>
                            );
                        })}
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 sm:gap-8">
                        <section aria-labelledby="admin-orders-heading" className="dx-card p-4 sm:p-8 min-w-0">
                            <h2 id="admin-orders-heading" className="text-2xl font-serif font-bold text-white mb-5">Incoming orders</h2>
                            {orders.length === 0 ? (
                                <div className="dx-empty">
                                    <p className="text-white font-bold mb-2">No orders yet</p>
                                    <p>New customer orders will appear here.</p>
                                </div>
                            ) : (
                                <div className="dx-table-wrap" tabIndex={0} role="region" aria-label="Orders table, scroll sideways for more columns">
                                    <table className="w-full text-left min-w-[520px]">
                                        <caption className="sr-only">All customer orders with date, total, and status</caption>
                                        <thead>
                                            <tr className="border-b border-white/10 text-muted">
                                                <th scope="col" className="py-3 pr-4">Order</th>
                                                <th scope="col" className="py-3 pr-4">Date</th>
                                                <th scope="col" className="py-3 pr-4">Total</th>
                                                <th scope="col" className="py-3">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {orders.map((order) => (
                                                <tr key={order._id} className="border-b border-white/5">
                                                    <td className="py-3 pr-4 font-mono text-sm text-white dx-break">
                                                        #{order.orderNumber || order._id?.slice(-8).toUpperCase()}
                                                    </td>
                                                    <td className="py-3 pr-4 text-muted">
                                                        {new Date(order.createdAt).toLocaleDateString()}
                                                    </td>
                                                    <td className="py-3 pr-4 text-gold font-bold">
                                                        Rs. {order.totalPrice?.toFixed(0) ?? '—'}
                                                    </td>
                                                    <td className="py-3">
                                                        <span className="dx-badge dx-badge-warning">{statusLabel(order.status)}</span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>

                        <section aria-labelledby="admin-menu-heading" className="dx-card p-4 sm:p-8 min-w-0">
                            <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                                <h2 id="admin-menu-heading" className="text-2xl font-serif font-bold text-white">Menu items</h2>
                                <button type="button" onClick={() => openModal()} className="dx-btn-primary">
                                    <Plus className="w-4 h-4" aria-hidden="true" /> Add item
                                </button>
                            </div>
                            {products.length === 0 ? (
                                <div className="dx-empty">
                                    <p className="text-white font-bold mb-2">No menu items yet</p>
                                    <p className="mb-5">Add your first dish so customers can order it.</p>
                                    <button type="button" onClick={() => openModal()} className="dx-btn-primary">Add item</button>
                                </div>
                            ) : (
                                <div className="dx-table-wrap max-h-[70dvh] sm:max-h-[600px] overflow-y-auto" tabIndex={0} role="region" aria-label="Menu items table, scroll sideways for more columns">
                                    <table className="w-full text-left min-w-[520px]">
                                        <caption className="sr-only">Menu items with category, price, and edit or delete actions</caption>
                                        <thead className="sticky top-0 bg-surface">
                                            <tr className="border-b border-white/10 text-muted">
                                                <th scope="col" className="py-3 pr-4">Dish</th>
                                                <th scope="col" className="py-3 pr-4">Category</th>
                                                <th scope="col" className="py-3 pr-4">Price</th>
                                                <th scope="col" className="py-3">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {products.map((product) => (
                                                <tr key={product._id} className="border-b border-white/5">
                                                    <td className="py-3 pr-4 text-white font-medium dx-break">{product.name}</td>
                                                    <td className="py-3 pr-4 text-muted dx-break">{product.category}</td>
                                                    <td className="py-3 pr-4 text-gold font-bold">Rs. {product.price?.toFixed(0) ?? '—'}</td>
                                                    <td className="py-3">
                                                        <div className="flex gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => openModal(product)}
                                                                aria-label={`Edit ${product.name}`}
                                                                className="dx-touch flex items-center justify-center rounded-xl border border-white/10 text-muted hover:text-gold hover:border-gold/40"
                                                            >
                                                                <Edit className="w-5 h-5" aria-hidden="true" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteProduct(product)}
                                                                disabled={deletingId === product._id}
                                                                aria-label={`Delete ${product.name}`}
                                                                className="dx-touch flex items-center justify-center rounded-xl border border-error/30 text-error hover:bg-error/10 disabled:opacity-50"
                                                            >
                                                                {deletingId === product._id
                                                                    ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                                                                    : <Trash2 className="w-5 h-5" aria-hidden="true" />}
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </div>
                </>
            )}

            {isProductModalOpen && (
                <div className="dx-modal-backdrop z-50 items-start sm:items-center bg-black/80 overflow-y-auto" onClick={closeModal}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-product-title"
                        className="dx-card dx-modal-panel w-full max-w-4xl my-2 sm:my-4 flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-5 sm:p-6 border-b border-white/10 flex justify-between items-center gap-4">
                            <h2 id="admin-product-title" className="text-2xl font-serif font-bold text-white">
                                {editingProduct ? 'Edit menu item' : 'Add menu item'}
                            </h2>
                            <button
                                ref={closeRef}
                                type="button"
                                onClick={closeModal}
                                disabled={saving}
                                aria-label="Close menu item form"
                                className="dx-touch shrink-0 flex items-center justify-center rounded-xl border border-white/10 text-muted hover:text-white disabled:opacity-50"
                            >
                                <X className="w-5 h-5" aria-hidden="true" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveProduct} noValidate className="p-4 sm:p-6 space-y-6 overflow-y-auto overscroll-contain min-w-0">
                            {formError && <div role="alert" className="dx-alert-error"><p>{formError}</p></div>}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div>
                                    <label htmlFor="admin-product-name" className="dx-label">Dish name *</label>
                                    <input id="admin-product-name" required value={name} onChange={(e) => setName(e.target.value)} className="dx-input" autoComplete="off" />
                                </div>
                                <div>
                                    <label htmlFor="admin-product-category" className="dx-label">Category *</label>
                                    <input id="admin-product-category" required value={category} onChange={(e) => setCategory(e.target.value)} className="dx-input" placeholder="e.g. Burgers" />
                                </div>
                                <div>
                                    <label htmlFor="admin-product-price" className="dx-label">
                                        Price in rupees{hasVariants ? ' (optional with variations)' : ' *'}
                                    </label>
                                    <input
                                        id="admin-product-price"
                                        type="number"
                                        min="0"
                                        step="1"
                                        inputMode="numeric"
                                        required={!hasVariants}
                                        value={price}
                                        onChange={(e) => setPrice(e.target.value)}
                                        className="dx-input"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="admin-product-image" className="dx-label">Image link *</label>
                                    <input id="admin-product-image" type="url" required value={image} onChange={(e) => setImage(e.target.value)} className="dx-input" placeholder="https://…" />
                                </div>
                                <div className="md:col-span-2">
                                    <label htmlFor="admin-product-description" className="dx-label">Description *</label>
                                    <textarea id="admin-product-description" required value={description} onChange={(e) => setDescription(e.target.value)} className="dx-input min-h-[88px]" />
                                </div>
                            </div>

                            <div className="border-t border-white/10 pt-5 space-y-4">
                                <label htmlFor="admin-product-variants" className="flex items-center gap-3 min-h-[44px] cursor-pointer">
                                    <input
                                        id="admin-product-variants"
                                        type="checkbox"
                                        checked={hasVariants}
                                        onChange={(e) => setHasVariants(e.target.checked)}
                                        className="w-5 h-5 accent-[#D4AF37]"
                                    />
                                    <span className="font-bold text-white">This dish has choices (for example size or extras)</span>
                                </label>

                                {hasVariants && (
                                    <div className="space-y-5 p-3 sm:p-5 border border-white/10 rounded-2xl bg-white/[0.02]">
                                        <div className="flex flex-wrap justify-between items-center gap-3">
                                            <h3 className="text-lg font-serif font-bold text-white">Choice groups</h3>
                                            <button type="button" onClick={handleAddGroup} className="dx-btn-ghost w-full sm:w-auto">
                                                <PlusCircle className="w-4 h-4" aria-hidden="true" /> Add group
                                            </button>
                                        </div>

                                        {variationGroups.length === 0 && (
                                            <p className="dx-help">No choice groups yet. Add a group such as “Size”, then add its options.</p>
                                        )}

                                        {variationGroups.map((group, gIndex) => (
                                            <fieldset key={gIndex} className="p-3 sm:p-4 border min-w-0 border-white/10 rounded-2xl bg-charcoal space-y-4">
                                                <legend className="px-2 text-sm font-bold text-gold">Group {gIndex + 1}</legend>
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                    <div>
                                                        <label htmlFor={`group-${gIndex}-name`} className="dx-label">Group name *</label>
                                                        <input
                                                            id={`group-${gIndex}-name`}
                                                            required
                                                            value={group.name}
                                                            onChange={(e) => updateGroup(gIndex, (g) => { g.name = e.target.value; return g; })}
                                                            placeholder="e.g. Size"
                                                            className="dx-input"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label htmlFor={`group-${gIndex}-type`} className="dx-label">Customers can choose</label>
                                                        <select
                                                            id={`group-${gIndex}-type`}
                                                            value={group.type}
                                                            onChange={(e) => updateGroup(gIndex, (g) => { g.type = e.target.value; return g; })}
                                                            className="dx-input"
                                                        >
                                                            <option value="single">One option</option>
                                                            <option value="multi">Several options</option>
                                                        </select>
                                                    </div>
                                                    <label htmlFor={`group-${gIndex}-required`} className="flex items-center gap-2 min-h-[44px] text-white cursor-pointer md:mt-6">
                                                        <input
                                                            id={`group-${gIndex}-required`}
                                                            type="checkbox"
                                                            checked={group.required}
                                                            onChange={(e) => updateGroup(gIndex, (g) => { g.required = e.target.checked; return g; })}
                                                            className="w-5 h-5 accent-[#D4AF37]"
                                                        />
                                                        Required choice
                                                    </label>
                                                </div>

                                                <div className="space-y-3">
                                                    <h4 className="text-sm font-bold text-white">Options</h4>
                                                    {group.options.map((option, oIndex) => (
                                                        <div key={oIndex} className="flex flex-col sm:flex-row gap-3">
                                                            <div className="flex-1 min-w-0">
                                                                <label htmlFor={`group-${gIndex}-option-${oIndex}-name`} className="sr-only">
                                                                    Option {oIndex + 1} name in group {gIndex + 1}
                                                                </label>
                                                                <input
                                                                    id={`group-${gIndex}-option-${oIndex}-name`}
                                                                    required
                                                                    value={option.name}
                                                                    onChange={(e) => updateGroup(gIndex, (g) => { g.options[oIndex].name = e.target.value; return g; })}
                                                                    placeholder="Option name"
                                                                    className="dx-input"
                                                                />
                                                            </div>
                                                            <div className="sm:w-36">
                                                                <label htmlFor={`group-${gIndex}-option-${oIndex}-price`} className="sr-only">
                                                                    Option {oIndex + 1} price in rupees
                                                                </label>
                                                                <input
                                                                    id={`group-${gIndex}-option-${oIndex}-price`}
                                                                    type="number"
                                                                    min="0"
                                                                    required
                                                                    value={option.price}
                                                                    onChange={(e) => updateGroup(gIndex, (g) => { g.options[oIndex].price = Number(e.target.value); return g; })}
                                                                    placeholder="Price (Rs.)"
                                                                    className="dx-input"
                                                                />
                                                            </div>
                                                            <div className="sm:w-36">
                                                                <label htmlFor={`group-${gIndex}-option-${oIndex}-prep`} className="sr-only">
                                                                    Option {oIndex + 1} extra preparation minutes
                                                                </label>
                                                                <input
                                                                    id={`group-${gIndex}-option-${oIndex}-prep`}
                                                                    type="number"
                                                                    min="0"
                                                                    value={option.prepTime}
                                                                    onChange={(e) => updateGroup(gIndex, (g) => { g.options[oIndex].prepTime = Number(e.target.value); return g; })}
                                                                    placeholder="Extra minutes"
                                                                    className="dx-input"
                                                                />
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateGroup(gIndex, (g) => { g.options.splice(oIndex, 1); return g; })}
                                                                aria-label={`Remove option ${oIndex + 1} from group ${gIndex + 1}`}
                                                                className="dx-touch shrink-0 w-full sm:w-11 flex items-center justify-center rounded-xl border border-error/30 text-error hover:bg-error/10"
                                                            >
                                                                <MinusCircle className="w-5 h-5" aria-hidden="true" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={() => updateGroup(gIndex, (g) => { g.options.push({ name: '', price: 0, prepTime: 0 }); return g; })}
                                                        className="dx-btn-ghost w-full sm:w-auto"
                                                    >
                                                        <Plus className="w-4 h-4" aria-hidden="true" /> Add option
                                                    </button>
                                                </div>

                                                <button type="button" onClick={() => handleRemoveGroup(gIndex)} className="dx-btn-danger w-full sm:w-auto">
                                                    <Trash2 className="w-4 h-4" aria-hidden="true" /> Remove this group
                                                </button>
                                            </fieldset>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-white/10 sticky bottom-0 bg-surface dx-safe-bottom">
                                <button type="button" onClick={closeModal} disabled={saving} className="dx-btn-ghost w-full sm:w-auto min-h-[48px]">
                                    Cancel
                                </button>
                                <button type="submit" disabled={saving} className="dx-btn-primary w-full sm:w-auto min-h-[48px]">
                                    {saving
                                        ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                        : <Save className="w-4 h-4" aria-hidden="true" />}
                                    {saving ? 'Saving…' : editingProduct ? 'Save changes' : 'Add menu item'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminDashboard;
