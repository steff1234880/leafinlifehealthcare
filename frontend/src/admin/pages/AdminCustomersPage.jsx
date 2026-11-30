import React, { useState } from 'react';
import { useAdmin } from '../AdminContext';

export default function AdminCustomersPage() {
  const { customers } = useAdmin();
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm)
  );

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      <div>
        <h1 className="font-heading font-bold text-stone-900 m-0">
          Customer Management ({customers.length})
        </h1>
        <p className="text-xs text-stone-500 m-0 mt-0.5">
          View customer profiles, purchase frequency, lifetime values and contact info
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Search customers by name, email or phone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="admin-input w-full pl-9 pr-3"
          />
          <svg className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Contact</th>
                <th className="py-2.5 px-4">Location</th>
                <th className="py-2.5 px-4">Total Orders</th>
                <th className="py-2.5 px-4">Lifetime Spend</th>
                <th className="py-2.5 px-4">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 px-4 text-center text-stone-400 text-xs">
                    No customers match your search.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4 max-w-[240px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#fef9ea] border border-[#586c38]/30 text-[#2f3e10] flex items-center justify-center font-semibold text-xs shrink-0">
                          {(c.name || 'C').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-stone-900 m-0 truncate">{c.name}</p>
                          <p className="text-xs text-stone-400 m-0 truncate">{c.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-stone-700 text-xs whitespace-nowrap">
                      {c.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-stone-600 whitespace-nowrap">
                      {c.city || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="admin-badge inline-block px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                        {c.totalOrders} {c.totalOrders === 1 ? 'order' : 'orders'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                      {formatPrice(c.totalSpent)}
                    </td>
                    <td className="py-3 px-4 text-stone-500 text-xs whitespace-nowrap">
                      {c.joinedAt}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

