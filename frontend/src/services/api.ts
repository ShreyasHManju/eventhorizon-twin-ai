import type {
  AlertItem,
  CityInfo,
  DigitalTwinData,
  OverviewPayload,
  PredictionData,
  RiskAssessmentData,
  RoutePlanData,
  RuntimeSettings,
  SimulationData,
  TimeMachineComparison,
  TimeMachineResult,
  WeatherData,
} from '../types';

const API_BASE = '';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    if (res.status >= 500 && !text.trim()) {
      throw new Error(
        `Backend API unreachable (HTTP ${res.status} via proxy). Ensure FastAPI (uvicorn) is running on 127.0.0.1:8000 and click Refresh.`
      );
    }
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => fetchJson<any>('/api/health'),
  cities: (q?: string) =>
    fetchJson<{ cities: CityInfo[] }>(`/api/cities${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  overview: (city: string, refresh = false, rainfallOverrideMm?: number) => {
    const params = new URLSearchParams({ city, refresh: String(refresh) });
    if (rainfallOverrideMm !== undefined) params.set('rainfall_override_mm', String(rainfallOverrideMm));
    return fetchJson<OverviewPayload>(`/api/dashboard/overview?${params.toString()}`);
  },
  weatherCurrent: (city: string, refresh = false) =>
    fetchJson<WeatherData>(`/api/weather/current?city=${encodeURIComponent(city)}&refresh=${refresh}`),
  weatherHistorical: (city: string, days = 30) =>
    fetchJson<any>(`/api/weather/historical?city=${encodeURIComponent(city)}&days=${days}`),
  predict: (payload: any) =>
    fetchJson<PredictionData>('/api/predict', { method: 'POST', body: JSON.stringify(payload) }),
  predictionHistory: (city: string) =>
    fetchJson<any>(`/api/predict/history?city=${encodeURIComponent(city)}`),
  twinSnapshot: (city: string, rainfallOverrideMm?: number) => {
    const params = new URLSearchParams({ city });
    if (rainfallOverrideMm !== undefined) params.set('rainfall_override_mm', String(rainfallOverrideMm));
    return fetchJson<DigitalTwinData>(`/api/twin/snapshot?${params.toString()}`);
  },
  simulate: (payload: {
    city: string;
    rainfall_mm: number;
    duration_hours: number;
    drainage_efficiency: number;
    water_level_offset_m?: number;
  }) => fetchJson<SimulationData>('/api/twin/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  terrainProfile: (city: string, startLat?: number, startLon?: number, endLat?: number, endLon?: number) => {
    const params = new URLSearchParams({ city });
    if (startLat !== undefined && startLon !== undefined && endLat !== undefined && endLon !== undefined) {
      params.set('start_lat', String(startLat));
      params.set('start_lon', String(startLon));
      params.set('end_lat', String(endLat));
      params.set('end_lon', String(endLon));
    }
    return fetchJson<any>(`/api/twin/terrain-profile?${params.toString()}`);
  },
  satelliteScenes: (city: string, limit = 8) =>
    fetchJson<any>(`/api/satellite/scenes?city=${encodeURIComponent(city)}&limit=${limit}`),
  changeDetection: (payload: { city: string; before_scene_id: string; after_scene_id: string; threshold: number }) =>
    fetchJson<any>('/api/satellite/change-detection', { method: 'POST', body: JSON.stringify(payload) }),
  riskAssessment: (city: string, rainfallOverrideMm?: number) => {
    const params = new URLSearchParams({ city });
    if (rainfallOverrideMm !== undefined) params.set('rainfall_override_mm', String(rainfallOverrideMm));
    return fetchJson<RiskAssessmentData>(`/api/risk/assessment?${params.toString()}`);
  },
  planRoute: (payload: {
    city: string;
    start_name?: string;
    end_name?: string;
    start_lat?: number;
    start_lon?: number;
    end_lat?: number;
    end_lon?: number;
    mode?: 'find_route' | 'safest' | 'nearest_hospital' | 'safe_shelter';
    avoid_hazard_threshold?: number;
  }) => fetchJson<RoutePlanData>('/api/routes/plan', { method: 'POST', body: JSON.stringify(payload) }),
  geocode: (q: string, city: string) =>
    fetchJson<any>(`/api/geocode?q=${encodeURIComponent(q)}&city=${encodeURIComponent(city)}`),
  emergencyFacilities: (city: string) =>
    fetchJson<any>(`/api/emergency/facilities?city=${encodeURIComponent(city)}`),
  sourcesStatus: () => fetchJson<any>('/api/sources/status'),
  alerts: (city: string) => fetchJson<{ city: string; alerts: AlertItem[] }>(`/api/alerts?city=${encodeURIComponent(city)}`),
  ackAlert: (alertId: number) => fetchJson<any>(`/api/alerts/${alertId}/ack`, { method: 'POST' }),
  getSettings: () => fetchJson<RuntimeSettings>('/api/settings'),
  updateSettings: (payload: RuntimeSettings) =>
    fetchJson<{ status: string; settings: RuntimeSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  timeMachineScenarios: () => fetchJson<{ scenarios: any[] }>('/api/time-machine/scenarios'),
  timeMachineSimulate: (payload: {
    city: string;
    scenario_id: string;
    rainfall_intensity_mm_hr?: number;
    drainage_efficiency?: number;
  }) =>
    fetchJson<TimeMachineResult>('/api/time-machine/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  timeMachineCompare: (payload: {
    city: string;
    scenario_a_id: string;
    scenario_b_id: string;
    intensity_a?: number;
    intensity_b?: number;
    drainage_a?: number;
    drainage_b?: number;
  }) =>
    fetchJson<TimeMachineComparison>('/api/time-machine/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
