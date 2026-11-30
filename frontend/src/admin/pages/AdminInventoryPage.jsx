import React, { useState } from 'react';
import { useAdmin } from '../AdminContext';

export default function AdminInventoryPage() {
  const { products, updateProductStock } = useAdmin();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all', 'low', 'out'

  const filtered = products.filter((p) => {
    const matchesSearch = p.title.toLowerCase().includes(search.toLowerCase());
    const stock = Number(p.stock) || 0;
    if (filterType === 'out') return matchesSearch && stock === 0;
    if (filterType === 'low') return matchesSearch && stock > 0 && stock <= 10;
    return matchesSearch;
  });

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const handleStockChange = (id, delta) => {
    const prod = products.find((p) => p._id === id);
    if (prod) {
      const current = Number(prod.stock) || 0;
      updateProductStock(id, Math.max(0, current + delta));
    }
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      <div>
        <h1 className="font-heading font-bold text-stone-900 m-0">
          Inventory & Stock Management
        </h1>
        <p className="text-xs text-stone-500 m-0 mt-0.5">
          Monitor warehouse quantities, set restocking levels and quick-adjust inventory
        </p>
      </div>

      {/* Stock Summary Banner Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setFilterType('all')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            filterType === 'all'
              ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
              : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider opacity-80 m-0">Total Items</p>
          <div className="admin-stat-value font-bold font-heading mt-1">{products.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterType('low')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            filterType === 'low'
              ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
              : 'bg-white border-amber-200 text-amber-800 hover:bg-amber-50'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider opacity-80 m-0">Low Stock (≤10)</p>
          <div className="admin-stat-value font-bold font-heading mt-1">
            {products.filter((p) => (Number(p.stock) || 0) > 0 && (Number(p.stock) || 0) <= 10).length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterType('out')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            filterType === 'out'
              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
              : 'bg-white border-rose-200 text-rose-800 hover:bg-rose-50'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider opacity-80 m-0">Out of Stock (0)</p>
          <div className="admin-stat-value font-bold font-heading mt-1">
            {products.filter((p) => (Number(p.stock) || 0) === 0).length}
          </div>
        </button>
      </div>

      {/* Search Input */}
      <div className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Search inventory by title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="admin-input w-full pl-9 pr-3"
          />
          <svg className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>

      {/* Inventory Table with Quick Increment / Decrement */}
      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Product Details</th>
                <th className="py-2.5 px-4">Price</th>
                <th className="py-2.5 px-4">Current Stock</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Quick Stock Adjustment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-8 px-4 text-center text-stone-400 text-xs">
                    No inventory items match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((prod) => {
                  const stock = Number(prod.stock) || 0;
                  return (
                    <tr key={prod._id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4 max-w-[320px]">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={prod.primaryImage}
                            alt={prod.title}
                            className="w-10 h-10 object-cover rounded-lg border border-stone-200 bg-stone-50 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-stone-900 truncate m-0">{prod.title}</p>
                            <p className="text-xs text-stone-400 m-0 mt-0.5 truncate">SKU: {prod.sku || prod._id}</p>
                            {Array.isArray(prod.variants) && prod.variants.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {prod.variants.map((v, vIdx) => (
                                  <span
                                    key={v.id || vIdx}
                                    className="inline-block px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-[11px] text-stone-700 font-medium whitespace-nowrap"
                                  >
                                    {v.size}: <strong>{v.stock ?? 0}</strong>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {formatPrice(prod.price)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <input
                          type="number"
                          min="0"
                          value={prod.stock ?? 0}
                          onChange={(e) => updateProductStock(prod._id, e.target.value)}
                          className="w-20 h-8 text-center border border-stone-300 rounded-md font-semibold text-xs focus:outline-none focus:border-[#586c38] bg-white"
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`admin-badge inline-block px-2 py-0.5 rounded-md ${
                            stock === 0
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : stock <= 10
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {stock === 0 ? 'Out of Stock' : stock <= 10 ? 'Low Stock' : 'Optimal'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStockChange(prod._id, -1)}
                            disabled={stock === 0}
                            className="h-7 px-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold rounded-md text-xs border border-stone-200 disabled:opacity-40 cursor-pointer"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStockChange(prod._id, 1)}
                            className="h-7 px-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold rounded-md text-xs border border-stone-200 cursor-pointer"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStockChange(prod._id, 10)}
                            className="h-7 px-3 bg-[#2f3e10] hover:bg-[#586c38] text-white font-semibold rounded-md text-xs border-0 cursor-pointer"
                          >
                            +10 Restock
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
    </div>
  );
}

