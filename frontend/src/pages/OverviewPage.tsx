import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  CloudSun,
  Navigation,
  Satellite,
  Waves,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OverviewPayload, PageId } from '../types';
import { CesiumTwinMap } from '../components/CesiumTwinMap';
import { ThreeFloodSimulation } from '../components/ThreeFloodSimulation';
import { RouteMap2D } from '../components/RouteMap2D';
import { DataStatusBadge } from '../components/DataStatusBadge';

interface OverviewPageProps {
  data: OverviewPayload;
  activeLayers: string[];
  onToggleLayer: (layer: string) => void;
  simulationRainfall: number;
  onSimulationRainfallChange: (val: number) => void;
  autoRefreshEnabled: boolean;
  refreshIntervalSec: number;
  onToggleAutoRefresh: () => void;
  onNavigate: (page: PageId) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  data,
  activeLayers,
  onToggleLayer,
  simulationRainfall,
  onSimulationRainfallChange,
  autoRefreshEnabled,
  refreshIntervalSec,
  onToggleAutoRefresh,
  onNavigate,
}) => {
  const [sceneIdx, setSceneIdx] = useState(0);
  const { weather, risk_assessment, digital_twin, satellite, alerts, prediction_history, route_preview } = data;
  const scenes = satellite?.scenes || [];
  const activeScene = scenes[sceneIdx] || null;

  const pieData = [
    { name: 'High', value: risk_assessment.distribution.high_pct, color: '#ef4444' },
    { name: 'Medium', value: risk_assessment.distribution.medium_pct, color: '#f59e0b' },
    { name: 'Low', value: risk_assessment.distribution.low_pct, color: '#10b981' },
  ];

  const trendData = (prediction_history.length > 1
    ? prediction_history
    : risk_assessment.overall_risk_score !== null
    ? [{ predicted_at: 'Now', risk_score: risk_assessment.overall_risk_score }]
    : []
  ).map((pt, i) => ({
    label: pt.predicted_at.includes('T')
      ? new Date(pt.predicted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : pt.predicted_at || `#${i + 1}`,
    score: pt.risk_score,
  }));

  const isHighRisk = risk_assessment.overall_risk_level === 'HIGH';

  return (
    <div className="space-y-4">
      {/* Top 5 KPI Cards (Blueprint Header Row) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* 1. Weather Card */}
        <div className="rounded-2xl glass-panel glass-panel-hover p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5 font-medium text-cyan-200">
              <CloudSun className="h-4 w-4 text-amber-300" /> Weather
            </span>
            <DataStatusBadge status={weather.data_status} source={weather.data_source} />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-3xl font-bold text-white">
              {weather.temperature_c !== null ? `${weather.temperature_c}°C` : 'DATA UNAVAILABLE'}
            </span>
            <span className="text-xs text-slate-300">{weather.condition_label}</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {weather.temp_max_c !== null ? `↑ ${weather.temp_max_c}° ↓ ${weather.temp_min_c}°` : 'No forecast range'}
            </span>
            <span>{weather.humidity_pct !== null ? `Humidity ${weather.humidity_pct}%` : 'N/A'}</span>
          </div>
        </div>

        {/* 2. Rainfall Card */}
        <div className="rounded-2xl glass-panel glass-panel-hover p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5 font-medium text-cyan-200">
              <CloudRain className="h-4 w-4 text-cyan-400" /> Rainfall
            </span>
            <span className="text-[11px] text-cyan-300">
              24h: {weather.rainfall_24h_mm !== null ? `${weather.rainfall_24h_mm} mm` : 'N/A'}
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-3xl font-bold text-white">
              {weather.rainfall_1h_mm !== null ? `${weather.rainfall_1h_mm} mm` : 'UNAVAILABLE'}
            </span>
            <span className="text-xs text-cyan-300">
              {weather.rainfall_1h_mm === null
                ? 'API Offline'
                : weather.rainfall_1h_mm >= 15
                ? 'Heavy Rain'
                : weather.rainfall_1h_mm > 0.5
                ? 'Light Rain'
                : 'Dry / 0 mm'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>72h: {weather.rainfall_72h_mm !== null ? `${weather.rainfall_72h_mm} mm` : 'N/A'}</span>
            <span>
              {weather.river_discharge_m3s !== undefined && weather.river_discharge_m3s !== null
                ? `GloFAS ${weather.river_discharge_m3s} m³/s`
                : `Wind ${weather.wind_speed_kmh ?? 'N/A'} km/h`}
            </span>
          </div>
        </div>

        {/* 3. Disaster Risk Card */}
        <div className={`rounded-2xl p-3.5 glass-panel-hover ${isHighRisk ? 'glass-danger' : 'glass-panel'}`}>
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-200">
              <AlertTriangle
                className={`h-4 w-4 ${
                  isHighRisk ? 'text-rose-400' : risk_assessment.overall_risk_level === 'MEDIUM' ? 'text-amber-400' : 'text-emerald-400'
                }`}
              />
              Disaster Risk
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-300">XGBoost ML</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span
              className={`font-display text-2xl font-bold ${
                isHighRisk ? 'text-rose-400' : risk_assessment.overall_risk_level === 'MEDIUM' ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {risk_assessment.overall_risk_level} RISK
            </span>
            <span className="text-sm font-bold text-white">{risk_assessment.overall_risk_score}/100</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-300">
            <span>Peak: {risk_assessment.zones[0]?.zone_name}</span>
            <button onClick={() => onNavigate('prediction')} className="text-cyan-300 hover:underline">
              Inspect →
            </button>
          </div>
        </div>

        {/* 4. Affected Area Card */}
        <div className="rounded-2xl glass-panel glass-panel-hover p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5 font-medium text-cyan-200">
              <Building2 className="h-4 w-4 text-violet-400" /> Affected Area
            </span>
            <span className="text-[10px] text-violet-300">Illustrative Twin</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-3xl font-bold text-white">
              {digital_twin.simulation.affected_area_km2} km²
            </span>
            <span className="text-xs text-slate-300">Potentially Affected</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>{digital_twin.simulation.affected_buildings_count} Buildings</span>
            <span>{digital_twin.simulation.affected_roads_count} Roads</span>
          </div>
        </div>

        {/* 5. Real-Time Monitoring Control Card */}
        <div className="rounded-2xl glass-panel glass-panel-hover p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-emerald-300">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Real-Time Sync
            </span>
            <button
              onClick={onToggleAutoRefresh}
              className={`h-5 w-10 rounded-full p-0.5 transition ${
                autoRefreshEnabled ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
              title="Toggle Auto-Refresh"
            >
              <div
                className={`h-4 w-4 rounded-full bg-white transition-transform ${
                  autoRefreshEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <div className="mt-2 text-xs text-slate-200">
            {weather.data_status} • Auto Refresh: <span className="font-semibold text-cyan-300">{refreshIntervalSec}s</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>{autoRefreshEnabled ? 'Auto Sync Active' : 'Manual Mode'}</span>
            <button onClick={() => onNavigate('settings')} className="text-cyan-300 hover:underline">
              Configure →
            </button>
          </div>
        </div>
      </div>

      {/* Main Bento Grid: Center 3D Map + Right Telemetry Column */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left/Center 8-Col Stack: Main 3D Map + Bottom 3 Cards */}
        <div className="space-y-4 xl:col-span-8">
          <CesiumTwinMap
            twin={digital_twin}
            risk={risk_assessment}
            weather={weather}
            routePreview={route_preview}
            facilities={digital_twin.facilities || []}
            activeLayers={activeLayers}
            onToggleLayer={onToggleLayer}
            simulationRainfall={simulationRainfall}
            onSimulationRainfallChange={onSimulationRainfallChange}
            onNavigateDetails={() => onNavigate('risk')}
          />

          {/* Bottom 3 Cards under 3D Map */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Prediction Trend */}
            <div className="rounded-2xl glass-panel glass-panel-hover p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">Prediction Trend</h3>
                <span className="text-xs font-bold text-cyan-300">{risk_assessment.overall_risk_score}/100</span>
              </div>
              <div className="mt-2 h-32">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData}>
                    <defs>
                      <linearGradient id="riskTrendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#a855f7" stopOpacity={0.55} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} hide />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#070d1f',
                        borderColor: 'rgba(56,189,248,0.35)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="#a855f7"
                      strokeWidth={2.2}
                      fill="url(#riskTrendGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 3D Flood Impact Preview */}
            <div className="rounded-2xl glass-panel glass-panel-hover p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Waves className="h-3.5 w-3.5" /> 3D Flood Impact Preview
                </h3>
              </div>
              <ThreeFloodSimulation twin={digital_twin} heightClass="h-24" />
              <button
                onClick={() => onNavigate('digital-twin')}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600/80 to-cyan-500/80 py-1.5 text-xs font-semibold text-white hover:from-blue-500 hover:to-cyan-400 transition"
              >
                View in 3D <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Emergency Route Card */}
            <div className="rounded-2xl glass-panel glass-panel-hover p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <Navigation className="h-3.5 w-3.5" /> Emergency Route (A*)
                </h3>
                <span className="text-[11px] text-slate-300">
                  {route_preview.primary_route
                    ? `${route_preview.primary_route.distance_km} km • ${route_preview.primary_route.estimated_minutes} min`
                    : 'DATA UNAVAILABLE'}
                </span>
              </div>
              <RouteMap2D
                centerLat={digital_twin.city.latitude}
                centerLon={digital_twin.city.longitude}
                routeData={route_preview}
                zones={risk_assessment.zones}
                heightClass="h-24"
                compact
              />
              <button
                onClick={() => onNavigate('routes')}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600/80 to-blue-600/80 py-1.5 text-xs font-semibold text-white hover:from-violet-500 hover:to-blue-500 transition"
              >
                Optimize Route <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Right 4-Col Stack: Satellite View, Risk Distribution, Recent Alerts */}
        <div className="space-y-4 xl:col-span-4">
          {/* Satellite Scene Preview */}
          <div className="rounded-2xl glass-panel glass-panel-hover p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Satellite className="h-3.5 w-3.5" /> Recent Satellite View
              </h3>
              {activeScene && <DataStatusBadge status={activeScene.data_status} source={activeScene.provider} />}
            </div>

            <div
              onClick={() => onNavigate('satellite')}
              title="Click to inspect full satellite scene & before/after comparison"
              className="group relative mt-3 h-36 w-full cursor-pointer overflow-hidden rounded-xl border border-cyan-500/20 bg-navy-950"
            >
              {activeScene?.thumbnail_url ? (
                <>
                  <img
                    src={activeScene.thumbnail_url}
                    alt={activeScene.scene_id}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-navy-950/85 px-2 py-0.5 text-[10px] font-medium text-cyan-200 border border-cyan-400/30 opacity-0 group-hover:opacity-100 transition">
                    Click to Open Scene
                  </span>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                  <Satellite className="h-7 w-7 text-cyan-400/70" />
                  <p className="mt-1.5 text-xs font-medium text-slate-200">
                    {activeScene?.sensor || 'Sentinel-1 / Sentinel-2'}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {activeScene?.scene_id || 'No preview thumbnail URL for selected pass'}
                  </p>
                </div>
              )}

              {scenes.length > 1 && (
                <>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSceneIdx((i) => (i - 1 + scenes.length) % scenes.length);
                    }}
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-navy-950/80 p-1 text-white hover:bg-cyan-500/40"
                    title="Previous Scene"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSceneIdx((i) => (i + 1) % scenes.length);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-navy-950/80 p-1 text-white hover:bg-cyan-500/40"
                    title="Next Scene"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-300">
              <span>
                Captured:{' '}
                {activeScene?.captured_at
                  ? new Date(activeScene.captured_at).toLocaleDateString()
                  : 'N/A'}
              </span>
              <button
                onClick={() => onNavigate('satellite')}
                className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 transition"
              >
                Compare
              </button>
            </div>
          </div>

          {/* Risk Distribution Donut */}
          <div className="rounded-2xl glass-panel glass-panel-hover p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Risk Distribution</h3>
            <div className="mt-2 flex items-center gap-4">
              <div className="h-32 w-32 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" innerRadius={34} outerRadius={52} paddingAngle={3}>
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#070d1f',
                        borderColor: 'rgba(56,189,248,0.35)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 space-y-2 text-xs">
                {pieData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-semibold text-white">{item.value}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Alerts */}
          <div className="rounded-2xl glass-panel glass-panel-hover p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300">Recent Alerts</h3>
              <button onClick={() => onNavigate('alerts')} className="text-xs text-cyan-300 hover:underline">
                View All →
              </button>
            </div>
            <div className="mt-3 space-y-2 max-h-52 overflow-y-auto pr-1">
              {alerts.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-700/60 bg-navy-950/60 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        a.severity === 'HIGH'
                          ? 'text-rose-400'
                          : a.severity === 'MEDIUM'
                          ? 'text-amber-300'
                          : 'text-cyan-300'
                      }`}
                    >
                      {a.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {new Date(a.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{a.message}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
