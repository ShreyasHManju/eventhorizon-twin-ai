import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Clock,
  GitCompare,
  Landmark,
  Pause,
  Play,
  RotateCcw,
  Route,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type {
  DigitalTwinData,
  RoutePlanData,
  TimeMachineComparison,
  TimeMachineResult,
} from '../types';
import { CesiumTwinMap } from '../components/CesiumTwinMap';
import { DataStatusBadge } from '../components/DataStatusBadge';

interface DisasterTimeMachinePageProps {
  city: string;
  baseTwin: DigitalTwinData;
  routePreview: RoutePlanData;
  activeLayers: string[];
  onToggleLayer: (l: string) => void;
}

export const DisasterTimeMachinePage: React.FC<DisasterTimeMachinePageProps> = ({
  city,
  baseTwin,
  routePreview,
  activeLayers,
  onToggleLayer,
}) => {
  const [scenarios, setScenarios] = useState<any[]>([]);
  const [scenarioId, setScenarioId] = useState('heavy_cloudburst');
  const [intensity, setIntensity] = useState(24);
  const [drainage, setDrainage] = useState(0.45);
  const [stageIdx, setStageIdx] = useState(0); // 0=1h, 1=3h, 2=6h, 3=12h
  const [isPlaying, setIsPlaying] = useState(false);
  const [compareMode, setCompareMode] = useState(false);

  const [scenarioBId, setScenarioBId] = useState('extreme_deluge');
  const [tmResult, setTmResult] = useState<TimeMachineResult | null>(null);
  const [cmpResult, setCmpResult] = useState<TimeMachineComparison | null>(null);
  const [loading, setLoading] = useState(false);

  // Load scenario presets once
  useEffect(() => {
    api
      .timeMachineScenarios()
      .then((res) => setScenarios(res.scenarios || []))
      .catch(() => {});
  }, []);

  // Run backend simulation whenever city/scenario/sliders change
  const runSimulation = async (sid = scenarioId, intVal = intensity, drainVal = drainage) => {
    setLoading(true);
    try {
      const res = await api.timeMachineSimulate({
        city,
        scenario_id: sid,
        rainfall_intensity_mm_hr: intVal,
        drainage_efficiency: drainVal,
      });
      setTmResult(res);
    } finally {
      setLoading(false);
    }
  };

  const runComparison = async (sidA = scenarioId, sidB = scenarioBId) => {
    setLoading(true);
    try {
      const res = await api.timeMachineCompare({
        city,
        scenario_a_id: sidA,
        scenario_b_id: sidB,
        intensity_a: intensity,
        drainage_a: drainage,
      });
      setCmpResult(res);
      setTmResult(res.scenario_a);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (compareMode) {
      runComparison(scenarioId, scenarioBId);
    } else {
      runSimulation(scenarioId, intensity, drainage);
    }
  }, [city]);

  // Playback loop advancing 1h -> 3h -> 6h -> 12h
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStageIdx((prev) => {
        if (prev >= 3) {
          setIsPlaying(false);
          return 3;
        }
        return prev + 1;
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const handlePresetSelect = (newId: string) => {
    setScenarioId(newId);
    const found = scenarios.find((s) => s.id === newId);
    const nextInt = found ? found.rainfall_intensity_mm_hr : intensity;
    const nextDrain = found ? found.drainage_efficiency : drainage;
    if (found) {
      setIntensity(nextInt);
      setDrainage(nextDrain);
    }
    if (compareMode) {
      runComparison(newId, scenarioBId);
    } else {
      runSimulation(newId, nextInt, nextDrain);
    }
  };

  const handleReset = () => {
    setIsPlaying(false);
    setStageIdx(0);
    runSimulation(scenarioId, intensity, drainage);
  };

  const handleToggleCompare = () => {
    const next = !compareMode;
    setCompareMode(next);
    if (next) {
      runComparison(scenarioId, scenarioBId);
    }
  };

  const activeStage = tmResult?.stages?.[stageIdx] || null;
  const activeStageB = cmpResult?.scenario_b?.stages?.[stageIdx] || null;

  // Build Twin payload synchronized to current Time Machine stage
  const stageTwinA: DigitalTwinData | null = useMemo(() => {
    if (!activeStage) return baseTwin;
    return {
      ...baseTwin,
      risk_zones: activeStage.risk_assessment.zones,
      simulation: activeStage.simulation,
    };
  }, [baseTwin, activeStage]);

  const stageTwinB: DigitalTwinData | null = useMemo(() => {
    if (!activeStageB) return null;
    return {
      ...baseTwin,
      risk_zones: activeStageB.risk_assessment.zones,
      simulation: activeStageB.simulation,
    };
  }, [baseTwin, activeStageB]);

  const chartSeries = useMemo(() => {
    if (!tmResult) return [];
    return tmResult.stages.map((s, idx) => ({
      horizon: s.label,
      riskScore: s.overall_risk_score,
      upper: s.risk_score_range[1],
      lower: s.risk_score_range[0],
      bandHeight: Number((s.risk_score_range[1] - s.risk_score_range[0]).toFixed(1)),
      rainMm: s.cumulative_rainfall_mm,
      scenarioBScore: cmpResult?.scenario_b?.stages?.[idx]?.overall_risk_score ?? null,
    }));
  }, [tmResult, cmpResult]);

  return (
    <div className="space-y-4">
      {/* Header Banner Distinguishing Observed Baseline vs AI What-If Prediction */}
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3 border-violet-400/35">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Clock className="h-5 w-5 text-violet-400" /> Disaster Time Machine — AI What-If Future Simulator ({city})
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Model: <span className="text-cyan-300">{tmResult?.model_name || 'XGBoost'}</span> • Observed Baseline:{' '}
            <span className="text-emerald-300">
              {tmResult?.observed_baseline.observed_rainfall_24h_mm ?? 0} mm (24h)
            </span>{' '}
            • Generated: {tmResult ? new Date(tmResult.generated_at).toLocaleString() : 'Initializing...'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tmResult && (
            <DataStatusBadge
              status={tmResult.observed_baseline.data_status}
              source={tmResult.observed_baseline.data_source}
            />
          )}
          <span className="rounded-full border border-violet-400/45 bg-violet-500/20 px-3 py-0.5 text-[11px] font-semibold text-violet-200">
            AI WHAT-IF SIMULATION (ILLUSTRATIVE)
          </span>
        </div>
      </div>

      {/* Controls: Scenario Selector, Rainfall Intensity, Drainage, Play/Pause/Reset/Compare */}
      <div className="rounded-2xl glass-panel p-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-end">
          <div className="lg:col-span-3">
            <label className="text-xs font-medium text-slate-300">Scenario A (Primary)</label>
            <select
              value={scenarioId}
              onChange={(e) => handlePresetSelect(e.target.value)}
              className="mt-1 w-full rounded-xl border border-cyan-500/30 bg-navy-950 px-3 py-2 text-xs text-white"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.rainfall_intensity_mm_hr} mm/h)
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Rainfall Intensity</span>
              <span className="font-bold text-cyan-300">{intensity} mm/h</span>
            </label>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              onMouseUp={() => (compareMode ? runComparison() : runSimulation())}
              onTouchEnd={() => (compareMode ? runComparison() : runSimulation())}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="text-xs text-slate-300 flex justify-between">
              <span>Drainage Capacity</span>
              <span className="font-bold text-violet-300">{Math.round(drainage * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.15}
              max={0.95}
              step={0.05}
              value={drainage}
              onChange={(e) => setDrainage(Number(e.target.value))}
              onMouseUp={() => (compareMode ? runComparison() : runSimulation())}
              onTouchEnd={() => (compareMode ? runComparison() : runSimulation())}
              className="mt-2 w-full accent-violet-400"
            />
          </div>

          <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
            <button
              onClick={() => (compareMode ? runComparison() : runSimulation())}
              disabled={loading}
              className="rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 transition"
            >
              <Sparkles className="inline h-3.5 w-3.5 mr-1" />
              {loading ? 'Simulating...' : 'Apply'}
            </button>

            <button
              onClick={() => {
                if (stageIdx >= 3) setStageIdx(0);
                setIsPlaying(true);
              }}
              disabled={isPlaying}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> Play
            </button>

            <button
              onClick={() => setIsPlaying(false)}
              disabled={!isPlaying}
              className="flex items-center gap-1 rounded-xl border border-slate-600 bg-navy-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
            >
              <Pause className="h-3.5 w-3.5" /> Pause
            </button>

            <button
              onClick={handleReset}
              className="flex items-center gap-1 rounded-xl border border-slate-600 bg-navy-950 px-3 py-2 text-xs text-slate-200 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>

            <button
              onClick={handleToggleCompare}
              className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                compareMode
                  ? 'bg-violet-600 text-white shadow-[0_0_16px_rgba(139,92,246,0.5)]'
                  : 'border border-violet-400/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" /> Compare Scenario
            </button>
          </div>
        </div>

        {/* Future Timeline Selector (+1h, +3h, +6h, +12h) */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(tmResult?.stages || []).map((st, idx) => {
            const active = stageIdx === idx;
            return (
              <button
                key={st.horizon_hours}
                onClick={() => {
                  setIsPlaying(false);
                  setStageIdx(idx);
                }}
                className={`rounded-xl p-3 text-left transition border ${
                  active
                    ? 'nav-active-pill text-white'
                    : 'border-slate-700/70 bg-navy-950/70 text-slate-300 hover:border-cyan-400/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-cyan-300">{st.label} Future</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      st.overall_risk_level === 'HIGH'
                        ? 'bg-rose-500/25 text-rose-300'
                        : st.overall_risk_level === 'MEDIUM'
                        ? 'bg-amber-500/25 text-amber-300'
                        : 'bg-emerald-500/25 text-emerald-300'
                    }`}
                  >
                    {st.overall_risk_score}/100 {st.overall_risk_level}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Rain: {st.cumulative_rainfall_mm} mm • ±{st.uncertainty_plus_minus} pts
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  {new Date(st.target_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} UTC+local
                </div>
              </button>
            );
          })}
        </div>

        {/* Optional Scenario B Selector when Compare Mode is active */}
        {compareMode && (
          <div className="rounded-xl border border-violet-400/35 bg-violet-950/25 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-violet-300">Scenario B (Comparison):</span>
              <select
                value={scenarioBId}
                onChange={(e) => {
                  setScenarioBId(e.target.value);
                  runComparison(scenarioId, e.target.value);
                }}
                className="rounded-xl border border-violet-400/40 bg-navy-950 px-3 py-1.5 text-xs text-white"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.rainfall_intensity_mm_hr} mm/h)
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs text-slate-300">
              Synchronized side-by-side 3D comparison at <strong className="text-cyan-300">{activeStage?.label}</strong>
            </span>
          </div>
        )}

        {tmResult?.prediction_disclaimer && (
          <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>{tmResult.prediction_disclaimer}</span>
          </p>
        )}
      </div>

      {/* Interactive 3D Bengaluru Map(s): Single Full View or Side-by-Side Comparison */}
      {compareMode && cmpResult && stageTwinB && activeStage && activeStageB ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl glass-panel px-3 py-2 text-xs">
              <span className="font-bold text-cyan-300">
                Scenario A: {cmpResult.scenario_a.scenario_label} ({activeStage.label})
              </span>
              <span className="font-semibold text-white">
                Risk {activeStage.overall_risk_score}/100 (±{activeStage.uncertainty_plus_minus}) •{' '}
                {activeStage.simulation.affected_area_km2} km²
              </span>
            </div>
            <CesiumTwinMap
              twin={stageTwinA}
              risk={activeStage.risk_assessment}
              importantLocations={activeStage.important_locations}
              activeLayers={activeLayers}
              onToggleLayer={onToggleLayer}
              simulationRainfall={activeStage.cumulative_rainfall_mm}
              onSimulationRainfallChange={() => {}}
              heightClass="h-[390px]"
              showFloatingSimulationBar={false}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl glass-panel px-3 py-2 text-xs border-violet-400/40">
              <span className="font-bold text-violet-300">
                Scenario B: {cmpResult.scenario_b.scenario_label} ({activeStageB.label})
              </span>
              <span className="font-semibold text-white">
                Risk {activeStageB.overall_risk_score}/100 (±{activeStageB.uncertainty_plus_minus}) •{' '}
                {activeStageB.simulation.affected_area_km2} km²
              </span>
            </div>
            <CesiumTwinMap
              twin={stageTwinB}
              risk={activeStageB.risk_assessment}
              importantLocations={activeStageB.important_locations}
              activeLayers={activeLayers}
              onToggleLayer={onToggleLayer}
              simulationRainfall={activeStageB.cumulative_rainfall_mm}
              onSimulationRainfallChange={() => {}}
              heightClass="h-[390px]"
              showFloatingSimulationBar={false}
            />
          </div>
        </div>
      ) : (
        <CesiumTwinMap
          twin={stageTwinA}
          risk={activeStage?.risk_assessment || null}
          routePreview={routePreview}
          importantLocations={activeStage?.important_locations || []}
          activeLayers={activeLayers}
          onToggleLayer={onToggleLayer}
          simulationRainfall={activeStage?.cumulative_rainfall_mm ?? intensity}
          onSimulationRainfallChange={() => {}}
          heightClass="h-[440px]"
          showFloatingSimulationBar={false}
        />
      )}

      {/* Horizon Risk + Uncertainty Chart & Asset Impact Breakdown */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Risk & Uncertainty Band Chart */}
        <div className="rounded-2xl glass-panel p-4 xl:col-span-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Predicted Risk Trajectory &amp; Horizon Uncertainty Band
            </h3>
            {activeStage && (
              <span className="text-xs text-slate-300">
                {activeStage.label} Range: {activeStage.risk_score_range[0]} – {activeStage.risk_score_range[1]}
              </span>
            )}
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="horizon" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }} />
                <Area type="monotone" dataKey="upper" name="Upper Bound" stroke="none" fill="rgba(56,189,248,0.18)" />
                <Line type="monotone" dataKey="riskScore" name="Scenario A Risk" stroke="#22d3ee" strokeWidth={2.5} dot={{ r: 4 }} />
                {compareMode && (
                  <Line type="monotone" dataKey="scenarioBScore" name="Scenario B Risk" stroke="#a855f7" strokeWidth={2.5} dot={{ r: 4 }} />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Side-by-Side Delta Chart or Cumulative Rain Chart */}
        <div className="rounded-2xl glass-panel p-4 xl:col-span-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300 mb-2">
            {compareMode ? 'Scenario A vs Scenario B — Affected Area (km²)' : 'Cumulative Scenario Rainfall (mm)'}
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              {compareMode && cmpResult ? (
                <BarChart data={cmpResult.horizon_comparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="label" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#a855f7', fontSize: '11px' }} />
                  <Bar dataKey="affected_area_a_km2" name="Scenario A (km²)" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="affected_area_b_km2" name="Scenario B (km²)" fill="#a855f7" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="horizon" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }} />
                  <Bar dataKey="rainMm" name="Cumulative Rain (mm)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Affected Important Locations, Buildings & Roads at Selected Stage */}
      {activeStage && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Important Locations */}
          <div className="rounded-2xl glass-panel p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5 mb-2">
              <Landmark className="h-4 w-4" /> Important Locations ({activeStage.label})
            </h3>
            <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {activeStage.important_locations.map((lm) => (
                <div key={lm.name} className="rounded-xl bg-navy-950/75 px-3 py-2 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-white">{lm.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {lm.category} • {lm.nearest_zone} • Est. depth {lm.estimated_depth_m}m
                    </div>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      lm.exposure_status === 'EXPOSED'
                        ? 'bg-rose-500/25 text-rose-300'
                        : lm.exposure_status === 'WATCH'
                        ? 'bg-amber-500/25 text-amber-300'
                        : 'bg-emerald-500/25 text-emerald-300'
                    }`}
                  >
                    {lm.exposure_status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Potentially Affected Buildings */}
          <div className="rounded-2xl glass-panel p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300 flex items-center gap-1.5 mb-2">
              <Building2 className="h-4 w-4" /> Affected Buildings ({activeStage.simulation.affected_buildings_count})
            </h3>
            <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {activeStage.simulation.affected_buildings.slice(0, 15).map((b: any) => (
                <div key={b.osm_id} className="rounded-xl bg-navy-950/75 px-3 py-2 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-200">{b.name}</span>
                  <span className="text-amber-300 font-semibold">{b.estimated_water_depth_m}m</span>
                </div>
              ))}
              {activeStage.simulation.affected_buildings.length === 0 && (
                <p className="text-slate-400 py-4 text-center">No buildings exceed threshold depth at {activeStage.label}.</p>
              )}
            </div>
          </div>

          {/* Potentially Affected Roads */}
          <div className="rounded-2xl glass-panel p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1.5 mb-2">
              <Route className="h-4 w-4" /> Affected Roads ({activeStage.simulation.affected_roads_count})
            </h3>
            <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {activeStage.simulation.affected_roads.slice(0, 15).map((r: any) => (
                <div key={r.osm_id} className="rounded-xl bg-navy-950/75 px-3 py-2 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-200">{r.name}</span>
                  <span className="text-rose-300 font-semibold">{r.estimated_water_depth_m}m • {r.status}</span>
                </div>
              ))}
              {activeStage.simulation.affected_roads.length === 0 && (
                <p className="text-slate-400 py-4 text-center">All arterial corridors passable at {activeStage.label}.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
