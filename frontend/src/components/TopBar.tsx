import React, { useState } from 'react';
import { Activity, Bell, ChevronDown, MapPin, RefreshCw, Sparkles, User } from 'lucide-react';
import type { CityInfo, DataStatus } from '../types';
import { DataStatusBadge } from './DataStatusBadge';

interface TopBarProps {
  cities: CityInfo[];
  selectedCity: string;
  onSelectCity: (city: string) => void;
  dataStatus: DataStatus;
  dataSource: string;
  lastUpdated: string;
  wsConnected: boolean;
  isRefreshing: boolean;
  onManualRefresh: () => void;
  unreadAlerts: number;
  onOpenAlerts: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  cities,
  selectedCity,
  onSelectCity,
  dataStatus,
  dataSource,
  lastUpdated,
  wsConnected,
  isRefreshing,
  onManualRefresh,
  unreadAlerts,
  onOpenAlerts,
}) => {
  const [showCityMenu, setShowCityMenu] = useState(false);
  const [cityQuery, setCityQuery] = useState('');

  const filteredCities = cities.filter((c) =>
    `${c.name} ${c.state_region}`.toLowerCase().includes(cityQuery.trim().toLowerCase())
  );

  const activeCityObj = cities.find((c) => c.name === selectedCity);
  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })
    : 'Initializing...';

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/20 bg-navy-950/85 px-5 py-3 backdrop-blur-xl">
      {/* Brand Logo + Tagline */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-cyan-500 to-violet-600 shadow-[0_0_20px_rgba(56,189,248,0.45)]">
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="font-display text-lg font-bold tracking-tight text-white">
            EventHorizon <span className="text-cyan-300">Twin AI</span>
          </h1>
          <p className="text-[11px] text-slate-400">
            Predict the Future. <span className="text-cyan-300">Simulate the Impact.</span> Protect Lives.
          </p>
        </div>
      </div>

      {/* Location Selector + Live Telemetry Status */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative">
          <button
            onClick={() => setShowCityMenu((v) => !v)}
            className="flex items-center gap-2 rounded-xl glass-panel px-3.5 py-2 text-xs font-medium text-white hover:border-cyan-400/50 transition"
          >
            <MapPin className="h-3.5 w-3.5 text-cyan-300" />
            <span>
              {activeCityObj ? `${activeCityObj.name}, ${activeCityObj.state_region}` : selectedCity}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {showCityMenu && (
            <div className="absolute left-0 top-12 z-40 w-64 rounded-xl glass-panel p-2 shadow-2xl">
              <input
                type="text"
                placeholder="Search city..."
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                className="mb-2 w-full rounded-lg border border-cyan-500/25 bg-navy-950/90 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
              />
              <div className="max-h-48 overflow-y-auto space-y-1">
                {filteredCities.map((c) => (
                  <button
                    key={c.key}
                    onClick={() => {
                      onSelectCity(c.name);
                      setShowCityMenu(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      c.name === selectedCity
                        ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span>
                      {c.name}, {c.state_region}
                    </span>
                    <span className="text-[10px] text-slate-400">{c.elevation_m}m</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <DataStatusBadge status={dataStatus} source={dataSource} />

        <div className="hidden lg:flex items-center gap-2 rounded-xl border border-slate-700/60 bg-navy-900/70 px-3 py-1.5 text-xs text-slate-300">
          <span>Last Update: {formattedTime}</span>
        </div>

        <button
          onClick={onManualRefresh}
          disabled={isRefreshing}
          title="Refresh telemetry & 3D Twin now"
          className="flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>

        <div
          title={wsConnected ? 'WebSocket Real-Time Sync Connected' : 'Polling Fallback Active'}
          className="hidden sm:flex items-center gap-1 rounded-xl border border-slate-700/60 bg-navy-900/70 px-2.5 py-1.5 text-[11px]"
        >
          <Activity className={`h-3.5 w-3.5 ${wsConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
          <span className={wsConnected ? 'text-emerald-300' : 'text-amber-300'}>
            {wsConnected ? 'WS Sync' : 'HTTP Sync'}
          </span>
        </div>
      </div>

      {/* Right Notifications & Operator Profile */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenAlerts}
          title="View Alerts & Notifications"
          className="relative rounded-xl glass-panel p-2 text-slate-200 hover:border-cyan-400/50 transition"
        >
          <Bell className="h-4 w-4 text-cyan-300" />
          {unreadAlerts > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
              {unreadAlerts}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2 rounded-xl glass-panel px-3 py-1.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-violet-600 text-xs font-bold text-white">
            <User className="h-3.5 w-3.5" />
          </div>
          <div className="hidden md:block leading-tight">
            <div className="text-xs font-semibold text-white">Command Operator</div>
            <div className="text-[10px] text-cyan-300">NDMA / Urban Twin</div>
          </div>
        </div>
      </div>
    </header>
  );
};
