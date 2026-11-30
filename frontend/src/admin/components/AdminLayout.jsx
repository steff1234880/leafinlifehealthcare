import React, { useState } from 'react';
import { Navigate, Outlet, Link, useLocation } from 'react-router-dom';
import { AdminProvider, useAdmin } from '../AdminContext';
import AdminSidebar from './AdminSidebar';

function AdminLayoutInner() {
  const { adminUser } = useAdmin();
  const location = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // If not authenticated, redirect to /admin/login
  if (!adminUser) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }

  return (
    <div className="admin-scope min-h-screen bg-[#f8f8f7] flex font-sans text-stone-800 text-sm">
      {/* Sidebar */}
      <AdminSidebar isMobileOpen={isMobileOpen} setIsMobileOpen={setIsMobileOpen} />

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 bg-white border-b border-stone-200 px-4 sm:px-6 lg:px-8 h-[56px] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileOpen(true)}
              className="lg:hidden w-9 h-9 inline-flex items-center justify-center text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 border-0 bg-transparent cursor-pointer shrink-0"
              aria-label="Open Navigation"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div className="truncate">
              <span className="text-xs uppercase tracking-[0.06em] text-stone-500 font-semibold">
                Healthcare Management Console
              </span>
            </div>
          </div>

          {/* User profile right menu */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#2f3e10] text-white flex items-center justify-center font-semibold text-xs shrink-0">
                {(adminUser?.name || adminUser?.email || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <p className="font-semibold text-stone-900 text-xs m-0 truncate max-w-[150px]">
                  {adminUser?.name || 'Admin User'}
                </p>
                <p className="text-[11px] text-[#586c38] font-medium m-0 mt-0.5">Administrator</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 sm:p-6 lg:p-7 flex-1 w-full max-w-[1440px] mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  return <AdminLayoutInner />;
}

