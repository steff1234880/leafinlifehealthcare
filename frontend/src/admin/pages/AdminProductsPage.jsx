import React, { useState, useEffect } from 'react';
import { useAdmin } from '../AdminContext';
import { getProductImageUrl } from '../../utils/imageUtils';

export default function AdminProductsPage() {
  const { products, categories, addProduct, editProduct, deleteProduct } = useAdmin();

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formData, setFormData] = useState({
    title: '',
    category: 'ayurvedic-medicine',
    price: '',
    comparePrice: '',
    stock: 50,
    shortDescription: '',
    description: '',
    primaryImage: '/assets/images/products/product-1.jpg',
    variants: [],
  });

  // Clean up Object URL when component unmounts or image changes
  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  // Helpers for category relationship resolution
  const normalize = (val) => String(val || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  const resolveProductCategoryId = (product) => {
    if (!product) return '';
    const pCatId = product.categoryId || product.category_id;
    if (pCatId) {
      const found = categories.find((c) => String(c.id) === String(pCatId));
      if (found) return String(found.id);
    }
    const rawCat = product.category;
    if (!rawCat) return '';
    const directMatch = categories.find((c) => String(c.id) === String(rawCat));
    if (directMatch) return String(directMatch.id);
    const normRaw = normalize(rawCat);
    const matched = categories.find((c) => normalize(c.slug) === normRaw || normalize(c.name) === normRaw);
    return matched ? String(matched.id) : String(rawCat);
  };

  const getCategoryDisplayName = (product) => {
    const catId = resolveProductCategoryId(product);
    const found = categories.find((c) => String(c.id) === catId || c.slug === catId);
    return found ? found.name : (product.category ? String(product.category).replace(/-/g, ' ') : 'General');
  };

  // Filtered products
  const filteredProducts = products.filter((p) => {
    const matchesQuery = p.title.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesQuery) return false;
    if (selectedCategory === 'all') return true;

    const pCatId = resolveProductCategoryId(p);
    if (pCatId === selectedCategory || String(pCatId) === String(selectedCategory)) return true;
    const targetCat = categories.find((c) => String(c.id) === String(selectedCategory) || c.slug === selectedCategory);
    if (targetCat && String(targetCat.id) === pCatId) return true;
    const normTarget = normalize(selectedCategory);
    const normRaw = normalize(p.category);
    return normRaw === normTarget;
  });

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  // Open modal for Create
  const handleOpenCreate = () => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setEditingProductId(null);
    setSelectedImageFile(null);
    setImagePreviewUrl('');
    setFormError('');
    setFormData({
      title: '',
      category: categories[0]?.slug || 'ayurvedic-medicine',
      price: '',
      comparePrice: '',
      stock: 30,
      shortDescription: '',
      description: '',
      primaryImage: '/assets/images/products/product-1.jpg',
      variants: [],
    });
    setIsModalOpen(true);
  };

  // Open modal for Edit
  const handleOpenEdit = (product) => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setEditingProductId(product._id);
    setSelectedImageFile(null);
    const existingImg = product.primaryImage || (product.images && product.images[0]) || '/assets/images/products/product-1.jpg';
    setImagePreviewUrl(getProductImageUrl(existingImg));
    setFormError('');
    setFormData({
      title: product.title || '',
      category: product.category || categories[0]?.slug || 'ayurvedic-medicine',
      price: product.price || '',
      comparePrice: product.comparePrice || '',
      stock: product.stock ?? 30,
      shortDescription: product.shortDescription || '',
      description: product.description || '',
      primaryImage: existingImg,
      variants: Array.isArray(product.variants)
        ? product.variants.map((v, idx) => ({
            id: v.id || v._id || `var-${Date.now()}-${idx}`,
            size: v.size || '',
            price: v.price ?? '',
            comparePrice: v.comparePrice ?? '',
            stock: v.stock ?? 0,
            sku: v.sku || '',
          }))
        : [],
    });
    setIsModalOpen(true);
  };

  const handleAddVariantRow = () => {
    setFormData((prev) => ({
      ...prev,
      variants: [
        ...(prev.variants || []),
        {
          id: `var-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          size: '',
          price: prev.price || '',
          comparePrice: '',
          stock: 20,
          sku: '',
        },
      ],
    }));
  };

  const handleVariantChange = (idx, field, value) => {
    setFormData((prev) => {
      const updated = [...(prev.variants || [])];
      updated[idx] = { ...updated[idx], [field]: value };
      return { ...prev, variants: updated };
    });
  };

  const handleRemoveVariantRow = (idx) => {
    setFormData((prev) => ({
      ...prev,
      variants: (prev.variants || []).filter((_, i) => i !== idx),
    }));
  };

  // Image upload handler with immediate URL.createObjectURL preview
  const handleImageFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file type
      const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!validTypes.includes(file.type.toLowerCase())) {
        setFormError('Please select a valid image file (JPG, PNG, or WEBP).');
        return;
      }
      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        setFormError('Image size exceeds 5MB limit. Please choose a smaller image.');
        return;
      }

      setFormError('');
      // Revoke previous blob preview to prevent memory leaks
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }

      setSelectedImageFile(file);
      const previewUrl = URL.createObjectURL(file);
      setImagePreviewUrl(previewUrl);
    }
  };

  // Submit form
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanedVariants = (formData.variants || [])
      .filter((v) => String(v.size || '').trim() !== '')
      .map((v, idx) => ({
        id: v.id || `var-${Date.now()}-${idx}`,
        size: String(v.size).trim(),
        price: Number(v.price) || 0,
        comparePrice: v.comparePrice !== '' && v.comparePrice !== null && v.comparePrice !== undefined
          ? Number(v.comparePrice)
          : null,
        stock: Math.max(0, parseInt(v.stock ?? 0, 10) || 0),
        sku: v.sku ? String(v.sku).trim().toUpperCase() : '',
      }));

    for (const v of cleanedVariants) {
      if (v.price <= 0) {
        setFormError(`Please enter a valid price greater than 0 for variant "${v.size}".`);
        return;
      }
    }

    const basePrice = cleanedVariants.length > 0 && !formData.price
      ? cleanedVariants[0].price
      : Number(formData.price);
    const totalStock = cleanedVariants.length > 0
      ? cleanedVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
      : Number(formData.stock) || 0;

    if (!formData.title.trim() || (!basePrice && cleanedVariants.length === 0)) {
      setFormError('Product title and price are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingProductId) {
        await editProduct(
          editingProductId,
          {
            title: formData.title.trim(),
            category: formData.category,
            price: basePrice,
            comparePrice: Number(formData.comparePrice) || null,
            stock: totalStock,
            shortDescription: formData.shortDescription,
            description: formData.description,
            variants: cleanedVariants,
            // If user did not pick a new file and manually changed URL:
            primaryImage: selectedImageFile ? undefined : formData.primaryImage,
          },
          selectedImageFile
        );
      } else {
        await addProduct(
          {
            title: formData.title.trim(),
            category: formData.category,
            price: basePrice,
            comparePrice: Number(formData.comparePrice) || null,
            stock: totalStock,
            shortDescription: formData.shortDescription,
            description: formData.description,
            variants: cleanedVariants,
            primaryImage: formData.primaryImage,
          },
          selectedImageFile
        );
      }

      setIsModalOpen(false);
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Failed to save product. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id, title) => {
    if (window.confirm(`Are you sure you want to delete "${title}"?`)) {
      deleteProduct(id);
    }
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      {/* Top Header & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-stone-900 m-0">
            Product Management ({products.length})
          </h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">
            Add, update, adjust prices and manage inventory for store catalog
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="admin-btn-primary self-start sm:self-auto"
        >
          + Add Product
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Search products by title..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="admin-input w-full pl-9 pr-3"
          />
          <svg className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-2">
          <span className="text-xs text-stone-600 font-medium whitespace-nowrap">Category:</span>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="admin-input flex-1 sm:flex-initial min-w-[160px]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Price</th>
                <th className="py-2.5 px-4">Stock</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 px-4 text-center text-stone-400 text-xs">
                    No products found matching &ldquo;{searchTerm}&rdquo;
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p._id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4 max-w-[320px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={getProductImageUrl(p.primaryImage)}
                          alt={p.title}
                          className="w-10 h-10 object-cover rounded-lg border border-stone-200 shrink-0 bg-stone-50"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-stone-900 m-0 truncate">
                            {p.title}
                          </p>
                          <p className="text-xs text-stone-400 m-0 mt-0.5 truncate">SKU: {p.sku || p._id}</p>
                          {Array.isArray(p.variants) && p.variants.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {p.variants.map((v, idx) => (
                                <span
                                  key={v.id || idx}
                                  className="inline-block px-1.5 py-0.5 rounded bg-[#f9f9eb] border border-[#586c38]/25 text-[11px] font-medium text-[#2f3e10] whitespace-nowrap"
                                >
                                  {v.size} • ₹{v.price} ({v.stock ?? 0})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-stone-600 capitalize whitespace-nowrap">
                      {getCategoryDisplayName(p)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                      {formatPrice(p.price)}
                      {p.comparePrice && (
                        <span className="block text-xs text-stone-400 line-through font-normal">
                          {formatPrice(p.comparePrice)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`admin-badge inline-block px-2 py-0.5 rounded-md ${
                          (Number(p.stock) || 0) === 0
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : (Number(p.stock) || 0) <= 10
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {p.stock ?? 0} units
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {(() => {
                        const inStock = Number(p.stock) > 0;
                        return (
                          <span
                            className={`admin-badge inline-block px-2 py-0.5 rounded-full uppercase tracking-wide ${
                              inStock
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {inStock ? 'In Stock' : 'Out of Stock'}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(p)}
                          className="h-7 px-2.5 text-xs font-medium text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] border border-[#586c38]/25 rounded-md transition cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p._id, p.title)}
                          className="h-7 px-2.5 text-xs font-medium text-red-600 bg-white hover:bg-red-50 border border-red-200 rounded-md transition cursor-pointer"
                        >
                          Delete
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

      {/* Add / Edit Product Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setIsModalOpen(false)}
          />
          <div className="relative bg-white w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-xl shadow-xl p-5 sm:p-6 z-10 border border-stone-200">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 mb-4">
              <h2 className="font-heading font-bold text-stone-900 m-0">
                {editingProductId ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 border-0 bg-transparent cursor-pointer"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="mb-3.5 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">
                  Product Title *
                </label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. Sarvanga Thailam"
                  className="admin-input w-full"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1 text-xs">
                    Category *
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="admin-input w-full"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1 text-xs">
                    {formData.variants?.length > 0 ? 'Total Variant Stock' : 'Stock Quantity *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required={!formData.variants || formData.variants.length === 0}
                    disabled={Boolean(formData.variants && formData.variants.length > 0)}
                    value={
                      formData.variants && formData.variants.length > 0
                        ? formData.variants.reduce((sum, v) => sum + (parseInt(v.stock, 10) || 0), 0)
                        : formData.stock
                    }
                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                    className="admin-input w-full disabled:bg-stone-100 disabled:text-stone-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1 text-xs">
                    {formData.variants?.length > 0 ? 'Default / Base Price (INR)' : 'Price (INR) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required={!formData.variants || formData.variants.length === 0}
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    placeholder={formData.variants?.length > 0 ? 'Auto-set from 1st variant' : '150.00'}
                    className="admin-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1 text-xs">
                    Compare at Price (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.comparePrice}
                    onChange={(e) => setFormData({ ...formData, comparePrice: e.target.value })}
                    placeholder="180.00"
                    className="admin-input w-full"
                  />
                </div>
              </div>

              {/* Size / ML Variants Management Section */}
              <div className="p-3.5 rounded-lg border border-stone-200 bg-stone-50/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block font-semibold text-stone-800 text-xs">
                      Size / ML Variants (Optional)
                    </label>
                    <p className="text-[11px] text-stone-500 m-0">
                      Add multiple sizes (100ml, 250ml, 500ml, 1L) with own price & stock
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddVariantRow}
                    className="h-7 px-2.5 bg-[#586c38] hover:bg-[#2f3e10] text-white text-xs font-semibold rounded-md border-0 transition cursor-pointer whitespace-nowrap"
                  >
                    + Add ML Variant
                  </button>
                </div>

                {formData.variants && formData.variants.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {formData.variants.map((variant, idx) => (
                      <div
                        key={variant.id || idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-lg border border-stone-200"
                      >
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Size / ML *
                          </label>
                          <input
                            type="text"
                            required
                            value={variant.size}
                            onChange={(e) => handleVariantChange(idx, 'size', e.target.value)}
                            placeholder="100ml, 250ml"
                            className="w-full h-8 px-2.5 border border-stone-300 rounded-md text-xs focus:outline-none focus:border-[#586c38]"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Price (₹) *
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={variant.price}
                            onChange={(e) => handleVariantChange(idx, 'price', e.target.value)}
                            placeholder="150"
                            className="w-full h-8 px-2.5 border border-stone-300 rounded-md text-xs focus:outline-none focus:border-[#586c38]"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Stock *
                          </label>
                          <input
                            type="number"
                            min="0"
                            required
                            value={variant.stock}
                            onChange={(e) => handleVariantChange(idx, 'stock', e.target.value)}
                            placeholder="25"
                            className="w-full h-8 px-2.5 border border-stone-300 rounded-md text-xs focus:outline-none focus:border-[#586c38]"
                          />
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveVariantRow(idx)}
                            title="Delete variant"
                            className="h-8 px-2.5 w-full sm:w-auto text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Image Upload / Preview */}
              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">
                  Product Image
                </label>
                <div className="flex items-start gap-3">
                  <img
                    src={imagePreviewUrl || getProductImageUrl(formData.primaryImage)}
                    alt="Preview"
                    className="w-14 h-14 object-cover rounded-lg border border-stone-200 bg-stone-50 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={handleImageFileChange}
                      className="block w-full text-xs text-stone-500 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#586c38]/25 file:text-xs file:font-semibold file:bg-[#f9f9eb] file:text-[#2f3e10] hover:file:bg-[#eef2dc] cursor-pointer"
                    />
                    <input
                      type="text"
                      placeholder="Or enter image URL"
                      value={selectedImageFile ? '' : formData.primaryImage}
                      disabled={Boolean(selectedImageFile)}
                      onChange={(e) => {
                        setFormData({ ...formData, primaryImage: e.target.value });
                        setImagePreviewUrl(getProductImageUrl(e.target.value));
                      }}
                      className="mt-2 w-full h-8 px-2.5 border border-stone-300 rounded-md text-xs focus:outline-none focus:border-[#586c38] disabled:bg-stone-100 disabled:text-stone-400"
                    />
                    {selectedImageFile && (
                      <div className="flex items-center justify-between mt-1 text-xs text-emerald-700">
                        <span className="truncate">
                          {selectedImageFile.name} ({(selectedImageFile.size / 1024).toFixed(1)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
                              URL.revokeObjectURL(imagePreviewUrl);
                            }
                            setSelectedImageFile(null);
                            setImagePreviewUrl(getProductImageUrl(formData.primaryImage));
                          }}
                          className="text-red-500 hover:underline bg-transparent border-0 p-0 cursor-pointer ml-2 shrink-0 text-xs"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">
                  Short Description
                </label>
                <input
                  type="text"
                  value={formData.shortDescription}
                  onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })}
                  placeholder="Authentic herbal formulation for wellness"
                  className="admin-input w-full"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="admin-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="admin-btn-primary disabled:opacity-60"
                >
                  {isSubmitting
                    ? selectedImageFile
                      ? 'Uploading & Saving...'
                      : 'Saving...'
                    : editingProductId
                    ? 'Update Product'
                    : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

