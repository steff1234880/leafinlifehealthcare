import React, { useEffect, useRef, useState } from 'react';
import { adminService } from '../../services/api';
import { useAdmin } from '../AdminContext';

const STATUSES = ['New', 'Read', 'Replied'];
const STATUS_COLORS = {
  New: 'bg-amber-50 text-amber-700 border-amber-200',
  Read: 'bg-blue-50 text-blue-700 border-blue-200',
  Replied: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};
const EMAIL_STATUS_LABELS = {
  pending: 'Waiting to be sent',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Could not be sent',
  unknown: 'Not confirmed',
};
const PAGE_BUTTON =
  'h-8 px-3 text-xs font-medium text-stone-600 bg-white hover:bg-stone-50 border border-stone-200 rounded-md cursor-pointer disabled:opacity-50';

const formatDate = (value) =>
  new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

function StatusSelect({ enquiry, disabled, onChange }) {
  return (
    <select
      aria-label={`Status of the enquiry from ${enquiry.name}`}
      value={enquiry.status}
      disabled={disabled}
      onChange={(e) => onChange(enquiry, e.target.value)}
      className={`h-7 text-xs font-semibold px-2 rounded-md border focus:outline-none cursor-pointer disabled:opacity-60 ${STATUS_COLORS[enquiry.status]}`}
    >
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {status}
        </option>
      ))}
    </select>
  );
}

export default function AdminEnquiriesPage() {
  const { loadNewEnquiryCount } = useAdmin();
  const [result, setResult] = useState({ enquiries: [], page: 1, pages: 1, counts: {} });
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [selected, setSelected] = useState(null);
  const lastRequest = useRef(0);

  const showError = (err, fallback) => setErrorMessage(err.response?.data?.message || fallback);

  const loadEnquiries = async () => {
    const request = ++lastRequest.current;
    try {
      const data = await adminService.getEnquiries({ page, status: filter === 'all' ? undefined : filter });
      if (request !== lastRequest.current) return; // a newer page or filter was chosen meanwhile
      if (page > data.pages) setPage(data.pages);
      else setResult(data);
    } catch (err) {
      if (request === lastRequest.current) {
        showError(err, 'Enquiries could not be loaded. Please refresh the page.');
      }
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setErrorMessage('');
    loadEnquiries();
  }, [page, filter]);

  const changeStatus = async (enquiry, status) => {
    setBusyId(enquiry._id);
    setErrorMessage('');
    try {
      const updated = await adminService.updateEnquiryStatus(enquiry._id, status);
      setSelected((current) => (current?._id === updated._id ? updated : current));
      await Promise.all([loadEnquiries(), loadNewEnquiryCount()]);
    } catch (err) {
      showError(err, 'The status could not be changed. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const openEnquiry = async (id) => {
    setBusyId(id);
    setErrorMessage('');
    try {
      const enquiry = await adminService.getEnquiry(id);
      setSelected(enquiry);
      if (enquiry.status === 'New') await changeStatus(enquiry, 'Read');
    } catch (err) {
      showError(err, 'The enquiry could not be opened. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const { enquiries, pages, counts } = result;

  return (
    <div className="space-y-5 font-sans text-sm">
      <div>
        <h1 className="font-heading font-bold text-stone-900 m-0">Customer Enquiries ({counts.all || 0})</h1>
        <p className="text-xs text-stone-500 m-0 mt-0.5">Messages sent from the website&apos;s Contact Us page</p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-3.5 shadow-xs flex flex-wrap gap-3 items-center justify-between">
        <span className={`text-xs font-semibold ${counts.New ? 'text-amber-700' : 'text-stone-500'}`}>
          {counts.New ? `${counts.New} new ${counts.New === 1 ? 'enquiry' : 'enquiries'}` : 'No new enquiries'}
        </span>
        <label className="flex items-center gap-2 text-xs text-stone-600 font-medium">
          Status:
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
            className="admin-input min-w-[150px]"
          >
            <option value="all">All Enquiries</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status} ({counts[status] || 0})
              </option>
            ))}
          </select>
        </label>
      </div>

      {errorMessage && (
        <div role="alert" className="p-3 rounded-lg border text-sm border-red-200 bg-red-50 text-red-700">
          {errorMessage}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-500 uppercase">
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Phone</th>
                <th className="py-2.5 px-4">Message</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {enquiries.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-8 px-4 text-center text-stone-400 text-xs">
                    {loading ? 'Loading enquiries...' : 'No enquiries to show.'}
                  </td>
                </tr>
              )}
              {enquiries.map((enquiry) => {
                const isNew = enquiry.status === 'New';
                return (
                  <tr
                    key={enquiry._id}
                    className={`transition-colors ${isNew ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-stone-50/70'}`}
                  >
                    <td className="py-3 px-4 max-w-[220px]">
                      <p className={`m-0 truncate text-stone-900 ${isNew ? 'font-bold' : 'font-medium'}`}>
                        {isNew && (
                          <span aria-hidden="true" className="inline-block w-2 h-2 mr-2 rounded-full bg-amber-500" />
                        )}
                        {enquiry.name}
                      </p>
                      <p className="text-xs text-stone-500 m-0 truncate">{enquiry.email}</p>
                    </td>
                    <td className="py-3 px-4 text-stone-600 text-xs whitespace-nowrap">{enquiry.phone}</td>
                    <td className="py-3 px-4 min-w-[180px] max-w-[300px]">
                      <p className={`m-0 text-xs line-clamp-2 break-words ${isNew ? 'text-stone-900' : 'text-stone-600'}`}>
                        {enquiry.message}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-stone-600 text-xs whitespace-nowrap">{formatDate(enquiry.createdAt)}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusSelect enquiry={enquiry} disabled={busyId === enquiry._id} onChange={changeStatus} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === enquiry._id}
                        onClick={() => openEnquiry(enquiry._id)}
                        className="h-7 px-3 text-xs font-medium text-[#586c38] bg-[#f9f9eb] hover:bg-[#eef2dc] rounded-md border border-[#586c38]/25 transition cursor-pointer disabled:opacity-50"
                      >
                        Read Message
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-stone-200">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} className={PAGE_BUTTON}>
              Newer
            </button>
            <span className="text-xs text-stone-500">
              Page {page} of {pages}
            </span>
            <button type="button" disabled={page >= pages || loading} onClick={() => setPage(page + 1)} className={PAGE_BUTTON}>
              Older
            </button>
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={() => setSelected(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Enquiry from ${selected.name}`}
            className="relative bg-white w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-xl shadow-xl p-5 sm:p-6 z-10 border border-stone-200 text-sm"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200 mb-4">
              <div className="min-w-0">
                <h2 className="font-heading font-bold text-stone-900 m-0 break-words">{selected.name}</h2>
                <p className="text-xs text-stone-500 m-0 mt-0.5">Received on {formatDate(selected.createdAt)}</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelected(null)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 border-0 bg-transparent cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-4">
              <div className="min-w-0">
                <p className="text-stone-500 m-0">Email</p>
                <a href={`mailto:${selected.email}`} className="text-[#586c38] font-semibold break-words">
                  {selected.email}
                </a>
              </div>
              <div>
                <p className="text-stone-500 m-0">Phone</p>
                <a href={`tel:${selected.phone}`} className="text-[#586c38] font-semibold">
                  {selected.phone}
                </a>
              </div>
            </div>

            <p className="text-xs text-stone-500 m-0 mb-1">Message</p>
            <p className="m-0 mb-4 p-3 bg-stone-50 border border-stone-200 rounded-lg text-stone-800 whitespace-pre-wrap break-words">
              {selected.message}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-stone-600">
              <span className="flex items-center gap-2 font-medium">
                Status:
                <StatusSelect enquiry={selected} disabled={busyId === selected._id} onChange={changeStatus} />
              </span>
              <span>Email notification: {EMAIL_STATUS_LABELS[selected.emailStatus] || '-'}</span>
            </div>
            {errorMessage && <p className="text-red-600 text-xs m-0 mt-3">{errorMessage}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
