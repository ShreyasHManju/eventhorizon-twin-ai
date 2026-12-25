import React, { useEffect, useState } from 'react';
import { Activity, BrainCircuit, CloudRain, Droplets, Gauge, RefreshCw, Thermometer, Wind } from 'lucide-react';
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
import type { CityInfo, DataSourceItem, PredictionData, WeatherData } from '../types';
import { DataStatusBadge } from '../components/DataStatusBadge';

export const LiveMonitoringPage: React.FC<{
  city: string;
  weather: WeatherData;
  dataSources?: DataSourceItem[];
  onRefresh: () => void;
  isRefreshing: boolean;
}> = ({ city, weather, dataSources = [], onRefresh, isRefreshing }) => {
  const series = (weather.hourly_series || []).map((p) => ({
    time: p.time.slice(11, 16),
    temp: p.temperature_c,
    rain: p.precipitation_mm,
    humidity: p.humidity_pct,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl glass-panel p-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Activity className="h-5 w-5 text-cyan-400" /> Live Environmental Telemetry — {city}
          </h2>
          <p className="text-xs text-slate-400">
            Source: {weather.data_source} • Observed: {new Date(weather.observed_at).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <DataStatusBadge status={weather.data_status} source={weather.data_source} />
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> Pull Latest
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          { label: 'Temperature', val: weather.temperature_c !== null ? `${weather.temperature_c} °C` : 'UNAVAILABLE', sub: `${weather.condition_label}`, icon: Thermometer, color: 'text-amber-300' },
          { label: 'Rainfall (1h)', val: weather.rainfall_1h_mm !== null ? `${weather.rainfall_1h_mm} mm` : 'UNAVAILABLE', sub: `24h: ${weather.rainfall_24h_mm ?? 'N/A'} mm`, icon: CloudRain, color: 'text-cyan-300' },
          { label: 'Rainfall (72h)', val: weather.rainfall_72h_mm !== null ? `${weather.rainfall_72h_mm} mm` : 'UNAVAILABLE', sub: 'Open-Meteo 72h', icon: CloudRain, color: 'text-blue-300' },
          { label: 'Humidity', val: weather.humidity_pct !== null ? `${weather.humidity_pct}%` : 'UNAVAILABLE', sub: `Soil: ${weather.soil_moisture_pct ?? 'N/A'}%`, icon: Droplets, color: 'text-indigo-300' },
          { label: 'Wind & Pressure', val: weather.wind_speed_kmh !== null ? `${weather.wind_speed_kmh} km/h` : 'UNAVAILABLE', sub: `${weather.pressure_hpa ?? 'N/A'} hPa`, icon: Wind, color: 'text-emerald-300' },
          {
            label: 'GloFAS River Flow',
            val: weather.river_discharge_m3s !== undefined && weather.river_discharge_m3s !== null ? `${weather.river_discharge_m3s} m³/s` : 'DATA UNAVAILABLE',
            sub: weather.nasa_gpm_latest?.granule_id ? `NASA GPM: ${weather.nasa_gpm_latest.granule_id.slice(0, 18)}...` : 'No sensor height API',
            icon: Gauge,
            color: 'text-violet-300',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-2xl glass-panel p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{kpi.label}</span>
                <Icon className={`h-4 w-4 ${kpi.color}`} />
              </div>
              <div className="mt-2 font-display text-xl font-bold text-white">{kpi.val}</div>
              <div className="mt-1 text-[11px] text-slate-400">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 mb-3">
            Hourly Precipitation (mm)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }} />
                <Bar dataKey="rain" name="Rainfall (mm)" fill="#22d3ee" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300 mb-3">
            Temperature (°C) &amp; Humidity (%)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#a855f7', fontSize: '11px' }} />
                <Area type="monotone" dataKey="humidity" name="Humidity (%)" stroke="#8b5cf6" fill="rgba(139,92,246,0.2)" />
                <Area type="monotone" dataKey="temp" name="Temp (°C)" stroke="#f59e0b" fill="rgba(245,158,11,0.15)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Data-Source Information Panel */}
      {dataSources.length > 0 && (
        <div className="rounded-2xl glass-panel p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 mb-3">
            Verified External Data-Source Registry &amp; Connection Provenance
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-700/70 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Endpoint</th>
                  <th className="py-2 pr-3">Auth</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Last Success</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {dataSources.map((src) => (
                  <tr key={src.name} className="text-slate-200">
                    <td className="py-2 pr-3 font-medium">{src.name}</td>
                    <td className="py-2 pr-3 text-slate-300">{src.category}</td>
                    <td className="py-2 pr-3 font-mono text-[10px] text-cyan-300 max-w-xs truncate">{src.url}</td>
                    <td className="py-2 pr-3">{src.auth_required ? 'Key/Token' : 'Public'}</td>
                    <td className="py-2 pr-3">
                      <DataStatusBadge status={src.status} source={src.last_error || src.url} />
                    </td>
                    <td className="py-2 text-slate-400">
                      {src.last_success_at ? new Date(src.last_success_at).toLocaleTimeString() : src.last_error || 'Pending'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const AIPredictionPage: React.FC<{
  cityInfo: CityInfo | undefined;
  city: string;
  weather: WeatherData;
  initialPrediction: PredictionData;
  onPredictionCreated: () => void;
}> = ({ cityInfo, city, weather, initialPrediction, onPredictionCreated }) => {
  const zones = cityInfo?.zones || [];
  const [zoneName, setZoneName] = useState(initialPrediction.zone_name || zones[0]?.name || '');
  const [hazardType, setHazardType] = useState<'flood' | 'landslide' | 'forest_fire'>('flood');
  const [rain1h, setRain1h] = useState(weather.rainfall_1h_mm ?? 0);
  const [rain24h, setRain24h] = useState(weather.rainfall_24h_mm ?? 0);
  const [rain72h, setRain72h] = useState(weather.rainfall_72h_mm ?? 0);
  const [humidity, setHumidity] = useState(weather.humidity_pct ?? 60);
  const [period, setPeriod] = useState('Next 24h');
  const [result, setResult] = useState<PredictionData>(initialPrediction);
  const [historyData, setHistoryData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setResult(initialPrediction);
    setZoneName(initialPrediction.zone_name);
    api.predictionHistory(city).then(setHistoryData).catch(() => {});
  }, [city, initialPrediction]);

  const handleRunPrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const pred = await api.predict({
        city,
        zone_name: zoneName,
        hazard_type: hazardType,
        rainfall_1h_mm: rain1h,
        rainfall_24h_mm: rain24h,
        rainfall_72h_mm: rain72h,
        humidity_pct: humidity,
        temperature_c: weather.temperature_c,
        prediction_period: period,
      });
      setResult(pred);
      const hist = await api.predictionHistory(city);
      setHistoryData(hist);
      onPredictionCreated();
    } finally {
      setLoading(false);
    }
  };

  const featData = result.top_contributing_factors.map((f) => ({
    feature: f.feature.replace(/_/g, ' '),
    importance: Math.round(f.importance * 1000) / 10,
  }));

  const evalMetrics = historyData?.model_evaluation?.xgboost_test_metrics || result.model_metrics;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Prediction Control Form */}
        <form onSubmit={handleRunPrediction} className="rounded-2xl glass-panel p-5 space-y-3 xl:col-span-4">
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-violet-400" /> EventHorizon ML Prediction
          </h2>
          <p className="text-xs text-slate-400">
            Configure environmental inputs for {city} to run XGBoost / extensible hazard risk scoring.
          </p>

          <div>
            <label className="text-xs text-slate-300">Micro-Zone / Sector</label>
            <select
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
            >
              {zones.map((z) => (
                <option key={z.name} value={z.name}>
                  {z.name} ({z.elevation_m}m)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-300">Hazard Type</label>
              <select
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value as any)}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
              >
                <option value="flood">Urban Flood (XGBoost)</option>
                <option value="landslide">Landslide (Extensible)</option>
                <option value="forest_fire">Forest Fire (Extensible)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-300">Horizon</label>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-2 text-xs text-white"
              >
                <option value="Next 6h">Next 6h</option>
                <option value="Next 24h">Next 24h</option>
                <option value="Next 72h">Next 72h</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-300">Rainfall 1h (mm)</label>
              <input
                type="number"
                min={0}
                max={500}
                step={0.5}
                value={rain1h}
                onChange={(e) => setRain1h(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-300">Rainfall 24h (mm)</label>
              <input
                type="number"
                min={0}
                max={1200}
                step={1}
                value={rain24h}
                onChange={(e) => setRain24h(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-300">Rainfall 72h (mm)</label>
              <input
                type="number"
                min={0}
                max={2000}
                step={1}
                value={rain72h}
                onChange={(e) => setRain72h(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-300">Humidity (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={humidity}
                onChange={(e) => setHumidity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 via-cyan-500 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(56,189,248,0.35)] hover:opacity-95 transition disabled:opacity-50"
          >
            {loading ? 'Running XGBoost Inference...' : 'Generate AI Risk Prediction'}
          </button>

          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            {result.is_ml_classification_disclaimer}
          </p>
        </form>

        {/* Prediction Result & Feature Importance */}
        <div className="space-y-4 xl:col-span-8">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl glass-panel p-4">
              <div className="text-xs text-slate-400">Predicted Risk Score</div>
              <div className="mt-1 font-display text-4xl font-bold text-white">{result.risk_score}/100</div>
              <div
                className={`mt-1 text-xs font-bold ${
                  result.risk_level === 'HIGH'
                    ? 'text-rose-400'
                    : result.risk_level === 'MEDIUM'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                {result.risk_level} RISK • {result.zone_name}
              </div>
            </div>

            <div className="rounded-2xl glass-panel p-4 md:col-span-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-300">Held-Out Test Evaluation Metrics (300 Test Rows)</span>
                <span className="text-slate-400">{result.model_name}</span>
              </div>
              <div className="mt-3 grid grid-cols-5 gap-2 text-center">
                {[
                  { k: 'MAE', v: evalMetrics?.mae },
                  { k: 'RMSE', v: evalMetrics?.rmse },
                  { k: 'R²', v: evalMetrics?.r2_score },
                  { k: 'Accuracy', v: `${Math.round((evalMetrics?.classification_accuracy || 0) * 1000) / 10}%` },
                  { k: 'Macro F1', v: evalMetrics?.macro_f1 },
                ].map((m) => (
                  <div key={m.k} className="rounded-xl bg-navy-950/80 p-2 border border-slate-700/60">
                    <div className="text-[10px] text-slate-400">{m.k}</div>
                    <div className="mt-0.5 text-sm font-bold text-cyan-200">{m.v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl glass-panel p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300 mb-3">
              Top Model Feature Importances (%)
            </h3>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={featData} layout="vertical" margin={{ left: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis dataKey="feature" type="category" width={140} tick={{ fill: '#cbd5e1', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#070d1f', borderColor: '#22d3ee', fontSize: '11px' }} />
                  <Bar dataKey="importance" name="Gain (%)" fill="#8b5cf6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Prediction History Table */}
      <div className="rounded-2xl glass-panel p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300 mb-3">
          Recent Prediction Audit Log ({city})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700/70 text-slate-400">
              <tr>
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Hazard</th>
                <th className="py-2 pr-3">Score</th>
                <th className="py-2 pr-3">Level</th>
                <th className="py-2 pr-3">Horizon</th>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(historyData?.history || []).slice(0, 8).map((h: any) => (
                <tr key={h.id} className="text-slate-200">
                  <td className="py-2 pr-3">{new Date(h.predicted_at).toLocaleString()}</td>
                  <td className="py-2 pr-3 uppercase">{h.hazard_type}</td>
                  <td className="py-2 pr-3 font-semibold">{h.risk_score}/100</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`font-bold ${
                        h.risk_level === 'HIGH' ? 'text-rose-400' : h.risk_level === 'MEDIUM' ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {h.risk_level}
                    </span>
                  </td>
                  <td className="py-2 pr-3">{h.prediction_period}</td>
                  <td className="py-2 pr-3 text-slate-400">{h.model_name}</td>
                  <td className="py-2">{h.data_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
