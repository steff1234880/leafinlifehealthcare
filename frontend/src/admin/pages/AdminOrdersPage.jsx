import React, { useState } from 'react';
import { useAdmin } from '../AdminContext';
import { getProductImageUrl } from '../../utils/imageUtils';
import { getPaymentStatusLabel } from '../../utils/orderStatus';
import { formatShippingDate, getTrackingUrl } from '../../utils/shipment';
import ShipOrderDialog from '../components/ShipOrderDialog';

const WHATSAPP_STATUS = {
  sending: { label: 'Sending', color: 'text-amber-700' },
  retry: { label: 'Failed, trying again', color: 'text-amber-700' },
  sent: { label: 'Sent to UrbanChat', color: 'text-[#586c38]' },
  failed: { label: 'Failed', color: 'text-red-600' },
  unknown: { label: 'Not confirmed by UrbanChat', color: 'text-red-600' },
};

const formatDateTime = (value) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

// Result of the customer's WhatsApp order confirmation
function WhatsAppConfirmation({ confirmation }) {
  if (!confirmation) return <p className="text-stone-500 m-0">No WhatsApp confirmation was sent for this order.</p>;

  const { status, attempts, sentAt, updatedAt, lastError, response } = confirmation;
  const { label, color } = WHATSAPP_STATUS[status] || { label: status, color: 'text-stone-700' };
  const reply = [response?.httpStatus && `HTTP ${response.httpStatus}`, response?.message].filter(Boolean).join(' - ');

  return (
    <div className="text-stone-600 space-y-1">
      <p className="m-0">
        <span className="font-semibold text-stone-700">Status:</span>{' '}
        <span className={`font-semibold ${color}`}>{label}</span> on {formatDateTime(sentAt || updatedAt)}
        {attempts > 1 && ` (${attempts} attempts)`}
      </p>
      {reply && (
        <p className="m-0 break-words">
          <span className="font-semibold text-stone-700">UrbanChat reply:</span> {reply}
        </p>
      )}
      {lastError && (
        <p className="m-0 break-words">
          <span className="font-semibold text-stone-700">Error:</span> {lastError}
        </p>
      )}
    </div>
  );
}

export default function AdminOrdersPage() {
  const { orders, products, updateOrderStatus, markOrderShipped, cancelOrder } = useAdmin();

  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('Customer requested cancellation');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [shippingOrder, setShippingOrder] = useState(null);

  // AWB numbers are saved without spaces and in capitals, so the search is compared the same way
  const awbQuery = searchQuery.replace(/\s+/g, '').toUpperCase();

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = filterStatus === 'all' || (o.orderStatus || 'Processing') === filterStatus;
    const matchesSearch =
      (awbQuery !== '' && o.shipment?.awbNumber === awbQuery) ||
      o.orderId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.customer?.emailOrPhone?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.shippingAddress?.firstName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.shippingAddress?.lastName?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const formatPrice = (amount) => {
    return `Rs. ${Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const handleStatusChange = (order, newStatus) => {
    // Shipping needs an AWB number, so ask for the courier details first
    if (newStatus === 'Shipped') {
      setShippingOrder(order);
      return;
    }
    const { orderId } = order;
    updateOrderStatus(orderId, newStatus);
    if (selectedOrder && selectedOrder.orderId === orderId) {
      setSelectedOrder((prev) => ({ ...prev, orderStatus: newStatus }));
    }
  };

  const handleShip = async (details) => {
    const { orderId } = shippingOrder;
    const changes = await markOrderShipped(orderId, details);
    setSelectedOrder((prev) => (prev?.orderId === orderId ? { ...prev, ...changes } : prev));
    setShippingOrder(null);
  };

  const canCancel = (order) => !['Shipped', 'Delivered', 'Cancelled'].includes(order.orderStatus);

  const openCancelDialog = (order) => {
    setSelectedOrder(order);
    setCancelError('');
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = async () => {
    if (!selectedOrder || isCancelling) return;
    setIsCancelling(true);
    setCancelError('');
    try {
      await cancelOrder(selectedOrder.orderId, cancelReason);
      setSelectedOrder((prev) => ({
        ...prev,
        orderStatus: 'Cancelled',
        cancellationReason: cancelReason,
      }));
      setCancelModalOpen(false);
    } catch (err) {
      setCancelError(err.response?.data?.message || 'Could not cancel the order. Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      {/* Header */}
      <div>
        <h1 className="font-heading font-bold text-stone-900 m-0">
          Order Management ({orders.length})
        </h1>
        <p className="text-xs text-stone-500 m-0 mt-0.5">
          Review orders, inspect customer shipping details, update statuses and process cancellations
        </p>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Search by Order ID, customer, phone or AWB..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="admin-input w-full pl-9 pr-3"
          />
          <svg className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-stone-600 font-medium whitespace-nowrap">Status:</span>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="admin-input flex-1 sm:flex-initial min-w-[150px]"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Processing">Processing</option>
            <option value="Shipped">Shipped</option>
            <option value="Delivered">Delivered</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Order ID</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Payment</th>
                <th className="py-2.5 px-4">Total</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-8 px-4 text-center text-stone-400 text-xs">
                    No orders match your criteria.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const ordDate = ord.createdAt || ord.date;
                  return (
                    <tr key={ord.orderId} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-stone-900 text-xs whitespace-nowrap">
                        #{ord.orderId}
                      </td>
                      <td className="py-3 px-4 text-stone-600 text-xs whitespace-nowrap">
                        {ordDate
                          ? new Date(ordDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 max-w-[180px]">
                        <p className="font-semibold text-stone-900 m-0 truncate">
                          {ord.shippingAddress?.firstName} {ord.shippingAddress?.lastName}
                        </p>
                        <p className="text-xs text-stone-400 m-0 truncate">{ord.shippingAddress?.phone}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-xs text-stone-700 block font-medium">
                          {ord.paymentMethod?.toLowerCase().includes('razorpay') || ord.paymentMethod?.toLowerCase() === 'online'
                            ? 'Razorpay Prepaid'
                            : 'COD'}
                        </span>
                        <span className="text-[11px] text-[#586c38] font-semibold uppercase">
                          {getPaymentStatusLabel(ord)}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {formatPrice(ord.pricing?.grandTotal)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={ord.orderStatus || 'Processing'}
                          onChange={(e) => handleStatusChange(ord, e.target.value)}
                          className={`h-7 text-xs font-semibold px-2 rounded-md border focus:outline-none cursor-pointer ${
                            ord.orderStatus === 'Delivered'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : ord.orderStatus === 'Shipped'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : ord.orderStatus === 'Cancelled'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <option value="Pending">Pending</option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="Processing">Processing</option>
                          <option value="Shipped">Shipped</option>
                          <option value="Delivered">Delivered</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                        {['failed', 'unknown'].includes(ord.whatsappConfirmation?.status) && (
                          <span className="block mt-1 text-[11px] text-red-600 font-medium">
                            WhatsApp: {ord.whatsappConfirmation.status === 'failed' ? 'failed' : 'not confirmed'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(ord)}
                          className="h-7 px-3 text-xs font-medium text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] rounded-md border border-[#586c38]/25 transition cursor-pointer"
                        >
                          View Details
                        </button>
                        {canCancel(ord) && (
                          <button
                            type="button"
                            onClick={() => openCancelDialog(ord)}
                            className="block ml-auto mt-1.5 h-7 px-3 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-md border border-red-200 transition cursor-pointer"
                          >
                            Cancel Order
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details Slide-over / Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setSelectedOrder(null)}
          />
          <div className="relative bg-white w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-xl shadow-xl p-5 sm:p-6 z-10 border border-stone-200 text-sm">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200 mb-4">
              <div className="min-w-0">
                <h2 className="font-heading font-bold text-stone-900 m-0 truncate">
                  Order #{selectedOrder.orderId}
                </h2>
                <p className="text-xs text-stone-500 m-0 mt-0.5">
                  Placed on{' '}
                  {selectedOrder.createdAt || selectedOrder.date
                    ? new Date(selectedOrder.createdAt || selectedOrder.date).toLocaleString('en-IN')
                    : 'Recent'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 border-0 bg-transparent cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Quick Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 bg-stone-50 rounded-lg border border-stone-200 mb-4">
              <div className="flex items-center gap-2">
                <span className="text-stone-600 font-medium text-xs">Update Status:</span>
                <select
                  value={selectedOrder.orderStatus || 'Processing'}
                  onChange={(e) => handleStatusChange(selectedOrder, e.target.value)}
                  className="h-8 font-semibold text-xs px-2.5 rounded-md border border-stone-300 bg-white focus:outline-none focus:border-[#586c38]"
                >
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Processing">Processing</option>
                  <option value="Shipped">Shipped</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              {canCancel(selectedOrder) && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShippingOrder(selectedOrder)}
                    className="h-8 px-3 bg-[#2f3e10] hover:bg-[#586c38] text-white border-0 rounded-md font-semibold text-xs cursor-pointer"
                  >
                    Mark as Shipped
                  </button>
                  <button
                    type="button"
                    onClick={() => openCancelDialog(selectedOrder)}
                    className="h-8 px-3 bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 rounded-md font-semibold text-xs cursor-pointer"
                  >
                    Cancel Order
                  </button>
                </div>
              )}
              {selectedOrder.orderStatus === 'Shipped' && (
                <button
                  type="button"
                  onClick={() => setShippingOrder(selectedOrder)}
                  className="h-8 px-3 text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] border border-[#586c38]/25 rounded-md font-semibold text-xs cursor-pointer"
                >
                  {selectedOrder.shipment?.awbNumber ? 'Edit Tracking' : 'Add Tracking'}
                </button>
              )}
            </div>

            {/* Customer & Shipping Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-stone-100 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-stone-900 uppercase tracking-wider text-[11px] m-0 mb-1">
                  Shipping Details
                </p>
                <p className="font-semibold text-stone-800 m-0 text-sm">
                  {selectedOrder.shippingAddress?.firstName} {selectedOrder.shippingAddress?.lastName}
                </p>
                <p className="text-stone-600 m-0">{selectedOrder.shippingAddress?.address}</p>
                {(selectedOrder.shippingAddress?.postOffice || selectedOrder.shippingAddress?.district) && (
                  <p className="text-stone-600 m-0">
                    {[selectedOrder.shippingAddress.postOffice, selectedOrder.shippingAddress.district].filter(Boolean).join(', ')}
                  </p>
                )}
                <p className="text-stone-600 m-0">
                  {selectedOrder.shippingAddress?.city}, {selectedOrder.shippingAddress?.state} -{' '}
                  {selectedOrder.shippingAddress?.pincode}
                </p>
                <p className="text-stone-600 m-0">Phone: {selectedOrder.shippingAddress?.phone}</p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-stone-900 uppercase tracking-wider text-[11px] m-0 mb-1">
                  Payment & Dispatch
                </p>
                <p className="text-stone-600 m-0">
                  <span className="font-semibold text-stone-700">Payment:</span>{' '}
                  <span className="uppercase">{selectedOrder.paymentMethod}</span>
                </p>
                <p className="text-stone-600 m-0">
                  <span className="font-semibold text-stone-700">Status:</span>{' '}
                  <span className="text-[#586c38] font-semibold">
                    {getPaymentStatusLabel(selectedOrder)}
                  </span>
                </p>
                {(selectedOrder.paymentDetails?.razorpayPaymentId || selectedOrder.paymentDetails?.razorpay_payment_id) && (
                  <p className="text-stone-500 font-mono text-[11px] m-0 break-all">
                    Gateway ID: {selectedOrder.paymentDetails.razorpayPaymentId || selectedOrder.paymentDetails.razorpay_payment_id}
                  </p>
                )}
                {selectedOrder.shipment?.awbNumber && (
                  <div className="text-stone-600 space-y-1 pt-1">
                    <p className="m-0 break-words">
                      <span className="font-semibold text-stone-700">Courier:</span>{' '}
                      {selectedOrder.shipment.courierName}
                    </p>
                    <p className="m-0 break-all">
                      <span className="font-semibold text-stone-700">AWB:</span>{' '}
                      {selectedOrder.shipment.awbNumber}
                    </p>
                    <p className="m-0">
                      <span className="font-semibold text-stone-700">Shipped on:</span>{' '}
                      {formatShippingDate(selectedOrder.shipment.shippedAt)}
                    </p>
                    {getTrackingUrl(selectedOrder.shipment) && (
                      <a
                        href={getTrackingUrl(selectedOrder.shipment)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#586c38] font-semibold underline"
                      >
                        Track Order
                      </a>
                    )}
                  </div>
                )}
                {selectedOrder.cancellationReason && (
                  <p className="text-red-600 font-medium m-0 mt-1 text-xs">
                    Reason: {selectedOrder.cancellationReason}
                  </p>
                )}
              </div>
            </div>

            {/* WhatsApp Order Confirmation */}
            <div className="py-4 border-b border-stone-100 text-xs">
              <p className="font-semibold text-stone-900 uppercase tracking-wider text-[11px] m-0 mb-1">
                WhatsApp Confirmation
              </p>
              <WhatsAppConfirmation confirmation={selectedOrder.whatsappConfirmation} />
            </div>

            {/* Line Items */}
            <div className="py-4 border-b border-stone-100 space-y-2.5">
              <p className="font-semibold text-stone-900 uppercase tracking-wider text-[11px] m-0">
                Purchased Items ({selectedOrder.items?.length || 0})
              </p>
              <div className="divide-y divide-stone-100">
                {selectedOrder.items?.map((item, i) => {
                  const matchedProduct = products.find(
                    (p) => String(p._id || p.id) === String(item.productId || item._id || item.id)
                  );
                  const itemName =
                    item.name ||
                    item.title ||
                    item.productName ||
                    item.product?.name ||
                    item.product?.title ||
                    matchedProduct?.name ||
                    matchedProduct?.title ||
                    'Ayurvedic Product';

                  const itemPrice = Number(item.price ?? item.unitPrice ?? matchedProduct?.price ?? 0);
                  const itemQty = Number(item.quantity ?? item.qty ?? 1);
                  const itemSubtotal = Number(item.subtotal ?? itemPrice * itemQty);

                  const rawImage =
                    item.image ||
                    item.primaryImage ||
                    (Array.isArray(item.images) && item.images[0]) ||
                    item.product?.primaryImage ||
                    matchedProduct?.primaryImage ||
                    (Array.isArray(matchedProduct?.images) && matchedProduct?.images[0]) ||
                    '/assets/images/prod-p2.jpg';
                  const imageUrl = getProductImageUrl(rawImage);

                  return (
                    <div key={item.key || item.productId || i} className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={imageUrl}
                          alt={itemName}
                          className="w-12 h-12 min-w-12 min-h-12 object-cover rounded-lg border border-stone-200 shrink-0 bg-stone-50"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = '/assets/images/prod-p2.jpg';
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-stone-900 text-sm leading-snug">
                              {itemName}
                            </span>
                            {item.variant && (
                              <span className="admin-badge inline-block px-2 py-0.5 rounded bg-[#f9f9eb] border border-[#586c38]/30 text-[#2f3e10]">
                                {item.variant}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500 mt-0.5">
                            {item.sku && <span>SKU: {item.sku}</span>}
                            {item.sku && item.variant && <span>•</span>}
                            {item.variant && <span>Size / ML: <strong className="text-stone-700">{item.variant}</strong></span>}
                            {(item.sku || item.variant) && <span>•</span>}
                            <span>Qty: <strong className="text-stone-700">{itemQty}</strong></span>
                            <span>•</span>
                            <span>{formatPrice(itemPrice)} each</span>
                          </div>
                        </div>
                      </div>
                      <span className="font-semibold text-stone-900 text-sm whitespace-nowrap shrink-0">
                        {formatPrice(itemSubtotal)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Price Totals */}
            <div className="pt-3.5 max-w-[260px] ml-auto space-y-1.5 text-stone-600 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPrice(selectedOrder.pricing?.subtotal)}</span>
              </div>
              {(selectedOrder.pricing?.discountAmount > 0 || selectedOrder.pricing?.discount > 0) && (
                <div className="flex justify-between text-[#586c38]">
                  <span>Discount</span>
                  <span>-{formatPrice(selectedOrder.pricing?.discountAmount || selectedOrder.pricing?.discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Shipping</span>
                <span className="text-[#586c38] font-semibold">
                  {Number(selectedOrder.pricing?.shippingCharge || 0) > 0
                    ? formatPrice(selectedOrder.pricing.shippingCharge)
                    : 'FREE'}
                </span>
              </div>
              <div className="flex justify-between text-stone-900 font-bold text-sm pt-2 border-t border-stone-200">
                <span>Grand Total</span>
                <span>{formatPrice(selectedOrder.pricing?.grandTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Courier details for shipping an order */}
      {shippingOrder && (
        <ShipOrderDialog
          order={shippingOrder}
          onSave={handleShip}
          onClose={() => setShippingOrder(null)}
        />
      )}

      {/* Cancellation Confirmation Dialog */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setCancelModalOpen(false)}
          />
          <div className="relative bg-white w-full max-w-sm rounded-xl p-5 shadow-2xl z-10 border border-stone-200 text-sm">
            <h3 className="font-bold text-stone-900 m-0 mb-1.5">Cancel Order</h3>
            <p className="text-stone-600 m-0 mb-3 text-xs">
              Are you sure you want to mark Order #{selectedOrder?.orderId} as cancelled?
            </p>
            <div className="mb-4">
              <label className="block text-stone-700 font-semibold mb-1 text-xs">Reason for cancellation</label>
              <textarea
                rows="2"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2.5 border border-stone-300 rounded-lg text-xs focus:outline-none focus:border-[#586c38]"
              />
            </div>
            {cancelError && <p className="text-red-600 font-medium m-0 mb-3 text-xs">{cancelError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="admin-btn-secondary !h-8 !px-3"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isCancelling}
                className="h-8 px-3.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold text-xs border-0 cursor-pointer"
              >
                {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

