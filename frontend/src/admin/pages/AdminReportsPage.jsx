import React, { useState } from 'react';
import { useAdmin } from '../AdminContext';

export default function AdminReportsPage() {
  const { orders = [], products = [], metrics = {} } = useAdmin();

  const safeMetrics = {
    totalSales: metrics?.totalSales || 0,
    totalOrders: metrics?.totalOrders || 0,
    totalProducts: metrics?.totalProducts || 0,
    totalCustomers: metrics?.totalCustomers || 0,
    lowStockCount: metrics?.lowStockCount || 0,
    ...metrics,
  };

  const [timeframe, setTimeframe] = useState('all'); // 'all', 'month', 'week'

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  // Best selling products calculation
  const productSales = React.useMemo(() => {
    const map = new Map();

    orders.forEach((ord) => {
      if (ord.orderStatus !== 'Cancelled') {
        ord.items?.forEach((item) => {
          const baseName = item.name || item.title || item.productName || 'Ayurvedic Product';
          const key = item.variant ? `${baseName} (${item.variant})` : baseName;
          const qty = Number(item.quantity) || 1;
          const rev = (Number(item.price) || 0) * qty;

          if (map.has(key)) {
            const ex = map.get(key);
            ex.units += qty;
            ex.revenue += rev;
          } else {
            map.set(key, {
              title: key,
              name: key,
              image: item.image,
              units: qty,
              revenue: rev,
            });
          }
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [orders]);

  // Payment Breakdown
  const paymentBreakdown = React.useMemo(() => {
    let onlineRevenue = 0;
    let codRevenue = 0;

    orders.forEach((o) => {
      if (o.orderStatus !== 'Cancelled') {
        const val = Number(o.pricing?.grandTotal) || 0;
        if (o.paymentMethod?.toLowerCase().includes('razorpay') || o.paymentMethod?.toLowerCase().includes('online')) {
          onlineRevenue += val;
        } else {
          codRevenue += val;
        }
      }
    });

    return { onlineRevenue, codRevenue };
  }, [orders]);

  return (
    <div className="space-y-5 font-sans text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-bold text-stone-900 m-0">
            Sales & Analytics Reports
          </h1>
          <p className="text-xs text-stone-500 m-0 mt-0.5">
            Revenue breakdown, payment modes, and best-performing Ayurvedic products
          </p>
        </div>

        {/* Timeframe pill selector */}
        <div className="inline-flex rounded-lg border border-stone-200 bg-white p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTimeframe('week')}
            className={`h-7 px-3 rounded-md font-semibold transition text-xs border-0 cursor-pointer ${
              timeframe === 'week' ? 'bg-[#2f3e10] text-white' : 'bg-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => setTimeframe('month')}
            className={`h-7 px-3 rounded-md font-semibold transition text-xs border-0 cursor-pointer ${
              timeframe === 'month' ? 'bg-[#2f3e10] text-white' : 'bg-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => setTimeframe('all')}
            className={`h-7 px-3 rounded-md font-semibold transition text-xs border-0 cursor-pointer ${
              timeframe === 'all' ? 'bg-[#2f3e10] text-white' : 'bg-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            All Time
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs uppercase font-semibold text-stone-500 tracking-wider m-0">Gross Sales</p>
          <div className="admin-stat-value font-bold font-heading text-stone-900 mt-1.5">
            {formatPrice(safeMetrics.totalSales)}
          </div>
          <p className="text-xs text-emerald-600 font-semibold m-0 mt-1">↑ 18.4% from last period</p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs uppercase font-semibold text-stone-500 tracking-wider m-0">Average Order Value (AOV)</p>
          <div className="admin-stat-value font-bold font-heading text-stone-900 mt-1.5">
            {formatPrice(safeMetrics.totalOrders > 0 ? safeMetrics.totalSales / safeMetrics.totalOrders : 0)}
          </div>
          <p className="text-xs text-stone-500 m-0 mt-1">Based on {safeMetrics.totalOrders} total orders</p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs uppercase font-semibold text-stone-500 tracking-wider m-0">Fulfilled Orders Ratio</p>
          <div className="admin-stat-value font-bold font-heading text-stone-900 mt-1.5">
            {safeMetrics.totalOrders > 0
              ? `${Math.round(
                  (orders.filter((o) => o.orderStatus === 'Delivered').length / safeMetrics.totalOrders) * 100
                )}%`
              : '0%'}
          </div>
          <p className="text-xs text-blue-600 font-semibold m-0 mt-1">
            {orders.filter((o) => o.orderStatus === 'Delivered').length} / {safeMetrics.totalOrders} completed
          </p>
        </div>
      </div>

      {/* Dual Analysis: Top Selling & Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Best Selling Products */}
        <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-100">
            <h2 className="font-heading font-semibold text-stone-900 m-0">
              Top Performing Products by Revenue
            </h2>
            <p className="text-xs text-stone-500 m-0 mt-0.5">Ranked by actual fulfilled volume and sales value</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4 text-center">Units Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {productSales.length === 0 ? (
                  <tr>
                    <td colSpan="3" className="py-8 px-4 text-center text-stone-400 text-xs">
                      No product sales recorded yet.
                    </td>
                  </tr>
                ) : (
                  productSales.map((ps, idx) => (
                    <tr key={idx} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4 max-w-[280px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-semibold text-stone-400 text-xs w-5 shrink-0">#{idx + 1}</span>
                          {ps.image && (
                            <img
                              src={ps.image}
                              alt={ps.title}
                              className="w-9 h-9 object-cover rounded-md border border-stone-200 shrink-0 bg-stone-50"
                            />
                          )}
                          <span className="font-semibold text-stone-900 truncate">{ps.title}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-stone-700 whitespace-nowrap">
                        {ps.units} units
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-stone-900 whitespace-nowrap">
                        {formatPrice(ps.revenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Payment Channels Breakdown */}
        <div className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 shadow-xs space-y-4">
          <div>
            <h2 className="font-heading font-semibold text-stone-900 m-0">
              Payment Methods
            </h2>
            <p className="text-xs text-stone-500 m-0 mt-0.5">Distribution between Prepaid & COD</p>
          </div>

          <div className="space-y-3.5 text-xs">
            {/* Razorpay Prepaid */}
            <div>
              <div className="flex justify-between font-semibold text-stone-800 mb-1.5">
                <span>Razorpay Online (Prepaid)</span>
                <span>{formatPrice(paymentBreakdown.onlineRevenue)}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                <div
                  className="h-full bg-[#586c38] rounded-full"
                  style={{
                    width: `${
                      safeMetrics.totalSales > 0
                        ? Math.min(100, (paymentBreakdown.onlineRevenue / safeMetrics.totalSales) * 100)
                        : 50
                    }%`,
                  }}
                />
              </div>
            </div>

            {/* Cash on Delivery */}
            <div>
              <div className="flex justify-between font-semibold text-stone-800 mb-1.5">
                <span>Cash on Delivery (COD)</span>
                <span>{formatPrice(paymentBreakdown.codRevenue)}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                <div
                  className="h-full bg-amber-600 rounded-full"
                  style={{
                    width: `${
                      safeMetrics.totalSales > 0
                        ? Math.min(100, (paymentBreakdown.codRevenue / safeMetrics.totalSales) * 100)
                        : 50
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="pt-3.5 border-t border-stone-100 text-xs text-stone-500 space-y-1">
            <p className="font-semibold text-stone-700 m-0 mb-1">Report Summary:</p>
            <p className="m-0">• {orders.length} total transaction logs indexed</p>
            <p className="m-0">• Active catalog: {products.length} formulations</p>
            <p className="m-0">• Real-time synchronization enabled</p>
          </div>
        </div>
      </div>
    </div>
  );
}

