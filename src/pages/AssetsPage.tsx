import React, { useState } from 'react';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import type { AnalysisRun, Asset, MachineCategory } from '../../shared/types.ts';
import { useAuth } from '../components/auth/AuthContext.tsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.tsx';
import { AppShell } from '../components/layout/AppShell.tsx';
import {
  createAsset,
  deleteAssetRecord,
  updateAssetDetails,
} from '../services/firestoreRepo.ts';

const CATEGORIES: Array<'All' | MachineCategory> = [
  'All',
  'Motors',
  'Pumps',
  'Fans',
  'Compressors',
  'Other rotating equipment',
];

interface AssetsPageProps {
  assets: Asset[];
  runs: AnalysisRun[];
  onNavigate: (path: string) => void;
}

export function AssetsPage({ assets, runs, onNavigate }: AssetsPageProps) {
  const { user } = useAuth();
  const [categoryFilter, setCategoryFilter] = useState<'All' | MachineCategory>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [machineName, setMachineName] = useState('');
  const [machineType, setMachineType] = useState<MachineCategory>('Motors');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [ratedRpm, setRatedRpm] = useState('');
  const [powerKw, setPowerKw] = useState('');
  const [loadCondition, setLoadCondition] = useState('Normal operating load');
  const [mountingType, setMountingType] = useState('Rigid base');

  const openCreate = () => {
    setEditingAsset(null);
    setMachineName('');
    setMachineType('Motors');
    setManufacturer('');
    setModel('');
    setRatedRpm('');
    setPowerKw('');
    setLoadCondition('Normal operating load');
    setMountingType('Rigid base');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (asset: Asset) => {
    setEditingAsset(asset);
    setMachineName(asset.machineName);
    setMachineType(asset.machineType);
    setManufacturer(asset.manufacturer);
    setModel(asset.model);
    setRatedRpm(asset.ratedRpm !== null && asset.ratedRpm !== undefined ? String(asset.ratedRpm) : '');
    setPowerKw(asset.powerKw !== null && asset.powerKw !== undefined ? String(asset.powerKw) : '');
    setLoadCondition(asset.loadCondition);
    setMountingType(asset.mountingType);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        machineName,
        machineType,
        manufacturer,
        model,
        ratedRpm: ratedRpm.trim() ? Number(ratedRpm) : null,
        powerKw: powerKw.trim() ? Number(powerKw) : null,
        loadCondition,
        mountingType,
      };
      if (editingAsset) {
        await updateAssetDetails(editingAsset.assetId, payload);
      } else {
        await createAsset(user.uid, payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save machine.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAssetRecord(deleteTarget.assetId);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete machine.');
    }
  };

  const filtered =
    categoryFilter === 'All'
      ? assets
      : assets.filter((a) => a.machineType === categoryFilter);

  return (
    <AppShell
      currentPath="/app/assets"
      onNavigate={onNavigate}
      title="Asset Management"
      breadcrumbs={['Workspace', 'Machines']}
      headerAction={
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Machine</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {assets.length === 0
                ? 'No machines registered yet. Add your first motor, pump, fan, or compressor.'
                : 'No machines match the selected category.'}
            </p>
            {assets.length === 0 && (
              <button
                onClick={openCreate}
                className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400"
              >
                Register First Machine
              </button>
            )}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filtered.map((asset) => {
              const runCount = runs.filter((r) => r.assetId === asset.assetId).length;
              return (
                <div
                  key={asset.assetId}
                  className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          onClick={() => onNavigate(`/app/assets/${asset.assetId}`)}
                          className="text-base font-semibold text-left hover:text-cyan-500 transition-colors"
                        >
                          {asset.machineName}
                        </button>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {asset.machineType} · {asset.manufacturer || 'Unspecified'} {asset.model}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEdit(asset)}
                          aria-label={`Edit ${asset.machineName}`}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(asset)}
                          aria-label={`Delete ${asset.machineName}`}
                          className="p-1.5 rounded text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 text-xs font-mono text-slate-600 dark:text-slate-300">
                      <div>
                        <span className="text-slate-400 block font-sans">Rated Speed</span>
                        <span>{asset.ratedRpm ? `${asset.ratedRpm} RPM` : 'Not set'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-sans">Baseline</span>
                        <span className={asset.activeBaselineId ? 'text-teal-500' : 'text-amber-500'}>
                          {asset.activeBaselineId ? 'Active' : 'Not established'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400 font-mono">
                      {runCount} analysis run(s)
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => onNavigate(`/app/assets/${asset.assetId}`)}
                        className="font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
                      >
                        Details & Baseline
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Machine Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {editingAsset ? 'Edit Machine Details' : 'Register New Machine'}
              </h2>
              <button onClick={() => setModalOpen(false)} aria-label="Close modal">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Machine Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={machineName}
                    onChange={(e) => setMachineName(e.target.value)}
                    placeholder="e.g., Main Coolant Pump #2"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Category *</label>
                  <select
                    value={machineType}
                    onChange={(e) => setMachineType(e.target.value as MachineCategory)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Rated Speed (RPM)</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={ratedRpm}
                    onChange={(e) => setRatedRpm(e.target.value)}
                    placeholder="1480"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Manufacturer</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder="Siemens / Kirloskar"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Model</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="1LE1001"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Power Rating (kW)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={powerKw}
                    onChange={(e) => setPowerKw(e.target.value)}
                    placeholder="7.5"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Mounting</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={mountingType}
                    onChange={(e) => setMountingType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-300">Operating Conditions</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={loadCondition}
                    onChange={(e) => setLoadCondition(e.target.value)}
                    placeholder="Continuous duty, ~75% load, 50 Hz mains"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#070B14] border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingAsset ? 'Save Changes' : 'Create Machine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Machine Asset"
        message={`Delete "${deleteTarget?.machineName}"? Historical analysis runs will remain archived in History unless deleted separately.`}
        confirmLabel="Delete Machine"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
