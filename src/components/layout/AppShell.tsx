import React, { useState } from 'react';
import {
  Activity,
  Cpu,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sliders,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext.tsx';

export interface NavRouteProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  title: string;
  breadcrumbs?: string[];
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { path: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/app/assets', label: 'Machines', icon: Cpu },
  { path: '/app/acquire', label: 'Data Acquisition', icon: UploadCloud },
  { path: '/app/sandbox', label: 'Signal Sandbox', icon: Sliders },
  { path: '/app/history', label: 'History & Reports', icon: History },
  { path: '/app/settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  currentPath,
  onNavigate,
  title,
  breadcrumbs,
  headerAction,
  children,
}: NavRouteProps) {
  const { user, profile, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (p: string) => {
    setMobileOpen(false);
    onNavigate(p);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] shrink-0">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={() => handleNav('/')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <Activity className="w-5 h-5 text-cyan-500" />
            <span className="font-display text-lg font-bold tracking-tight">VibraScope</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              currentPath === item.path || currentPath.startsWith(item.path + '/');
            return (
              <button
                key={item.path}
                onClick={() => handleNav(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
              {profile?.name || user?.displayName || 'Operator'}
            </p>
            <p className="text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
          </div>
          <button
            onClick={async () => {
              await logout();
              onNavigate('/');
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-cyan-500" />
                <span className="font-display text-base font-bold">VibraScope</span>
              </div>
              <button onClick={() => setMobileOpen(false)} aria-label="Close navigation">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = currentPath.startsWith(item.path);
                return (
                  <button
                    key={item.path}
                    onClick={() => handleNav(item.path)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium ${
                      active
                        ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={async () => {
                  await logout();
                  onNavigate('/');
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 px-4 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumbs && breadcrumbs.length > 0 ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {breadcrumbs.map((b, i) => (
                    <span key={i} className="flex items-center gap-2 truncate">
                      {i > 0 && <span aria-hidden="true">/</span>}
                      <span className={i === breadcrumbs.length - 1 ? 'text-slate-900 dark:text-slate-100 font-medium' : ''}>
                        {b}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {title}
                </h1>
              )}
            </div>
          </div>

          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
