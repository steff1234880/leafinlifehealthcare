import React, { useState } from 'react';
import { DEFAULT_COURIER } from '../../utils/shipment';

/** Today's date in India as YYYY-MM-DD */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Asks for the courier details needed to mark an order as Shipped */
export default function ShipOrderDialog({ order, onSave, onClose }) {
  const [courierName, setCourierName] = useState(order.shipment?.courierName || DEFAULT_COURIER);
  const [awbNumber, setAwbNumber] = useState(order.shipment?.awbNumber || '');
  const [shippingDate, setShippingDate] = useState(order.shipment?.shippedAt?.slice(0, 10) || today());
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const isShipped = order.orderStatus === 'Shipped';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!awbNumber.trim()) {
      setError('Enter the AWB / tracking number.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      await onSave({ courierName, awbNumber, shippingDate });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the shipping details. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/55" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        noValidate
        className="relative bg-white w-full max-w-sm rounded-xl p-5 shadow-2xl z-10 border border-stone-200 text-sm"
      >
        <h3 className="font-bold text-stone-900 m-0 mb-1.5">
          {isShipped ? 'Tracking Details' : 'Mark as Shipped'}
        </h3>
        <p className="text-stone-600 m-0 mb-3 text-xs">
          Order #{order.orderId}. The customer will see these details on their order page.
        </p>
        <div className="space-y-3 mb-4">
          <label className="block text-stone-700 font-semibold text-xs">
            Courier Name
            <input
              type="text"
              value={courierName}
              onChange={(e) => setCourierName(e.target.value)}
              placeholder={DEFAULT_COURIER}
              maxLength={60}
              className="admin-input w-full mt-1 font-normal"
            />
          </label>
          <label className="block text-stone-700 font-semibold text-xs">
            AWB / Tracking Number *
            <input
              type="text"
              value={awbNumber}
              onChange={(e) => setAwbNumber(e.target.value)}
              autoFocus
              autoComplete="off"
              className="admin-input w-full mt-1 font-normal"
            />
          </label>
          <label className="block text-stone-700 font-semibold text-xs">
            Shipping Date
            <input
              type="date"
              value={shippingDate}
              max={today()}
              onChange={(e) => setShippingDate(e.target.value)}
              className="admin-input w-full mt-1 font-normal"
            />
          </label>
        </div>
        {error && <p className="text-red-600 font-medium m-0 mb-3 text-xs">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="admin-btn-secondary !h-8 !px-3">
            Back
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-8 px-3.5 bg-[#2f3e10] hover:bg-[#586c38] text-white rounded-lg font-semibold text-xs border-0 cursor-pointer disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : isShipped ? 'Save Details' : 'Mark as Shipped'}
          </button>
        </div>
      </form>
    </div>
  );
}
