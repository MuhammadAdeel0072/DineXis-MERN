import { useState, useEffect } from 'react';
import api, { socket } from '../services/api';
import { Plus, Edit, Trash2, Search, X, Image as ImageIcon, Save, Check, Layers, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import OptionsEditor from '../components/OptionsEditor';
import MenusDialog from '../components/MenusDialog';

const MenuManagement = () => {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [availabilityBusy, setAvailabilityBusy] = useState(null);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [menusOpen, setMenusOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    code: '',
    pctCode: '',
    variationGroups: [],
    price: '',
    category: 'Food',
    image: '',
    countInStock: 0,
    isSpecial: false,
    isVegetarian: false,
    spicyLevel: 0,
    hasVariants: false,
    variants: [
      { name: 'Small', price: '', prepTime: 10 },
      { name: 'Regular', price: '', prepTime: 15 },
      { name: 'Large', price: '', prepTime: 20 }
    ],
    tags: []
  });

  useEffect(() => {
    fetchItems();
    fetchCategories();

    // Listen for real-time updates from other admin sessions or system
    socket.on('menuUpdated', fetchItems);

    // Listen for admin actions (in case multiple admins are working).
    // Named handler so cleanup does not unregister other listeners.
    const handleAdminAction = (data) => {
      if (data?.type?.includes('category')) {
        fetchCategories();
      }
      if (data?.type === 'menuUpdate') {
        fetchItems();
      }
    };
    socket.on('adminAction', handleAdminAction);

    return () => {
      socket.off('menuUpdated', fetchItems);
      socket.off('adminAction', handleAdminAction);
    };
  }, []);

  const fetchItems = async () => {
    try {
      const { data } = await api.get('/products');
      setItems(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      console.error('Failed to fetch items', err);
      setError(err.response?.data?.message || 'Could not load menu items.');
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const { data } = await api.get('/categories');
      if (Array.isArray(data)) {
        setCategories(data.map(cat => typeof cat === 'string' ? cat : cat.name));
      }
    } catch (error) {
      console.error('Failed to fetch categories', error);
      setCategories([]);
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (categoryBusy) return;
    if (!newCategoryName.trim()) {
      toast.error('Category name cannot be empty');
      return;
    }

    if (categories.includes(newCategoryName)) {
      toast.error('Category already exists');
      return;
    }

    setCategoryBusy(true);
    const loadingToast = toast.loading('Adding category...');
    try {
      // Save category to backend
      await api.post('/categories', { name: newCategoryName });

      // Update local state
      setCategories([...categories, newCategoryName]);
      const categoryName = newCategoryName;
      setNewCategoryName('');

      // Broadcast socket event to all clients
      socket.emit('adminAction', { type: 'categoryAdded', category: categoryName });

      toast.dismiss(loadingToast);
      toast.success(`${categoryName} category added successfully`);
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'Failed to add category');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleEditCategory = (index, categoryName) => {
    setEditingCategoryId(index);
    setEditingCategoryName(categoryName);
  };

  const handleUpdateCategory = async () => {
    if (categoryBusy) return;
    if (!editingCategoryName.trim()) {
      toast.error('Category name cannot be empty');
      return;
    }

    if (categories.includes(editingCategoryName) && editingCategoryName !== categories[editingCategoryId]) {
      toast.error('Category name already exists');
      return;
    }

    setCategoryBusy(true);
    const loadingToast = toast.loading('Updating category...');
    try {
      const oldName = categories[editingCategoryId];
      // The server renames it on the dishes and deals, too.
      await api.put(`/categories/${encodeURIComponent(oldName)}`, { name: editingCategoryName });
      setCategories(categories.map((name) => (name === oldName ? editingCategoryName.trim() : name)));

      // Broadcast socket event
      socket.emit('adminAction', { type: 'categoryUpdated', oldCategory: oldName, newCategory: editingCategoryName });

      toast.dismiss(loadingToast);
      toast.success(`Category updated to "${editingCategoryName}"`);
      setEditingCategoryId(null);
      setEditingCategoryName('');
      fetchItems();
    } catch (error) {
      toast.dismiss(loadingToast);
      toast.error(error.response?.data?.message || 'Failed to update category');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleDeleteCategory = async (index) => {
    const categoryName = categories[index];
    const productsInCategory = items.filter(item => item.category === categoryName);

    if (productsInCategory.length > 0) {
      toast.error(`Cannot delete "${categoryName}" - it has ${productsInCategory.length} product(s)`);
      return;
    }

    if (window.confirm(`Are you sure you want to delete "${categoryName}" category?`)) {
      const loadingToast = toast.loading('Deleting category...');
      try {
        // Delete from backend
        await api.delete(`/categories/${encodeURIComponent(categoryName)}`);

        // Update local state
        const updatedCategories = categories.filter((_, i) => i !== index);
        setCategories(updatedCategories);

        // Broadcast socket event
        socket.emit('adminAction', { type: 'categoryDeleted', category: categoryName });

        toast.dismiss(loadingToast);
        toast.success(`Category "${categoryName}" deleted successfully`);
        setEditingCategoryId(null);
      } catch (error) {
        toast.dismiss(loadingToast);
        toast.error(error.response?.data?.message || 'Failed to delete category');
      }
    }
  };

  const toggleAvailability = async (item) => {
    setAvailabilityBusy(item._id);
    try {
      const isAvailable = item.isAvailable === false;
      await api.patch(`/products/${item._id}/availability`, { isAvailable });
      setItems((list) => list.map((i) => (i._id === item._id ? { ...i, isAvailable } : i)));
      toast.success(isAvailable ? `${item.name} can be ordered again` : `${item.name} is sold out`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not change this dish');
    } finally {
      setAvailabilityBusy(null);
    }
  };

  const handleOpenModal = (item = null) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        name: item.name,
        description: item.description,
        code: item.code || '',
        pctCode: item.pctCode || '',
        variationGroups: item.variationGroups || [],
        price: item.price,
        category: item.category,
        image: item.image,
        countInStock: item.countInStock || 0,
        isSpecial: item.isSpecial || false,
        isVegetarian: item.isVegetarian || false,
        spicyLevel: item.spicyLevel || 0,
        hasVariants: item.hasVariants || (item.variants && item.variants.length > 0) || false,
        variants: item.variants && item.variants.length > 0 ? item.variants : [
          { name: 'Small', price: '', prepTime: 10 },
          { name: 'Regular', price: '', prepTime: 15 },
          { name: 'Large', price: '', prepTime: 20 }
        ]
      });
    } else {
      setEditingItem(null);
      setFormData({
        name: '',
        description: '',
        code: '',
        pctCode: '',
        variationGroups: [],
        price: '',
        category: 'Food',
        image: '',
        countInStock: 10,
        isSpecial: false,
        isVegetarian: false,
        spicyLevel: 0,
        hasVariants: false,
        variants: [
          { name: 'Small', price: '', prepTime: 10 },
          { name: 'Regular', price: '', prepTime: 15 },
          { name: 'Large', price: '', prepTime: 20 }
        ]
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingItem(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return; // prevent duplicate submits
    setSubmitting(true);
    try {
      // Prepare data
      const dataToSubmit = { ...formData };

      if (formData.hasVariants) {
        // Filter out empty variant entries and validate
        dataToSubmit.variants = formData.variants.filter(v => v.name.trim() && v.price);
        if (dataToSubmit.variants.length === 0) {
          toast.error('Please add at least one valid variant');
          setSubmitting(false);
          return;
        }

        // Check for duplicate names
        const names = dataToSubmit.variants.map(v => v.name.toLowerCase().trim());
        if (new Set(names).size !== names.length) {
          toast.error('Duplicate variant names are not allowed');
          setSubmitting(false);
          return;
        }

        // Set the base price to the first variant's price for compatibility
        dataToSubmit.price = dataToSubmit.variants[0].price;
        dataToSubmit.hasVariants = true;
      } else {
        dataToSubmit.variants = [];
        dataToSubmit.hasVariants = false;
      }

      const loadingToast = toast.loading(editingItem ? 'Updating product...' : 'Adding product...');
      if (editingItem) {
        await api.put(`/products/${editingItem._id}`, dataToSubmit);
      } else {
        await api.post('/products', dataToSubmit);
      }
      toast.dismiss(loadingToast);
      toast.success(editingItem ? 'Product updated successfully ✅' : 'Product added successfully ✅');
      socket.emit('adminAction', { type: 'menuUpdate' });
      fetchItems();
      handleCloseModal();
    } catch (error) {
      toast.dismiss();
      toast.error(error.response?.data?.message || 'Failed to save product ❌');
      console.error('Failed to save item', error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    if (window.confirm(`Delete "${item.name}" from the menu? This cannot be undone.`)) {
      const id = item._id;
      try {
        const loadingToast = toast.loading('Deleting product...');
        await api.delete(`/products/${id}`);
        toast.dismiss(loadingToast);
        toast.success('Product deleted successfully');
        socket.emit('adminAction', { type: 'menuUpdate' });
        fetchItems();
      } catch (error) {
        toast.dismiss();
        toast.error(error.response?.data?.message || 'Failed to delete product');
        console.error('Failed to delete item', error);
      }
    }
  };

  const filteredItems = items.filter(item =>
    item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Menu <span className="text-gold">Management</span></h1>
          <p className="text-muted mt-2 text-sm">Add, edit and organise the dishes customers can order.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
          <button type="button" onClick={() => setMenusOpen(true)} className="dx-btn-ghost">Menus with hours</button>
          <button
            onClick={() => setIsCategoryModalOpen(true)}
            className="btn-gold flex items-center justify-center gap-2 min-h-[44px] py-3 px-4 sm:px-6 rounded-2xl w-full sm:w-auto"
          >
            <Plus className="w-5 h-5" />
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider sm:tracking-widest break-words">Add Category</span>
          </button>
          <button
            onClick={() => handleOpenModal()}
            className="btn-gold flex items-center justify-center gap-2 min-h-[44px] py-3 px-4 sm:px-6 rounded-2xl w-full sm:w-auto"
          >
            <Plus className="w-5 h-5" />
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider sm:tracking-widest break-words">Add Menu Item</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="dx-alert-error" role="alert">
          <AlertCircle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
          <p className="flex-1 min-w-0">{error}</p>
          <button type="button" onClick={() => { setLoading(true); fetchItems(); fetchCategories(); }} className="dx-btn-ghost shrink-0">Retry</button>
        </div>
      )}

      <div className="glass rounded-3xl border border-white/5 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-white/5 bg-white/5">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gold w-5 h-5 opacity-70" aria-hidden="true" />
            <label htmlFor="menu-search" className="sr-only">Search menu items</label>
            <input
              id="menu-search"
              type="search"
              placeholder="Search menu items..."
              className="w-full min-h-[44px] pl-12 pr-6 py-3 rounded-2xl bg-charcoal border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="dx-table-wrap">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">Menu items with category, price and actions</caption>
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                <th scope="col" className="text-left py-6 px-4 sm:px-8 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Item Name</th>
                <th scope="col" className="text-left py-6 px-4 sm:px-8 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Category</th>
                <th scope="col" className="text-center py-6 px-4 sm:px-8 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Price</th>
                <th scope="col" className="text-right py-6 px-4 sm:px-8 text-[13px] font-black uppercase tracking-[0.15em] text-gold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr><td colSpan="4" className="px-8 py-10"><div role="status" aria-label="Loading menu items" className="space-y-3"><div className="dx-skeleton h-14" /><div className="dx-skeleton h-14" /><span className="sr-only">Loading menu items…</span></div></td></tr>
              ) : filteredItems.length === 0 ? (
                <tr><td colSpan="4" className="dx-empty">
                  {error ? 'Menu items could not be loaded.' : searchTerm ? <>No items match “{searchTerm}”. <button type="button" onClick={() => setSearchTerm('')} className="text-gold underline underline-offset-4 min-h-[44px] px-2">Clear search</button></> : 'No menu items yet. Add your first item to get started.'}
                </td></tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item._id} className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-4 sm:px-8 py-4 sm:py-6">
                      <div className="flex items-center space-x-3 sm:space-x-5">
                        <div className="relative group/img shrink-0">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt=""
                              loading="lazy"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl object-cover glass-gold p-1"
                            />
                          ) : (
                            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl glass-gold flex items-center justify-center" aria-hidden="true">
                              <ImageIcon className="w-5 h-5 text-gold/40" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gold/10 opacity-0 group-hover/img:opacity-100 transition-opacity rounded-xl sm:rounded-2xl pointer-events-none"></div>
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-soft-white group-hover:text-gold transition-colors text-base sm:text-lg break-words">{item.name}</p>
                          <div className="flex flex-wrap gap-1 sm:gap-2 mt-1 sm:mt-2">
                            {item.isAvailable === false && <span className="dx-badge dx-badge-error !px-2 !py-0.5">SOLD OUT</span>}
                            {item.isServed === false && <span className="dx-badge dx-badge-info !px-2 !py-0.5">Not served now</span>}
                            {item.code && <span className="text-xs text-muted">Code {item.code}</span>}
                            {item.isVegetarian && <span className="dx-badge dx-badge-success !px-2 !py-0.5">VEG</span>}
                            {item.isSpecial && <span className="dx-badge dx-badge-gold !px-2 !py-0.5">SPECIAL</span>}
                            {item.spicyLevel > 0 && <span className="dx-badge dx-badge-crimson !px-2 !py-0.5">SPICY {item.spicyLevel}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 sm:px-8 py-4 sm:py-6 text-[10px] sm:text-sm">
                      <span className="text-soft-white/60 font-medium break-words">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-4 sm:px-8 py-4 sm:py-6 font-bold text-gold text-center text-base sm:text-lg">
                      <div className="flex flex-col items-center gap-1">
                        <span className="whitespace-nowrap">Rs. {item.price}</span>
                        {item.hasVariants && item.variants?.length > 0 && (
                          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-gold/10 text-gold border border-gold/20 uppercase tracking-tighter">
                            <Layers className="w-3 h-3" />
                            {item.variants.length} Variants
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 sm:px-8 py-4 sm:py-6 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-4">
                        <button
                          type="button"
                          disabled={availabilityBusy === item._id}
                          onClick={() => toggleAvailability(item)}
                          aria-label={item.isAvailable === false ? `Make ${item.name} available again` : `Mark ${item.name} sold out`}
                          className="dx-btn-ghost text-xs disabled:opacity-50"
                        >
                          {item.isAvailable === false ? 'Available again' : 'Mark sold out'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenModal(item)}
                          aria-label={`Edit ${item.name}`}
                          className="dx-touch inline-flex items-center justify-center p-2 sm:p-2.5 text-soft-white/40 hover:text-gold hover:bg-gold/10 rounded-xl transition-all"
                        >
                          <Edit className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          aria-label={`Delete ${item.name}`}
                          className="dx-touch inline-flex items-center justify-center p-2 sm:p-2.5 text-soft-white/40 hover:text-crimson hover:bg-crimson/10 rounded-xl transition-all"
                        >
                          <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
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
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 lg:p-10 overflow-hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseModal}
              className="absolute inset-0 bg-charcoal/80 backdrop-blur-md"
            ></motion.div>

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 50 }}
              role="dialog" aria-modal="true" aria-label={editingItem ? 'Edit menu item' : 'New menu item'}
              className="glass rounded-[32px] w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain relative z-10 shadow-[0_32px_128px_rgba(0,0,0,0.5)] border border-white/10"
            >
              <div className="sticky top-0 bg-charcoal p-5 md:p-8 border-b border-white/5 flex items-center justify-between gap-3 z-20">
                <h2 className="text-xl md:text-3xl font-serif font-bold text-gold tracking-tighter min-w-0 break-words">
                  {editingItem ? 'Edit Menu Item' : 'New Menu Item'}
                </h2>
                <button type="button" onClick={handleCloseModal} aria-label="Close" className="btn-close-gold">
                  <X className="w-5 h-5 md:w-6 md:h-6" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-5 sm:p-8 lg:p-12 space-y-8 sm:space-y-10">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
                  <div className="space-y-4 md:col-span-2">
                    <label htmlFor="menu-item-name" className="dx-label">Item Name</label>
                    <input
                      id="menu-item-name"
                      required
                      placeholder="e.g., Truffle-Infused Risotto"
                      className="w-full min-w-0 px-4 sm:px-6 py-4 rounded-2xl bg-white/5 border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all text-lg sm:text-xl"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>

                  <div className="space-y-4">
                    <label htmlFor="menu-item-category" className="dx-label">Category</label>
                    <select
                      id="menu-item-category"
                      className="w-full min-h-[44px] px-6 py-4 rounded-2xl bg-white/5 border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all [&>option]:bg-black [&>option]:text-white"
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      {categories.map(cat => (
                        <option key={cat} className="bg-charcoal" value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-4">
                    <label htmlFor="menu-item-price" className="dx-label">Price (Rs.)</label>
                    <input
                      id="menu-item-price"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      placeholder="0.00"
                      className="w-full min-w-0 px-4 sm:px-6 py-4 rounded-2xl bg-white/5 border border-white/10 font-bold text-gold focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all text-lg sm:text-xl"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    />
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label htmlFor="menu-item-code" className="dx-label">Code for the counter (optional)</label>
                    <input id="menu-item-code" maxLength={12} placeholder="P1" value={formData.code} onChange={(e) => setFormData({ ...formData, code: e.target.value })} className="dx-input" />
                    <p className="text-xs text-muted">Typing this and Enter adds the dish.</p>
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label htmlFor="menu-item-pct" className="dx-label">PCT code for PRA, only if it differs from your usual one (optional)</label>
                    <input id="menu-item-pct" maxLength={9} inputMode="numeric" pattern="[0-9]{4}[.]?[0-9]{4}" title="8 digits" placeholder="98010000" value={formData.pctCode} onChange={(e) => setFormData({ ...formData, pctCode: e.target.value })} className="dx-input" />
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label htmlFor="menu-item-description" className="dx-label">Description</label>
                    <textarea
                      id="menu-item-description"
                      required
                      placeholder="The artistic vision behind this dish..."
                      rows="4"
                      className="w-full px-6 py-4 rounded-2xl bg-white/5 border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all resize-none"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    />
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label htmlFor="menu-item-image" className="dx-label">Visual Identity (Image URL)</label>
                    <div className="flex gap-3 sm:gap-4 items-center">
                      <input
                        id="menu-item-image"
                        type="url"
                        placeholder="https://images.unsplash.com/..."
                        className="flex-1 min-w-0 min-h-[44px] px-4 sm:px-6 py-4 rounded-2xl bg-white/5 border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all"
                        value={formData.image}
                        onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                      />
                      <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl glass-gold p-1 flex items-center justify-center border border-white/10 overflow-hidden flex-shrink-0">
                        {formData.image ? <img src={formData.image} alt="Menu item preview" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="object-cover w-full h-full rounded-xl" /> : <ImageIcon className="text-gold/30 w-8 h-8" aria-hidden="true" />}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6 glass p-4 sm:p-6 rounded-2xl border border-white/5">
                    <label className="text-xs font-bold uppercase tracking-widest text-gold opacity-70 block mb-4">Culinary Traits</label>
                    <div className="flex flex-col gap-5">
                      <label className="flex items-center gap-4 min-h-[44px] cursor-pointer group">
                        <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${formData.isVegetarian ? 'bg-gold border-gold' : 'border-white/20'}`}>
                          {formData.isVegetarian && <div className="w-2 h-2 bg-charcoal rounded-full"></div>}
                        </div>
                        <input type="checkbox" className="hidden" checked={formData.isVegetarian} onChange={(e) => setFormData({ ...formData, isVegetarian: e.target.checked })} />
                        <span className="text-soft-white/70 group-hover:text-soft-white transition-colors">Vegetarian Mastery</span>
                      </label>
                      <label className="flex items-center gap-4 min-h-[44px] cursor-pointer group">
                        <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${formData.isSpecial ? 'bg-gold border-gold' : 'border-white/20'}`}>
                          {formData.isSpecial && <div className="w-2 h-2 bg-charcoal rounded-full"></div>}
                        </div>
                        <input type="checkbox" className="hidden" checked={formData.isSpecial} onChange={(e) => setFormData({ ...formData, isSpecial: e.target.checked })} />
                        <span className="text-soft-white/70 group-hover:text-soft-white transition-colors">Midnight Special</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-6 glass p-4 sm:p-6 rounded-2xl border border-white/5">
                    <label className="text-xs font-bold uppercase tracking-widest text-gold opacity-70 block mb-4">Master Metrics</label>
                    <div className="grid grid-cols-1 gap-6">
                      <div className="space-y-2">
                        <span className="text-[10px] uppercase font-bold text-soft-white/40 tracking-tighter">Spiciness Level (0-3)</span>
                        <input
                          type="number" min="0" max="3"
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-crimson font-bold focus:outline-none focus:border-crimson/30"
                          value={formData.spicyLevel}
                          onChange={(e) => setFormData({ ...formData, spicyLevel: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Product Variations Section */}
                  <div className="md:col-span-2 space-y-6 glass p-4 sm:p-6 rounded-2xl border border-white/5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <label className="text-xs font-bold uppercase tracking-widest text-gold opacity-70">Product Variations</label>
                      <label className="flex items-center gap-3 min-h-[44px] cursor-pointer group">
                        <div className={`w-10 h-5 rounded-full transition-all relative ${formData.hasVariants ? 'bg-gold' : 'bg-white/10'}`}>
                          <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${formData.hasVariants ? 'left-6' : 'left-1'}`}></div>
                        </div>
                        <input type="checkbox" className="hidden" checked={formData.hasVariants} onChange={(e) => setFormData({ ...formData, hasVariants: e.target.checked })} />
                        <span className="text-[10px] font-black uppercase tracking-widest text-soft-white/60 group-hover:text-gold">Enable Variations</span>
                      </label>
                    </div>

                    {formData.hasVariants && (
                      <div className="space-y-4">
                        <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_44px] gap-4 text-[10px] font-black uppercase tracking-widest text-soft-white/30 px-4">
                          <span>Variant Name</span>
                          <span>Price (Rs.)</span>
                          <span>Prep Time (min)</span>
                          <span></span>
                        </div>
                        {formData.variants.map((variant, idx) => {
                          const isDuplicateName = formData.variants.filter((v, i) => i !== idx && v.name.toLowerCase().trim() === variant.name.toLowerCase().trim() && v.name.trim() !== '').length > 0;
                          return (
                            <div key={idx} className={`flex flex-col gap-3 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_44px] sm:gap-4 sm:items-center bg-white/5 p-3 rounded-xl border transition-all ${isDuplicateName ? 'border-crimson/40' : 'border-white/5'}`}>
                              <div className="relative">
                                <input
                                  aria-label={`Variant ${idx + 1} name`} placeholder="e.g. Small"
                                  className="bg-transparent border-none text-soft-white focus:outline-none font-bold w-full min-w-0 max-sm:min-h-[44px] max-sm:px-3 max-sm:rounded-lg max-sm:bg-white/5 max-sm:border max-sm:border-white/10"
                                  value={variant.name}
                                  onChange={(e) => {
                                    const newVariants = [...formData.variants];
                                    newVariants[idx].name = e.target.value;
                                    setFormData({ ...formData, variants: newVariants });
                                  }}
                                />
                                {isDuplicateName && <span className="text-[8px] text-crimson font-bold absolute -bottom-4 left-0">Duplicate</span>}
                              </div>
                              <input
                                type="number"
                                aria-label={`Variant ${idx + 1} price in rupees`} placeholder="Price"
                                className="bg-transparent border-none text-gold font-bold focus:outline-none w-full min-w-0 max-sm:min-h-[44px] max-sm:px-3 max-sm:rounded-lg max-sm:bg-white/5 max-sm:border max-sm:border-white/10"
                                value={variant.price}
                                onChange={(e) => {
                                  const newVariants = [...formData.variants];
                                  newVariants[idx].price = e.target.value;
                                  setFormData({ ...formData, variants: newVariants });
                                }}
                              />
                              <input
                                type="number"
                                aria-label={`Variant ${idx + 1} prep time in minutes`} placeholder="Min"
                                className="bg-transparent border-none text-soft-white/60 focus:outline-none sm:text-center w-full min-w-0 max-sm:min-h-[44px] max-sm:px-3 max-sm:rounded-lg max-sm:bg-white/5 max-sm:border max-sm:border-white/10"
                                value={variant.prepTime}
                                onChange={(e) => {
                                  const newVariants = [...formData.variants];
                                  newVariants[idx].prepTime = e.target.value;
                                  setFormData({ ...formData, variants: newVariants });
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (formData.variants.length <= 1) {
                                    toast.error('At least one variant is required');
                                    return;
                                  }
                                  const newVariants = formData.variants.filter((_, i) => i !== idx);
                                  setFormData({ ...formData, variants: newVariants });
                                }}
                                aria-label={`Remove variant ${variant.name || idx + 1}`}
                                className="dx-touch inline-flex items-center justify-center self-end sm:self-auto p-1.5 text-soft-white/30 hover:text-crimson hover:bg-crimson/10 rounded-lg transition-all"
                                title="Remove variant"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, variants: [...formData.variants, { name: '', price: '', prepTime: 15 }] })}
                          className="min-h-[44px] px-2 text-[10px] font-black text-gold/60 hover:text-gold uppercase tracking-[0.2em] transition-colors"
                        >
                          + Add Another Variant
                        </button>
                      </div>
                    )}
                    {!formData.hasVariants && (
                      <p className="text-xs text-muted">Standard pricing will be used for this item.</p>
                    )}
                  </div>
                  <OptionsEditor groups={formData.variationGroups} onChange={(variationGroups) => setFormData({ ...formData, variationGroups })} />
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 md:gap-6 sticky bottom-0 z-20 bg-charcoal/95 backdrop-blur -mx-5 -mb-5 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:-mb-8 sm:px-8 md:p-8 lg:-mx-12 lg:-mb-12 lg:px-12 border-t border-white/5">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    disabled={submitting}
                    className="flex-1 sm:flex-none min-h-[44px] px-8 py-3 text-soft-white/50 hover:text-soft-white transition-colors font-bold uppercase tracking-widest text-xs md:text-sm disabled:opacity-50"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 sm:flex-none btn-gold min-h-[44px] px-6 sm:px-12 py-3 text-sm md:text-lg flex items-center justify-center gap-3 rounded-2xl"
                  >
                    <Save className="w-5 h-5 md:w-6 md:h-6" aria-hidden="true" />
                    <span>{submitting ? 'SAVING…' : editingItem ? 'UPDATE' : 'CREATE'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {isCategoryModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 lg:p-10 overflow-hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsCategoryModalOpen(false);
                setEditingCategoryId(null);
              }}
              className="absolute inset-0 bg-charcoal/80 backdrop-blur-md"
            ></motion.div>

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 50 }}
              role="dialog" aria-modal="true" aria-label="Manage categories"
              className="glass rounded-[32px] w-[min(42rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain relative z-10 shadow-[0_32px_128px_rgba(0,0,0,0.5)] border border-white/10"
            >
              <div className="bg-charcoal p-5 md:p-8 border-b border-white/5 flex items-center justify-between gap-3 sticky top-0 z-20">
                <h2 className="text-xl md:text-2xl font-serif font-bold text-gold tracking-tighter">
                  Manage Categories
                </h2>
                <button
                  type="button"
                  aria-label="Close category manager"
                  onClick={() => {
                    setIsCategoryModalOpen(false);
                    setEditingCategoryId(null);
                  }}
                  className="btn-close-gold"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-8 space-y-6 sm:space-y-8">
                {/* Add New Category Section */}
                <div className="glass p-4 sm:p-6 rounded-2xl border border-white/5">
                  <h3 className="text-sm font-bold uppercase tracking-widest text-gold opacity-70 mb-4">Add New Category</h3>
                  <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-4">
                    <label htmlFor="new-category-name" className="sr-only">New category name</label>
                    <input
                      id="new-category-name"
                      required
                      placeholder="e.g., Appetizers, Desserts"
                      className="flex-1 min-w-0 min-h-[44px] px-4 sm:px-6 py-3 rounded-2xl bg-white/5 border border-white/10 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold/50 transition-all"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={categoryBusy}
                      className="btn-gold min-h-[44px] px-8 py-3 text-sm flex items-center justify-center gap-2 rounded-2xl whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  </form>
                </div>

                {/* Categories List Section */}
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-widest text-gold opacity-70 mb-4">
                    All Categories ({categories.length})
                  </h3>

                  <div className="space-y-3">
                    <AnimatePresence mode="popLayout">
                      {categories.length === 0 ? (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="dx-empty glass rounded-2xl border border-white/5"
                        >
                          No categories yet. Create one to get started.
                        </motion.div>
                      ) : (
                        categories.map((category, index) => (
                          <motion.div
                            layout
                            key={`${category}-${index}`}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            className="glass p-4 sm:p-5 rounded-2xl border border-white/5 hover:border-gold/20 transition-all group flex items-center justify-between gap-3"
                          >
                            <div className="flex-1 min-w-0">
                              {editingCategoryId === index ? (
                                <div className="flex items-center gap-3">
                                  <input
                                    autoFocus
                                    type="text"
                                    value={editingCategoryName}
                                    onChange={(e) => setEditingCategoryName(e.target.value)}
                                    className="flex-1 min-w-0 min-h-[44px] px-4 py-2 rounded-lg bg-white/5 border border-gold/30 text-soft-white focus:outline-none focus:ring-2 focus:ring-gold/30 transition-all"
                                    placeholder="Category name"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleUpdateCategory}
                                    disabled={categoryBusy}
                                    aria-label="Save category name"
                                    className="dx-touch inline-flex items-center justify-center p-2 bg-success/20 hover:bg-success/30 text-success rounded-lg transition-all disabled:opacity-50"
                                    title="Update changes"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingCategoryId(null);
                                      setEditingCategoryName('');
                                    }}
                                    className="btn-close-gold"
                                    title="Cancel"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                                  <div className="w-10 h-10 shrink-0 rounded-lg bg-gold/10 border border-gold/20 flex items-center justify-center text-gold font-bold text-sm">
                                    {index + 1}
                                  </div>
                                  <span className="text-soft-white font-medium group-hover:text-gold transition-colors min-w-0 break-words">{category}</span>
                                  <span className="text-[10px] text-soft-white/40 font-bold uppercase tracking-tighter ml-auto shrink-0 whitespace-nowrap">
                                    ({items.filter(item => item.category === category).length} products)
                                  </span>
                                </div>
                              )}
                            </div>

                            {editingCategoryId !== index && (
                              <div className="flex gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditCategory(index, category)}
                                  aria-label={`Edit category ${category}`}
                                  className="dx-touch inline-flex items-center justify-center p-2 bg-gold/20 hover:bg-gold/30 text-gold rounded-lg transition-all"
                                  title="Edit category"
                                >
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCategory(index)}
                                  aria-label={`Delete category ${category}`}
                                  className="dx-touch inline-flex items-center justify-center p-2 bg-crimson/20 hover:bg-crimson/30 text-crimson rounded-lg transition-all"
                                  title="Delete category"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </motion.div>
                        ))
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="sticky bottom-0 z-20 flex justify-end -mx-5 -mb-5 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:-mb-8 sm:px-8 bg-charcoal/95 backdrop-blur border-t border-white/5">
                  <button
                    onClick={() => {
                      setIsCategoryModalOpen(false);
                      setEditingCategoryId(null);
                    }}
                    className="w-full sm:w-auto min-h-[44px] px-8 py-3 bg-gold hover:bg-yellow-400 text-charcoal font-bold uppercase tracking-widest text-sm rounded-2xl transition-all"
                  >
                    Done
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {menusOpen && <MenusDialog dishes={items} onClose={() => { setMenusOpen(false); fetchItems(); }} />}
    </motion.div>
  );
};

export default MenuManagement;
