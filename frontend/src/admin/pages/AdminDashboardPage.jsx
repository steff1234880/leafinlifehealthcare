import React from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from '../AdminContext';

export default function AdminDashboardPage() {
  const { metrics = {}, orders = [], products = [] } = useAdmin();

  const safeMetrics = {
    totalSales: metrics?.totalSales || 0,
    totalOrders: metrics?.totalOrders || 0,
    totalProducts: metrics?.totalProducts || 0,
    totalCustomers: metrics?.totalCustomers || 0,
    lowStockCount: metrics?.lowStockCount || 0,
    ...metrics,
  };

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const statCards = [
    {
      title: 'Total Sales',
      value: formatPrice(safeMetrics.totalSales),
      subtitle: 'Net confirmed revenue',
      icon: (
        <svg className="w-5 h-5 text-[#586c38]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      bg: 'bg-emerald-50/70 border border-emerald-100',
    },
    {
      title: 'Total Orders',
      value: safeMetrics.totalOrders,
      subtitle: `${(orders || []).filter((o) => o?.orderStatus === 'Delivered').length} delivered successfully`,
      icon: (
        <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
        </svg>
      ),
      bg: 'bg-blue-50/70 border border-blue-100',
    },
    {
      title: 'Active Products',
      value: safeMetrics.totalProducts,
      subtitle: `${safeMetrics.lowStockCount} items low stock`,
      icon: (
        <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      ),
      bg: 'bg-amber-50/70 border border-amber-100',
    },
    {
      title: 'Registered Customers',
      value: safeMetrics.totalCustomers,
      subtitle: 'Active wellness buyers',
      icon: (
        <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
      bg: 'bg-purple-50/70 border border-purple-100',
    },
  ];

  const lowStockProducts = products.filter((p) => (Number(p.stock) || 0) <= 15).slice(0, 5);

  return (
    <div className="space-y-5 font-sans text-sm">
      {/* Welcome Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-stone-200 rounded-xl px-5 py-4 shadow-xs">
        <div className="min-w-0">
          <h1 className="font-heading font-bold text-stone-900 m-0">
            Dashboard Overview
          </h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">
            Real-time analytics and store management summary
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/admin/products?action=new"
            className="admin-btn-primary no-underline"
          >
            + Add Product
          </Link>
          <Link
            to="/admin/orders"
            className="admin-btn-secondary no-underline"
          >
            View Orders
          </Link>
        </div>
      </div>

      {/* Metrics Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card, i) => (
          <div
            key={i}
            className="bg-white border border-stone-200 rounded-xl p-4 shadow-xs flex items-start justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider m-0 truncate">
                {card.title}
              </p>
              <div className="admin-stat-value font-bold font-heading text-stone-900 mt-1.5 truncate">
                {card.value}
              </div>
              <p className="text-xs text-stone-500 m-0 mt-1 truncate">{card.subtitle}</p>
            </div>
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${card.bg}`}>
              {card.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Dual Grid: Recent Orders & Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Recent Orders (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-100">
            <div>
              <h2 className="font-heading font-semibold text-stone-900 m-0">
                Recent Store Orders
              </h2>
              <p className="text-xs text-stone-500 m-0 mt-0.5">Latest customer transactions</p>
            </div>
            <Link
              to="/admin/orders"
              className="text-xs font-semibold text-[#586c38] hover:underline no-underline whitespace-nowrap"
            >
              See all ({orders.length}) →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                  <th className="py-2.5 px-4">Order</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-8 px-4 text-center text-stone-400 text-xs">
                      No recent orders yet.
                    </td>
                  </tr>
                ) : (
                  orders.slice(0, 5).map((order) => (
                    <tr key={order.orderId} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-stone-900 whitespace-nowrap">
                        <Link
                          to="/admin/orders"
                          className="text-[#586c38] hover:underline font-semibold no-underline text-xs"
                        >
                          #{order.orderId}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-stone-700 max-w-[180px]">
                        <p className="font-medium text-stone-900 m-0 truncate">
                          {order.shippingAddress?.firstName} {order.shippingAddress?.lastName}
                        </p>
                        <p className="text-xs text-stone-400 m-0 truncate">
                          {order.shippingAddress?.email || order.customer?.emailOrPhone}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`admin-badge inline-block px-2 py-0.5 rounded-md uppercase tracking-wide ${
                            order.orderStatus === 'Delivered'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : order.orderStatus === 'Shipped'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : order.orderStatus === 'Cancelled'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {order.orderStatus || 'Processing'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-stone-900 whitespace-nowrap">
                        {formatPrice(order.pricing?.grandTotal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Stock & Inventory Attention (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-100">
            <div>
              <h2 className="font-heading font-semibold text-stone-900 m-0">
                Inventory Alerts
              </h2>
              <p className="text-xs text-stone-500 m-0 mt-0.5">Low or depleted stock items</p>
            </div>
            <Link
              to="/admin/inventory"
              className="text-xs font-semibold text-[#586c38] hover:underline no-underline whitespace-nowrap"
            >
              Manage Stock →
            </Link>
          </div>

          <div className="p-4 space-y-2.5">
            {lowStockProducts.length === 0 ? (
              <p className="py-6 text-center text-stone-400 text-xs m-0">
                All products are well stocked.
              </p>
            ) : (
              lowStockProducts.map((prod) => (
                <div
                  key={prod._id}
                  className="p-2.5 rounded-lg border border-stone-200/80 hover:border-stone-300 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <img
                      src={prod.primaryImage}
                      alt={prod.title}
                      className="w-9 h-9 object-cover rounded-md border border-stone-200 shrink-0 bg-stone-50"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-stone-900 truncate m-0">
                        {prod.title}
                      </p>
                      <p className="text-xs text-stone-500 m-0 mt-0.5">{formatPrice(prod.price)}</p>
                    </div>
                  </div>
                  <span
                    className={`admin-badge inline-block px-2 py-0.5 rounded-md shrink-0 ${
                      (Number(prod.stock) || 0) === 0
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {prod.stock || 0} left
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

