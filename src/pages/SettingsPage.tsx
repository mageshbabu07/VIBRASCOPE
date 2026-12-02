import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { MeasurementUnit, ThemePreference, UserRole } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';

interface SettingsPageProps {
  onNavigate: (path: string) => void;
}

export function SettingsPage({ onNavigate }: SettingsPageProps) {
  const { user, profile, savePreferences, resetPassword } = useAuth();
  const [name, setName] = useState(profile?.name ?? '');
  const [role, setRole] = useState<UserRole>(profile?.role ?? 'technician');
  const [unit, setUnit] = useState<MeasurementUnit>(profile?.unit ?? 'm/s2');
  const [theme, setTheme] = useState<ThemePreference>(profile?.theme ?? 'dark');
  const [retentionDays, setRetentionDays] = useState<number>(profile?.retentionDays ?? 365);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setRole(profile.role);
      setUnit(profile.unit);
      setTheme(profile.theme);
      setRetentionDays(profile.retentionDays);
    }
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await savePreferences({ name, role, unit, theme, retentionDays });
      setNotice('Preferences updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setNotice(null);
    setError(null);
    try {
      await resetPassword(user.email);
      setNotice(`Password reset link sent to ${user.email} (applicable for email/password accounts).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <AppShell
      currentPath="/app/settings"
      onNavigate={onNavigate}
      title="Settings & Preferences"
      breadcrumbs={['Workspace', 'Settings']}
    >
      <div className="max-w-2xl space-y-6">
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5"
        >
          <h2 className="text-base font-semibold">Operator Profile & Measurement Defaults</h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Display Name</label>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Operator Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value="technician">Maintenance Technician</option>
                <option value="owner">Workshop Owner</option>
                <option value="researcher">Engineering Researcher / Student</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Default Units</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value="m/s2">m/s² (Acceleration)</option>
                <option value="g">g (Acceleration)</option>
                <option value="mm/s">mm/s (Velocity)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Interface Theme</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemePreference)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value="dark">Dark Navy Engineering</option>
                <option value="light">Light Lab Slate</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-300">
                Dataset Retention Preference
              </label>
              <select
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value={90}>90 days</option>
                <option value={365}>1 year (365 days)</option>
                <option value={1095}>3 years (1095 days)</option>
                <option value={3650}>10 years (3650 days)</option>
              </select>
            </div>
          </div>

          {notice && <p className="text-xs text-emerald-500">{notice}</p>}
          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>

        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-500" />
            <h2 className="text-base font-semibold">Account Security</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as <span className="font-mono text-slate-200">{user?.email}</span>. All machine assets, datasets, baselines, and reports are strictly isolated to your authenticated user ID.
          </p>
          <button
            type="button"
            onClick={handlePasswordReset}
            className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Send Password Reset Email
          </button>
        </div>
      </div>
    </AppShell>
  );
}
