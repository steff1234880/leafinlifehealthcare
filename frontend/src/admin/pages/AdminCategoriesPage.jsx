import React, { useState } from 'react';
import { useAdmin } from '../AdminContext';

export default function AdminCategoriesPage() {
  const { categories, products, addCategory, editCategory, deleteCategory } = useAdmin();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState(null);
  const [formData, setFormData] = useState({ name: '', slug: '', description: '' });

  const handleOpenCreate = () => {
    setEditingCatId(null);
    setFormData({ name: '', slug: '', description: '' });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (cat) => {
    setEditingCatId(cat.id);
    setFormData({
      name: cat.name,
      slug: cat.slug,
      description: cat.description || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    if (editingCatId) {
      editCategory(editingCatId, {
        name: formData.name.trim(),
        slug: formData.slug.trim() || formData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        description: formData.description,
      });
    } else {
      addCategory({
        name: formData.name.trim(),
        slug: formData.slug.trim(),
        description: formData.description,
      });
    }

    setIsModalOpen(false);
  };

  const handleDelete = (id, name) => {
    if (window.confirm(`Delete category "${name}"?`)) {
      deleteCategory(id);
    }
  };

  // Helper to normalize strings for robust category resolution
  const normalize = (val) => String(val || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  // Resolve which category a product belongs to by ID or slug relationship
  const getProductCountForCategory = (cat) => {
    const catId = String(cat.id || cat._id || '');
    const catSlugNorm = normalize(cat.slug);
    const catNameNorm = normalize(cat.name);

    return products.filter((p) => {
      if (!p) return false;
      // 1. Direct ID match
      if (p.categoryId && String(p.categoryId) === catId) return true;
      if (p.category && String(p.category) === catId) return true;

      // 2. Slug / Relationship match
      const pCat = normalize(p.category);
      if (pCat && (pCat === catSlugNorm || pCat === catNameNorm)) return true;

      return false;
    }).length;
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-stone-900 m-0">
            Category Management ({categories.length})
          </h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">
            Organize healthcare products into curated collections
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="admin-btn-primary self-start sm:self-auto"
        >
          + Add Category
        </button>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Category Name</th>
                <th className="py-2.5 px-4">Slug</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4">Products</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-8 px-4 text-center text-stone-400 text-xs">
                    No categories created yet.
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const liveCount = getProductCountForCategory(cat);
                  return (
                    <tr key={cat.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {cat.name}
                      </td>
                      <td className="py-3 px-4 text-stone-500 font-mono text-xs whitespace-nowrap">
                        /collections/{cat.slug}
                      </td>
                      <td className="py-3 px-4 text-stone-600 max-w-[280px] truncate">
                        {cat.description || 'Authentic herbal wellness'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="admin-badge inline-block px-2.5 py-0.5 rounded-full bg-[#fef9ea] text-[#2f3e10] border border-[#586c38]/20">
                          {liveCount} {liveCount === 1 ? 'item' : 'items'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(cat)}
                            className="h-7 px-2.5 text-xs font-medium text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] border border-[#586c38]/25 rounded-md transition cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat.id, cat.name)}
                            className="h-7 px-2.5 text-xs font-medium text-red-600 bg-white hover:bg-red-50 border border-red-200 rounded-md transition cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setIsModalOpen(false)}
          />
          <div className="relative bg-white w-full max-w-md rounded-xl shadow-xl p-5 sm:p-6 z-10 border border-stone-200 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 mb-4">
              <h2 className="font-heading font-bold text-stone-900 m-0">
                {editingCatId ? 'Edit Category' : 'Create Category'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 border-0 bg-transparent cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Skin Care"
                  className="admin-input w-full"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">
                  URL Slug (Optional)
                </label>
                <input
                  type="text"
                  value={formData.slug}
                  onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                  placeholder="e.g. skin-care"
                  className="admin-input w-full"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1 text-xs">Description</label>
                <textarea
                  rows="3"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Brief summary of category purpose"
                  className="w-full p-2.5 border border-stone-300 rounded-lg text-sm focus:outline-none focus:border-[#586c38]"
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
                  className="admin-btn-primary"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

