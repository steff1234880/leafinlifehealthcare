import React, { useState, useEffect } from 'react';
import { adminService } from '../../services/api';

export default function AdminSettingsPage() {
  const [codEnabled, setCodEnabled] = useState(null); // null until loaded
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    adminService
      .getCodSetting()
      .then(setCodEnabled)
      .catch((err) => setError(err.response?.data?.message || 'Could not load the setting. Please refresh the page.'));
  }, []);

  const handleToggle = async () => {
    setSaving(true);
    setError('');
    try {
      setCodEnabled(await adminService.updateCodSetting(!codEnabled));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the setting. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 font-sans text-sm">
      <div className="bg-white border border-stone-200 rounded-xl px-5 py-4 shadow-xs">
        <h1 className="font-heading font-bold text-stone-900 m-0">Settings</h1>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl px-5 py-4 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-heading font-semibold text-stone-900 m-0">Cash on Delivery (COD)</h2>
            <p className="text-xs text-stone-500 m-0 mt-0.5">
              When off, customers can only pay online. Existing COD orders are not affected.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-xs font-semibold text-stone-700">
              {codEnabled === null ? '…' : codEnabled ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={codEnabled === true}
              aria-label="Cash on Delivery"
              onClick={handleToggle}
              disabled={saving || codEnabled === null}
              className={`w-11 h-6 p-0.5 rounded-full border-0 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                codEnabled ? 'bg-[#586c38]' : 'bg-stone-300'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${codEnabled ? 'translate-x-5' : ''}`}
              />
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600 m-0 mt-3">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
