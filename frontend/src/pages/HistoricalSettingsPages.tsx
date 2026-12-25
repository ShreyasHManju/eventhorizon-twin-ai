import React, { useEffect, useState } from 'react';
import { Database, Save, Settings as SettingsIcon } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type { CityInfo, RuntimeSettings } from '../types';
import { DataStatusBadge } from '../components/DataStatusBadge';

export const HistoricalDataPage: React.FC<{ city: string }> = ({ city }) => {
  const [days, setDays] = useState(30);
  const [hist, setHist] = useState<any>(null);

  useEffect(() => {
    api.weatherHistorical(city, days).then(setHist).catch(() => {});
  }, [city, days]);

  const records = hist?.records || [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Database className="h-5 w-5 text-violet-400" /> Historical Weather & Rainfall Archive — {city}
          </h2>
          <p className="text-xs text-slate-400">Source: {hist?.data_source || 'Loading Open-Meteo Archive...'}</p>
        </div>
        <div className="flex items-center gap-2">
          {hist && <DataStatusBadge status={hist.data_status} source={hist.data_source} />}
          {[14, 30, 60].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                days === d ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'bg-navy-950 text-slate-300'
              }`}
            >
              {d} Days
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 mb-3">
            Daily Precipitation Sum (mm)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={records}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 9 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }} />
                <Bar dataKey="rainfall_mm" name="Rainfall (mm)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300 mb-3">
            Daily Mean Temperature (°C) & Max Wind (km/h)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={records}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 9 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#a855f7', fontSize: '11px' }} />
                <Area type="monotone" dataKey="temperature_c" name="Mean Temp (°C)" stroke="#a855f7" fill="rgba(168,85,247,0.2)" />
                <Area type="monotone" dataKey="wind_max_kmh" name="Max Wind (km/h)" stroke="#10b981" fill="rgba(16,185,129,0.15)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsPage: React.FC<{
  cities: CityInfo[];
  settings: RuntimeSettings;
  health: any;
  onSaveSettings: (s: RuntimeSettings) => Promise<void>;
}> = ({ cities, settings, health, onSaveSettings }) => {
  const [form, setForm] = useState<RuntimeSettings>(settings);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const toggleLayer = (layer: string) => {
    setForm((prev) => ({
      ...prev,
      active_layers: prev.active_layers.includes(layer)
        ? prev.active_layers.filter((l) => l !== layer)
        : [...prev.active_layers, layer],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    setSavedMsg('Configuration saved & synchronized with backend.');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <form onSubmit={handleSubmit} className="rounded-2xl glass-panel p-5 space-y-4 lg:col-span-7">
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <SettingsIcon className="h-5 w-5 text-cyan-400" /> Command Center Configuration
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs text-slate-300">Default Monitoring City</label>
            <select
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
            >
              {cities.map((c) => (
                <option key={c.key} value={c.name}>
                  {c.name}, {c.state_region}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs text-slate-300">Auto-Refresh Interval (seconds)</label>
            <select
              value={form.refresh_interval_seconds}
              onChange={(e) => setForm({ ...form, refresh_interval_seconds: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
            >
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds</option>
              <option value={60}>60 seconds (1 min)</option>
              <option value={180}>180 seconds (3 min)</option>
              <option value={300}>300 seconds (5 min)</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={form.auto_refresh_enabled}
            onChange={(e) => setForm({ ...form, auto_refresh_enabled: e.target.checked })}
            className="accent-cyan-400"
          />
          Enable Automatic Telemetry & 3D Map Synchronization
        </label>

        <div>
          <p className="text-xs font-semibold text-cyan-300 mb-2">Default 3D Twin Map Layers</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { id: 'risk_zones', label: 'Risk Zones' },
              { id: 'buildings', label: '3D Buildings (OSM)' },
              { id: 'roads', label: 'Road Network (OSM)' },
              { id: 'flood_spread', label: 'Flood Spread Simulation' },
              { id: 'routes', label: 'Emergency Route Overlay' },
            ].map((l) => (
              <label key={l.id} className="flex items-center gap-2 rounded-xl bg-navy-950/70 px-3 py-2 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active_layers.includes(l.id)}
                  onChange={() => toggleLayer(l.id)}
                  className="accent-cyan-400"
                />
                <span>{l.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            <Save className="h-4 w-4" /> Save Settings
          </button>
          {savedMsg && <span className="text-xs text-emerald-300">{savedMsg}</span>}
        </div>
      </form>

      <div className="rounded-2xl glass-panel p-5 space-y-3 lg:col-span-5 text-xs">
        <h3 className="font-display text-base font-bold text-white">System Diagnostics & API Setup</h3>
        <div className="rounded-xl bg-navy-950/80 p-3 border border-slate-800 space-y-1.5">
          <div>
            <strong>System Status:</strong> <span className="text-emerald-300">{health?.status || 'Operational'}</span>
          </div>
          <div>
            <strong>Database Engine:</strong>{' '}
            <span className="text-cyan-300">{health?.database?.engine || 'SQLite Fallback'}</span>
          </div>
          <div>
            <strong>ML Pipeline:</strong>{' '}
            <span className="text-violet-300">{health?.ml_model?.primary_model || 'XGBoost'}</span>
          </div>
        </div>
        <div className="rounded-xl bg-navy-950/80 p-3 border border-slate-800 space-y-1 text-slate-300">
          <p className="font-semibold text-cyan-300">Public & Credentialed Data Sources</p>
          <p>• Weather & Archive: Open-Meteo Forecast & Reanalysis API (No key needed)</p>
          <p>• Roads, Buildings & Lakes: OpenStreetMap Overpass API</p>
          <p>• Elevation DEM: Open-Elevation SRTM</p>
          <p>• Satellite Catalog: Element84 Copernicus Sentinel STAC & NASA CMR</p>
          <p className="text-slate-400 pt-1">
            Optional keys (`COPERNICUS_CLIENT_ID`, `NASA_EARTHDATA_TOKEN`, `VITE_CESIUM_ION_TOKEN`, PostgreSQL `DATABASE_URL`) can be configured in `backend/.env`.
          </p>
        </div>
      </div>
    </div>
  );
};
