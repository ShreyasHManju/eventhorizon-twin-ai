import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Building2,
  Columns,
  GraduationCap,
  Hospital,
  Maximize2,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  Shield,
  Waves,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import type { DigitalTwinData, RiskAssessmentData, RoutePlanData, SatelliteScene, SimulationData, WeatherData } from '../types';
import { CesiumTwinMap } from '../components/CesiumTwinMap';
import { ThreeFloodSimulation } from '../components/ThreeFloodSimulation';
import { DataStatusBadge } from '../components/DataStatusBadge';

const ANIM_STEPS = [0, 35, 75, 120, 175, 230];

export const DigitalTwinPage: React.FC<{
  city: string;
  twin: DigitalTwinData;
  risk: RiskAssessmentData;
  weather?: WeatherData;
  routePreview: RoutePlanData;
  activeLayers: string[];
  onToggleLayer: (l: string) => void;
}> = ({ city, twin, risk, weather, routePreview, activeLayers, onToggleLayer }) => {
  const [rainfallMm, setRainfallMm] = useState(twin.simulation.rainfall_mm);
  const [durationHr, setDurationHr] = useState(6.0);
  const [drainageEff, setDrainageEff] = useState(0.5);
  const [waterOffset, setWaterOffset] = useState(0.0);
  const [simResult, setSimResult] = useState<SimulationData>(twin.simulation);
  const [running, setRunning] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [compareBaseline, setCompareBaseline] = useState<SimulationData | null>(null);
  const [terrainProfile, setTerrainProfile] = useState<any>(null);
  const [infraFilter, setInfraFilter] = useState<'all' | 'hospital' | 'school' | 'bridge' | 'shelter'>('all');
  const stepIdxRef = useRef(0);

  useEffect(() => {
    setSimResult(twin.simulation);
    setRainfallMm(twin.simulation.rainfall_mm);
  }, [twin]);

  useEffect(() => {
    api.terrainProfile(city).then(setTerrainProfile).catch(() => {});
  }, [city]);

  const runScenario = async (rain: number, dur = durationHr, drain = drainageEff, offset = waterOffset) => {
    setRunning(true);
    try {
      const res = await api.simulate({
        city,
        rainfall_mm: rain,
        duration_hours: dur,
        drainage_efficiency: drain,
        water_level_offset_m: offset,
      });
      setSimResult(res);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      stepIdxRef.current = (stepIdxRef.current + 1) % ANIM_STEPS.length;
      const nextRain = ANIM_STEPS[stepIdxRef.current];
      setRainfallMm(nextRain);
      void runScenario(nextRain);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [isPlaying, city, durationHr, drainageEff, waterOffset]);

  const handleToggleCompare = async () => {
    const next = !showCompare;
    setShowCompare(next);
    if (next && !compareBaseline) {
      const obsRain = weather?.rainfall_24h_mm ?? 0;
      const base = await api.simulate({
        city,
        rainfall_mm: obsRain,
        duration_hours: 6.0,
        drainage_efficiency: 0.65,
        water_level_offset_m: 0.0,
      });
      setCompareBaseline(base);
    }
  };

  const handleReset = async () => {
    setIsPlaying(false);
    const obsRain = weather?.rainfall_24h_mm ?? 0;
    setRainfallMm(obsRain);
    setDurationHr(6.0);
    setDrainageEff(0.5);
    setWaterOffset(0.0);
    await runScenario(obsRain, 6.0, 0.5, 0.0);
  };

  const mergedTwin: DigitalTwinData = { ...twin, simulation: simResult };
  const terrainIntel = twin.terrain_intelligence;
  const infraList = (twin.critical_infrastructure || []).filter(
    (item) => infraFilter === 'all' || item.category === infraFilter || item.infra_group === infraFilter
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl glass-panel p-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Box className="h-5 w-5 text-cyan-400" /> Twin AI — Photorealistic 3D Digital Twin ({city})
          </h2>
          <p className="text-xs text-slate-400">
            OSM Source: {twin.osm_data_source} • DEM: {twin.terrain.data_source}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              isPlaying
                ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                : 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30'
            }`}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause Flood Anim' : 'Play Flood Anim'}
          </button>
          <button
            type="button"
            onClick={handleToggleCompare}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              showCompare
                ? 'bg-violet-500/30 border border-violet-400/50 text-violet-100'
                : 'bg-navy-950/70 border border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            <Columns className="h-3.5 w-3.5" />
            Before / After Split
          </button>
          <DataStatusBadge status={twin.osm_data_status as any} source={twin.osm_data_source} />
        </div>
      </div>

      {/* Simulation Controls Bar */}
      <div className="rounded-2xl glass-panel p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5 items-end">
          <div>
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Rainfall Scenario</span>
              <span className="font-bold text-cyan-300">{rainfallMm} mm</span>
            </label>
            <input
              type="range"
              min={0}
              max={300}
              step={5}
              value={rainfallMm}
              onChange={(e) => setRainfallMm(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Duration</span>
              <span className="font-bold text-cyan-300">{durationHr} h</span>
            </label>
            <input
              type="range"
              min={1}
              max={24}
              step={1}
              value={durationHr}
              onChange={(e) => setDurationHr(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Drainage Efficiency</span>
              <span className="font-bold text-cyan-300">{Math.round(drainageEff * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={drainageEff}
              onChange={(e) => setDrainageEff(Number(e.target.value))}
              className="mt-2 w-full accent-violet-400"
            />
          </div>

          <div>
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Lake / Basin Offset</span>
              <span className="font-bold text-cyan-300">+{waterOffset} m</span>
            </label>
            <input
              type="range"
              min={0}
              max={4}
              step={0.2}
              value={waterOffset}
              onChange={(e) => setWaterOffset(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => runScenario(rainfallMm)}
              disabled={running}
              className="flex-1 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 py-2 text-xs font-semibold text-white hover:opacity-95 transition"
            >
              {running ? 'Simulating...' : 'Run Simulation'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Reset to Observed Weather"
              className="rounded-xl border border-slate-600 bg-navy-950 px-3 py-2 text-xs text-slate-300 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
        <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          {simResult.simulation_disclaimer} Flow velocity metrics are unavailable without calibrated 2D hydrodynamic boundary meshes.
        </p>
      </div>

      {/* Before & After Split-Screen Comparison Panel */}
      {showCompare && compareBaseline && (
        <div className="rounded-2xl glass-panel p-4 border-violet-400/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-violet-300 flex items-center gap-2">
              <Columns className="h-4 w-4" /> Before vs After Split-Screen Scenario Comparison
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Adjust Storm Rainfall:</span>
              <input
                type="range"
                min={0}
                max={260}
                step={10}
                value={rainfallMm}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setRainfallMm(v);
                  void runScenario(v);
                }}
                className="w-32 accent-violet-400"
              />
              <span className="font-bold text-cyan-300">{rainfallMm} mm</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* BEFORE */}
            <div className="rounded-xl border border-emerald-500/30 bg-navy-950/75 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300">BEFORE — Normal Observed Conditions</span>
                <DataStatusBadge status={weather?.data_status || 'LIVE DATA'} source="Open-Meteo" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Measured 24h Rain</div>
                  <div className="font-bold text-white">{compareBaseline.rainfall_mm} mm</div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Simulated Water Head</div>
                  <div className="font-bold text-emerald-300">{compareBaseline.simulated_water_level_m} m</div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Exposed Area</div>
                  <div className="font-bold text-white">{compareBaseline.affected_area_km2} km²</div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Exposed Assets</div>
                  <div className="font-bold text-white">
                    {compareBaseline.affected_buildings_count} Bldgs • {compareBaseline.affected_roads_count} Roads
                  </div>
                </div>
              </div>
            </div>

            {/* AFTER */}
            <div className="rounded-xl border border-rose-500/35 bg-navy-950/75 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-300">AFTER — What-If Disaster Scenario ({rainfallMm} mm)</span>
                <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-200 border border-violet-400/30">
                  ILLUSTRATIVE SCENARIO
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Scenario Rainfall</div>
                  <div className="font-bold text-cyan-300">{simResult.rainfall_mm} mm</div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Est. Water Head</div>
                  <div className="font-bold text-rose-300">
                    {simResult.simulated_water_level_m} m (+
                    {Number((simResult.simulated_water_level_m - compareBaseline.simulated_water_level_m).toFixed(2))} m)
                  </div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Estimated Flood Spread</div>
                  <div className="font-bold text-rose-300">
                    {simResult.affected_area_km2} km² (+
                    {Number((simResult.affected_area_km2 - compareBaseline.affected_area_km2).toFixed(2))} km²)
                  </div>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <div className="text-[10px] text-slate-400">Exposed Assets</div>
                  <div className="font-bold text-amber-300">
                    {simResult.affected_buildings_count} Bldgs • {simResult.affected_roads_count} Roads
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dual 3D Viewports: CesiumJS Photorealistic Digital Twin + Three.js Volumetric Simulation */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <CesiumTwinMap
            twin={mergedTwin}
            risk={risk}
            weather={weather}
            routePreview={routePreview}
            facilities={mergedTwin.facilities || []}
            activeLayers={activeLayers}
            onToggleLayer={onToggleLayer}
            simulationRainfall={rainfallMm}
            onSimulationRainfallChange={(v) => {
              setRainfallMm(v);
              void runScenario(v);
            }}
            heightClass="h-[520px]"
            showFloatingSimulationBar={true}
          />
        </div>
        <div className="xl:col-span-5 space-y-3">
          <ThreeFloodSimulation twin={mergedTwin} heightClass="h-[340px]" />
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl glass-panel p-3 text-center">
              <div className="text-[11px] text-slate-400">Est. Water Head</div>
              <div className="mt-0.5 font-display text-lg font-bold text-cyan-300">
                {simResult.simulated_water_level_m} m
              </div>
            </div>
            <div className="rounded-xl glass-panel p-3 text-center">
              <div className="text-[11px] text-slate-400">Exposed Area</div>
              <div className="mt-0.5 font-display text-lg font-bold text-violet-300">
                {simResult.affected_area_km2} km²
              </div>
            </div>
            <div className="rounded-xl glass-panel p-3 text-center">
              <div className="text-[11px] text-slate-400">Exposed Assets</div>
              <div className="mt-0.5 font-display text-lg font-bold text-rose-300">
                {simResult.affected_buildings_count}B / {simResult.affected_roads_count}R
              </div>
            </div>
          </div>
          <div className="rounded-xl glass-panel p-3 text-[11px] text-slate-300 space-y-1">
            <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
              <Waves className="h-3.5 w-3.5" /> Hydraulic &amp; Underground Scope Notice
            </div>
            <p className="text-slate-400 leading-snug">
              {terrainIntel?.underground_infrastructure_note ||
                'OSM open storm drains are mapped; enclosed municipal sewer CAD pipelines require external utility credentials.'}
            </p>
          </div>
        </div>
      </div>

      {/* 3D Terrain Intelligence & Cross-Section Elevation Profile */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl glass-panel p-4 lg:col-span-7 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Mountain className="h-4 w-4" /> 3D Terrain Intelligence &amp; Elevation Cross-Section (Copernicus DEM)
            </h3>
            {terrainProfile && <DataStatusBadge status={terrainProfile.data_status} source="Open-Meteo DEM" />}
          </div>
          {terrainIntel && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-navy-950/75 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-400">Highest Ridge</div>
                <div className="font-bold text-emerald-300">{terrainIntel.ridge_zone}</div>
                <div className="text-[11px] text-white">{terrainIntel.ridge_elevation_m} m</div>
              </div>
              <div className="rounded-xl bg-navy-950/75 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-400">Lowest Basin</div>
                <div className="font-bold text-rose-300">{terrainIntel.lowest_basin_zone}</div>
                <div className="text-[11px] text-white">{terrainIntel.lowest_elevation_m} m</div>
              </div>
              <div className="rounded-xl bg-navy-950/75 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-400">Elevation Relief</div>
                <div className="font-bold text-cyan-300">{terrainIntel.relief_m} m</div>
                <div className="text-[10px] text-slate-400">Ridge → Valley drop</div>
              </div>
              <div className="rounded-xl bg-navy-950/75 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-400">Mean Terrain Slope</div>
                <div className="font-bold text-violet-300">{terrainIntel.mean_slope_deg}°</div>
                <div className="text-[10px] text-slate-400">Runoff gradient</div>
              </div>
            </div>
          )}

          <div className="h-48 pt-1">
            {terrainProfile?.profile?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={terrainProfile.profile}>
                  <defs>
                    <linearGradient id="demGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="#0f172a" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="distance_km" tickFormatter={(v) => `${v}km`} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis domain={['auto', 'auto']} tickFormatter={(v) => `${v}m`} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }}
                    formatter={(val: any, name: any) => [name === 'elevation_m' ? `${val} m` : `${val}°`, name === 'elevation_m' ? 'Elevation' : 'Slope']}
                  />
                  <Area type="monotone" dataKey="elevation_m" stroke="#22d3ee" strokeWidth={2} fill="url(#demGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Loading Copernicus DEM transect...
              </div>
            )}
          </div>
          <p className="text-[10px] text-slate-400">
            Transect profile sampled from Ridge (`{terrainIntel?.ridge_zone || 'Majestic'}`) downslope toward valley drainage (`{terrainIntel?.lowest_basin_zone || 'Bellandur'}`).
          </p>
        </div>

        {/* Critical Infrastructure Directory (Hospitals, Schools, Bridges, Shelters) */}
        <div className="rounded-2xl glass-panel p-4 lg:col-span-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Critical Infrastructure ({infraList.length})
            </h3>
            <div className="flex flex-wrap gap-1 text-[10px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'hospital', label: 'Hospitals' },
                  { id: 'school', label: 'Schools' },
                  { id: 'bridge', label: 'Bridges' },
                  { id: 'shelter', label: 'Shelters' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInfraFilter(t.id)}
                  className={`rounded-lg px-2 py-0.5 font-semibold ${
                    infraFilter === t.id ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40' : 'bg-navy-950 text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
            {infraList.slice(0, 30).map((item) => (
              <div
                key={item.osm_id}
                className="flex items-center justify-between rounded-xl bg-navy-950/70 px-3 py-2 border border-slate-800"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {item.category === 'hospital' || item.category === 'clinic' ? (
                    <Hospital className="h-3.5 w-3.5 shrink-0 text-pink-400" />
                  ) : item.category === 'school' ? (
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  ) : item.category === 'shelter' ? (
                    <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                  )}
                  <div className="truncate">
                    <div className="text-slate-200 font-medium truncate">{item.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {item.category} • {item.nearest_zone}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                    item.risk_level === 'HIGH'
                      ? 'bg-rose-500/20 text-rose-300'
                      : item.risk_level === 'MEDIUM'
                      ? 'bg-orange-500/20 text-orange-300'
                      : item.risk_level === 'LOW'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-600/25 text-slate-300'
                  }`}
                >
                  {item.risk_level}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Potentially Impacted Roads & Buildings */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300 mb-2">
            Potentially Affected Roads ({simResult.affected_roads.length})
          </h3>
          <div className="max-h-52 overflow-y-auto space-y-1.5 text-xs">
            {simResult.affected_roads.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">0 roads exposed under current scenario.</div>
            ) : (
              simResult.affected_roads.map((r: any) => (
                <div key={r.osm_id} className="flex items-center justify-between rounded-xl bg-navy-950/70 px-3 py-2 border border-slate-800">
                  <span className="text-slate-200">{r.name}</span>
                  <span className="text-rose-300 font-semibold">
                    {r.estimated_water_depth_m}m • {r.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
            Potentially Affected Buildings ({simResult.affected_buildings.length})
          </h3>
          <div className="max-h-52 overflow-y-auto space-y-1.5 text-xs">
            {simResult.affected_buildings.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">0 buildings exposed under current scenario.</div>
            ) : (
              simResult.affected_buildings.slice(0, 20).map((b: any) => (
                <div key={b.osm_id} className="flex items-center justify-between rounded-xl bg-navy-950/70 px-3 py-2 border border-slate-800">
                  <span className="text-slate-200">
                    {b.name} <span className="text-slate-400">({b.building_type})</span>
                  </span>
                  <span className="text-amber-300 font-semibold">{b.estimated_water_depth_m}m</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SatelliteImageryPage: React.FC<{ city: string }> = ({ city }) => {
  const [scenes, setScenes] = useState<SatelliteScene[]>([]);
  const [availabilityMsg, setAvailabilityMsg] = useState('');
  const [beforeId, setBeforeId] = useState('');
  const [afterId, setAfterId] = useState('');
  const [threshold, setThreshold] = useState(0.18);
  const [changeRes, setChangeRes] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Interactive Scene Inspector Modal state
  const [openedScene, setOpenedScene] = useState<SatelliteScene | null>(null);
  const [modalZoom, setModalZoom] = useState<number>(1);
  const [modalCompare, setModalCompare] = useState(false);

  useEffect(() => {
    setChangeRes(null);
    api.satelliteScenes(city, 10).then((res) => {
      const list: SatelliteScene[] = res.scenes || [];
      setScenes(list);
      setAvailabilityMsg(res.availability_message || '');
      if (list.length >= 2) {
        setAfterId(list[0].scene_id);
        setBeforeId(list[list.length - 1].scene_id);
      } else if (list.length === 1) {
        setAfterId(list[0].scene_id);
        setBeforeId(list[0].scene_id);
      }
    });
  }, [city]);

  const handleCompare = async () => {
    if (!beforeId || !afterId) return;
    setLoading(true);
    try {
      const res = await api.changeDetection({
        city,
        before_scene_id: beforeId,
        after_scene_id: afterId,
        threshold,
      });
      setChangeRes(res);
    } finally {
      setLoading(false);
    }
  };

  const beforeSceneObj = scenes.find((s) => s.scene_id === beforeId) || scenes[scenes.length - 1];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Satellite className="h-5 w-5 text-cyan-400" /> Satellite Imagery & Change Detection — {city}
          </h2>
          <p className="text-xs text-slate-400">{availabilityMsg}</p>
        </div>
        <span className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          Click any satellite image below to inspect full resolution &amp; compare before/after scenes.
        </span>
      </div>

      {/* Before / After Comparison Controls */}
      <div className="rounded-2xl glass-panel p-4 grid grid-cols-1 gap-3 md:grid-cols-4 items-end">
        <div>
          <label className="text-xs text-slate-300">Before Scene (Baseline)</label>
          <select
            value={beforeId}
            onChange={(e) => setBeforeId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
          >
            {scenes.map((s) => (
              <option key={s.scene_id} value={s.scene_id}>
                {s.sensor} — {new Date(s.captured_at).toLocaleDateString()} ({s.scene_id.slice(0, 18)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-300">After Scene (Latest)</label>
          <select
            value={afterId}
            onChange={(e) => setAfterId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
          >
            {scenes.map((s) => (
              <option key={s.scene_id} value={s.scene_id}>
                {s.sensor} — {new Date(s.captured_at).toLocaleDateString()} ({s.scene_id.slice(0, 18)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-300 flex justify-between">
            <span>Water Index Threshold</span>
            <span className="text-cyan-300 font-bold">{threshold}</span>
          </label>
          <input
            type="range"
            min={0.05}
            max={0.45}
            step={0.02}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="mt-2 w-full accent-cyan-400"
          />
        </div>
        <button
          onClick={handleCompare}
          disabled={loading || scenes.length === 0}
          className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-2.5 text-xs font-semibold text-white hover:opacity-95 transition disabled:opacity-50"
        >
          {loading ? 'Analyzing Scenes...' : 'Run Change Detection'}
        </button>
      </div>

      {/* Change Detection Result */}
      {changeRes && (
        <div className="rounded-2xl glass-panel p-4 space-y-3 border-cyan-400/35">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-cyan-300">Water-Extent Change Detection Report</h3>
            <DataStatusBadge status={changeRes.data_status} source={changeRes.method} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-navy-950/75 p-3 border border-slate-800">
              <div className="text-xs text-slate-400">Permanent Water Masked</div>
              <div className="mt-1 font-display text-2xl font-bold text-blue-300">{changeRes.permanent_water_km2} km²</div>
            </div>
            <div className="rounded-xl bg-navy-950/75 p-3 border border-slate-800">
              <div className="text-xs text-slate-400">Newly Detected Water Gain</div>
              <div className="mt-1 font-display text-2xl font-bold text-rose-300">{changeRes.water_gain_km2} km²</div>
            </div>
            <div className="rounded-xl bg-navy-950/75 p-3 border border-slate-800">
              <div className="text-xs text-slate-400">Method</div>
              <div className="mt-1 text-xs font-medium text-slate-200">{changeRes.method}</div>
            </div>
          </div>
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            {changeRes.disclaimer}
          </p>
        </div>
      )}

      {/* Scene Cards — Clickable to open Interactive Full-Resolution Viewer */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {scenes.map((sc) => (
          <div key={sc.scene_id} className="rounded-2xl glass-panel glass-panel-hover p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-300">{sc.sensor}</span>
              <DataStatusBadge status={sc.data_status} source={sc.provider} />
            </div>
            <div
              onClick={() => {
                setOpenedScene(sc);
                setModalZoom(1);
                setModalCompare(false);
              }}
              title="Click to inspect full satellite image"
              className="group relative h-40 cursor-zoom-in overflow-hidden rounded-xl border border-slate-800 bg-navy-950"
            >
              {sc.thumbnail_url ? (
                <>
                  <img
                    src={sc.thumbnail_url}
                    alt={sc.scene_id}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover:opacity-100 transition">
                    <span className="flex items-center gap-1.5 rounded-xl bg-navy-950/90 px-3 py-1.5 text-xs font-semibold text-cyan-200 border border-cyan-400/40">
                      <Maximize2 className="h-3.5 w-3.5" /> Open Full Scene
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-slate-400">
                  <Satellite className="h-6 w-6 text-cyan-400/60" />
                  <span>Click to inspect scene metadata</span>
                </div>
              )}
            </div>
            <div className="text-[11px] text-slate-300 space-y-1">
              <div className="font-mono text-[10px] text-slate-400 truncate">{sc.scene_id}</div>
              <div>
                <strong>Captured:</strong> {new Date(sc.captured_at).toLocaleString()}
              </div>
              <div>
                <strong>Processed:</strong> {sc.processed_at ? new Date(sc.processed_at).toLocaleString() : 'N/A'}
              </div>
              <div>
                <strong>Available:</strong> {sc.available_at ? new Date(sc.available_at).toLocaleString() : 'N/A'}
              </div>
              <div>
                <strong>Cloud Cover:</strong> {sc.cloud_cover_pct !== null ? `${sc.cloud_cover_pct}%` : 'N/A (SAR / Product)'}
              </div>
              <p className="text-slate-400">{sc.note}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Full-Resolution Satellite Scene Lightbox Modal */}
      {openedScene && (
        <div
          onClick={() => setOpenedScene(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl rounded-2xl border border-cyan-400/40 bg-navy-950 p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Satellite className="h-5 w-5 text-cyan-400" />
                  <h3 className="font-display text-base font-bold text-white">{openedScene.sensor}</h3>
                  <DataStatusBadge status={openedScene.data_status} source={openedScene.provider} />
                </div>
                <div className="font-mono text-[11px] text-slate-400 mt-0.5">{openedScene.scene_id}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalCompare((v) => !v)}
                  className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                    modalCompare ? 'bg-violet-500/30 text-violet-200 border border-violet-400/40' : 'bg-white/5 text-slate-300'
                  }`}
                >
                  <Columns className="h-3.5 w-3.5" /> Side-by-Side Before/After
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.min(2.6, Number((z + 0.4).toFixed(1))))}
                  className="rounded-lg bg-white/5 p-1.5 text-cyan-300 hover:bg-cyan-500/20"
                  title="Zoom In"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.max(1, Number((z - 0.4).toFixed(1))))}
                  className="rounded-lg bg-white/5 p-1.5 text-cyan-300 hover:bg-cyan-500/20"
                  title="Zoom Out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpenedScene(null)}
                  className="rounded-lg bg-white/5 p-1.5 text-slate-300 hover:text-white"
                  title="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {modalCompare && beforeSceneObj ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-800 bg-black/50 p-2 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-300">
                    BEFORE Baseline ({new Date(beforeSceneObj.captured_at).toLocaleDateString()})
                  </div>
                  <div className="h-72 overflow-auto rounded-lg bg-navy-950 flex items-center justify-center">
                    {beforeSceneObj.thumbnail_url ? (
                      <img
                        src={beforeSceneObj.thumbnail_url}
                        alt={beforeSceneObj.scene_id}
                        style={{ transform: `scale(${modalZoom})` }}
                        className="max-h-full object-contain transition-transform"
                      />
                    ) : (
                      <span className="text-xs text-slate-500">No raster thumbnail preview for baseline pass</span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-500/35 bg-black/50 p-2 space-y-1">
                  <div className="text-[11px] font-semibold text-cyan-300">
                    SELECTED Scene ({new Date(openedScene.captured_at).toLocaleDateString()})
                  </div>
                  <div className="h-72 overflow-auto rounded-lg bg-navy-950 flex items-center justify-center">
                    {openedScene.thumbnail_url ? (
                      <img
                        src={openedScene.thumbnail_url}
                        alt={openedScene.scene_id}
                        style={{ transform: `scale(${modalZoom})` }}
                        className="max-h-full object-contain transition-transform"
                      />
                    ) : (
                      <span className="text-xs text-slate-500">No raster thumbnail preview for selected pass</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[420px] overflow-auto rounded-xl border border-slate-800 bg-black/60 flex items-center justify-center">
                {openedScene.thumbnail_url ? (
                  <img
                    src={openedScene.thumbnail_url}
                    alt={openedScene.scene_id}
                    style={{ transform: `scale(${modalZoom})` }}
                    className="max-h-full object-contain transition-transform"
                  />
                ) : (
                  <div className="text-center space-y-2 p-6">
                    <Satellite className="mx-auto h-10 w-10 text-cyan-400" />
                    <p className="text-sm text-slate-200">SAR / Granule Metadata Only — Quicklook preview unavailable from provider</p>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-white/5 p-2.5">
                <div className="text-[10px] text-slate-400">Image Capture Time</div>
                <div className="font-semibold text-white">{new Date(openedScene.captured_at).toLocaleString()}</div>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <div className="text-[10px] text-slate-400">Processing Time</div>
                <div className="font-semibold text-white">
                  {openedScene.processed_at ? new Date(openedScene.processed_at).toLocaleString() : 'N/A'}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <div className="text-[10px] text-slate-400">Cloud Cover</div>
                <div className="font-semibold text-cyan-300">
                  {openedScene.cloud_cover_pct !== null ? `${openedScene.cloud_cover_pct}%` : 'N/A (Radar)'}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <div className="text-[10px] text-slate-400">Bounding Box</div>
                <div className="font-mono text-[10px] text-slate-200 truncate">{openedScene.bbox?.join(', ')}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBeforeId(openedScene.scene_id);
                    setOpenedScene(null);
                  }}
                  className="rounded-xl border border-slate-700 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  Use as Before Baseline
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAfterId(openedScene.scene_id);
                    setOpenedScene(null);
                  }}
                  className="rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                >
                  Use as After Comparison
                </button>
              </div>
              <span className="text-[11px] text-amber-200">{openedScene.note}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
