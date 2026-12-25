import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building,
  CheckCircle,
  Compass,
  Crosshair,
  Hospital,
  MapPin,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import type { AlertItem, CityInfo, DigitalTwinData, RiskAssessmentData, RiskZone, RoutePlanData, WeatherData } from '../types';
import { CesiumTwinMap } from '../components/CesiumTwinMap';
import { RouteMap2D } from '../components/RouteMap2D';
import { DataStatusBadge } from '../components/DataStatusBadge';

export const RiskAssessmentPage: React.FC<{
  city: string;
  risk: RiskAssessmentData;
  weather: WeatherData;
  twin: DigitalTwinData;
  activeLayers: string[];
  onToggleLayer: (l: string) => void;
  onRefreshLive: () => void;
}> = ({ city, risk, weather, twin, activeLayers, onToggleLayer, onRefreshLive }) => {
  const [filterLevel, setFilterLevel] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [mapView, setMapView] = useState<'2d' | '3d'>('2d');
  const [scenarioMode, setScenarioMode] = useState<'live' | 'hotspots' | 'storm'>('live');
  const [activeRisk, setActiveRisk] = useState<RiskAssessmentData>(risk);
  const [loadingMode, setLoadingMode] = useState(false);
  const [selectedZone, setSelectedZone] = useState<RiskZone | null>(null);

  useEffect(() => {
    if (scenarioMode === 'live') {
      setActiveRisk(risk);
    }
  }, [risk, scenarioMode]);

  const switchScenarioMode = async (mode: 'live' | 'hotspots' | 'storm') => {
    setScenarioMode(mode);
    setSelectedZone(null);
    if (mode === 'live') {
      setActiveRisk(risk);
      return;
    }
    setLoadingMode(true);
    try {
      if (mode === 'storm') {
        const res = await api.riskAssessment(city, 135);
        setActiveRisk(res);
      } else {
        // Compute pure structural flood-prone hotspots from terrain/drainage/lake/historical vulnerability
        const hotspotZones: RiskZone[] = risk.zones.map((z) => {
          const elevV = z.factors.elevation_vulnerability ?? 50;
          const drainD = z.factors.drainage_deficit ?? 50;
          const waterP = z.factors.water_proximity ?? 50;
          const histE = z.factors.historical_exposure ?? 50;
          const structScore = Number((histE * 0.35 + drainD * 0.25 + elevV * 0.22 + waterP * 0.18).toFixed(1));
          const lvl: RiskZone['risk_level'] =
            structScore >= 65 ? 'HIGH' : structScore >= 38 ? 'MEDIUM' : 'LOW';
          return { ...z, risk_score: structScore, risk_level: lvl };
        });
        hotspotZones.sort((a, b) => b.risk_score - a.risk_score);
        const top3 = hotspotZones.slice(0, 3).map((z) => z.risk_score);
        const avgTop = Number((top3.reduce((acc, s) => acc + s, 0) / Math.max(1, top3.length)).toFixed(1));
        const n = Math.max(1, hotspotZones.length);
        setActiveRisk({
          ...risk,
          overall_risk_score: avgTop,
          overall_risk_level: avgTop >= 65 ? 'HIGH' : avgTop >= 38 ? 'MEDIUM' : 'LOW',
          distribution: {
            high_pct: Number(((hotspotZones.filter((z) => z.risk_level === 'HIGH').length / n) * 100).toFixed(1)),
            medium_pct: Number(((hotspotZones.filter((z) => z.risk_level === 'MEDIUM').length / n) * 100).toFixed(1)),
            low_pct: Number(((hotspotZones.filter((z) => z.risk_level === 'LOW').length / n) * 100).toFixed(1)),
          },
          zones: hotspotZones,
        });
      }
    } finally {
      setLoadingMode(false);
    }
  };

  const filteredZones = activeRisk.zones.filter((z) => filterLevel === 'ALL' || z.risk_level === filterLevel);
  const highCount = activeRisk.zones.filter((z) => z.risk_level === 'HIGH').length;
  const medCount = activeRisk.zones.filter((z) => z.risk_level === 'MEDIUM').length;
  const lowCount = activeRisk.zones.filter((z) => z.risk_level === 'LOW').length;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-400" /> City-Wide Risk Assessment — {city} ({activeRisk.zones.length} Zones)
          </h2>
          <p className="text-xs text-slate-400">
            Observed live 24h rain: <strong className="text-cyan-300">{weather.rainfall_24h_mm ?? 'N/A'} mm</strong> •
            Last synced: {new Date(activeRisk.assessed_at).toLocaleTimeString()} •
            Copernicus DEM + Drainage + OSM
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DataStatusBadge
            status={scenarioMode === 'live' ? activeRisk.data_status : 'HISTORICAL DATA'}
            source={
              scenarioMode === 'live'
                ? 'Real-Time Open-Meteo'
                : scenarioMode === 'hotspots'
                ? 'Structural Flood Hotspots'
                : 'What-If 135mm Storm'
            }
          />
          <button
            type="button"
            onClick={onRefreshLive}
            className="rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            <RefreshCw className={`inline h-3.5 w-3.5 mr-1 ${loadingMode ? 'animate-spin' : ''}`} />
            Live Sync
          </button>
          <div className="flex rounded-xl bg-navy-950 p-1 border border-slate-700">
            <button
              type="button"
              onClick={() => setMapView('2d')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${mapView === '2d' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
            >
              2D City Map
            </button>
            <button
              type="button"
              onClick={() => setMapView('3d')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${mapView === '3d' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
            >
              3D Digital Twin
            </button>
          </div>
        </div>
      </div>

      {/* Mode Switcher + Filter Pills */}
      <div className="rounded-2xl glass-panel p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Assessment Lens:</span>
          <button
            type="button"
            onClick={() => switchScenarioMode('live')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              scenarioMode === 'live'
                ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                : 'bg-navy-950/70 border border-slate-700 text-slate-300'
            }`}
          >
            Real-Time Live Weather ({weather.rainfall_24h_mm ?? 0} mm)
          </button>
          <button
            type="button"
            onClick={() => switchScenarioMode('hotspots')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              scenarioMode === 'hotspots'
                ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                : 'bg-navy-950/70 border border-slate-700 text-slate-300'
            }`}
          >
            Flood-Prone Hotspots (Baseline)
          </button>
          <button
            type="button"
            onClick={() => switchScenarioMode('storm')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              scenarioMode === 'storm'
                ? 'bg-rose-500/25 border border-rose-400/50 text-rose-200'
                : 'bg-navy-950/70 border border-slate-700 text-slate-300'
            }`}
          >
            Monsoon Storm Stress (135 mm)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilterLevel(lvl)}
              className={`rounded-xl px-3 py-1 text-xs font-semibold transition ${
                filterLevel === lvl
                  ? 'bg-cyan-500/25 border border-cyan-400/50 text-cyan-200'
                  : 'bg-navy-950/70 border border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {lvl}{' '}
              {lvl === 'HIGH' ? `(${highCount})` : lvl === 'MEDIUM' ? `(${medCount})` : lvl === 'LOW' ? `(${lowCount})` : `(${activeRisk.zones.length})`}
            </button>
          ))}
        </div>
      </div>

      {scenarioMode === 'live' && highCount === 0 && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-[11px] text-cyan-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            Live observed rainfall in {city} is currently <strong>{weather.rainfall_24h_mm ?? 0} mm</strong>, so all {activeRisk.zones.length} sectors report real-time LOW risk.
            Select <strong>Flood-Prone Hotspots</strong> or <strong>Monsoon Storm Stress</strong> to highlight red HIGH-risk basins.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs text-slate-400">Overall Risk Score</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">
            {activeRisk.overall_risk_score !== null ? `${activeRisk.overall_risk_score}/100` : 'N/A'} ({activeRisk.overall_risk_level})
          </div>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs text-slate-400">Estimated Exposed Area</div>
          <div className="mt-1 font-display text-2xl font-bold text-cyan-300">{activeRisk.total_affected_area_km2} km²</div>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs text-slate-400">Potentially Affected Buildings</div>
          <div className="mt-1 font-display text-2xl font-bold text-violet-300">{activeRisk.total_affected_buildings}</div>
        </div>
        <div className="rounded-2xl glass-panel p-4">
          <div className="text-xs text-slate-400">High / Med / Low Sectors</div>
          <div className="mt-1 font-display text-xl font-bold text-white">
            <span className="text-rose-400">{highCount}</span> /{' '}
            <span className="text-orange-400">{medCount}</span> /{' '}
            <span className="text-emerald-400">{lowCount}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-2">
          {mapView === '2d' ? (
            <RouteMap2D
              centerLat={activeRisk.zones[0]?.latitude || 12.9716}
              centerLon={activeRisk.zones[0]?.longitude || 77.5946}
              routeData={null}
              zones={filteredZones}
              facilities={twin.facilities || []}
              heightClass="h-[500px]"
              onSelectZone={setSelectedZone}
            />
          ) : (
            <CesiumTwinMap
              twin={twin}
              risk={activeRisk}
              facilities={twin.facilities || []}
              activeLayers={activeLayers}
              onToggleLayer={onToggleLayer}
              simulationRainfall={scenarioMode === 'storm' ? 135 : weather.rainfall_24h_mm || 0}
              onSimulationRainfallChange={() => {}}
              heightClass="h-[500px]"
              showFloatingSimulationBar={false}
            />
          )}
          {selectedZone && (
            <div className="rounded-xl border border-cyan-400/40 bg-navy-950/90 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-white">{selectedZone.zone_name}</strong> —{' '}
                <span className={selectedZone.risk_level === 'HIGH' ? 'text-rose-400 font-bold' : selectedZone.risk_level === 'MEDIUM' ? 'text-orange-400 font-bold' : 'text-emerald-400 font-bold'}>
                  {selectedZone.risk_level} ({selectedZone.risk_score}/100)
                </span>
                <div className="text-[11px] text-slate-400">
                  Coords: {selectedZone.latitude}, {selectedZone.longitude} • DEM Elevation: {selectedZone.elevation_m} m
                </div>
              </div>
              <button type="button" onClick={() => setSelectedZone(null)} className="text-slate-400 hover:text-white text-[11px]">
                Clear Selection
              </button>
            </div>
          )}
        </div>
        <div className="lg:col-span-6 grid grid-cols-1 gap-3 md:grid-cols-2 max-h-[500px] overflow-y-auto pr-1">
          {filteredZones.map((z) => (
            <div
              key={z.zone_name}
              onClick={() => setSelectedZone(z)}
              className={`cursor-pointer rounded-2xl glass-panel p-4 space-y-2.5 transition ${
                selectedZone?.zone_name === z.zone_name ? 'border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.28)]' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">{z.zone_name}</h3>
                  <p className="text-[11px] text-slate-400">
                    Elev {z.elevation_m}m • Est. depth {z.inundation_depth_m}m
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    z.risk_level === 'HIGH'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : z.risk_level === 'MEDIUM'
                      ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {z.risk_score}/100 ({z.risk_level})
                </span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                {Object.entries(z.factors).map(([fname, fval]) => (
                  <div key={fname}>
                    <div className="flex justify-between text-slate-300">
                      <span className="capitalize">{fname.replace(/_/g, ' ')}</span>
                      <span>{fval}%</span>
                    </div>
                    <div className="mt-0.5 h-1.5 w-full rounded-full bg-navy-950 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500"
                        style={{ width: `${Math.min(100, fval)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400 border-t border-slate-800">
                <span>Area: {z.affected_area_km2} km²</span>
                <span>
                  {z.affected_buildings} Bldgs • {z.affected_roads} Roads
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const RoutePlanningPage: React.FC<{
  city: string;
  cityInfo: CityInfo | undefined;
  twin: DigitalTwinData;
  risk: RiskAssessmentData;
  initialRoute: RoutePlanData;
  activeLayers: string[];
  onToggleLayer: (l: string) => void;
}> = ({ city, cityInfo, twin, risk, initialRoute, activeLayers, onToggleLayer }) => {
  const zones = cityInfo?.zones || [];
  const facilities = twin.facilities || [];

  const [startName, setStartName] = useState(initialRoute.start_name || zones[0]?.name || '');
  const [endName, setEndName] = useState(initialRoute.end_name || zones[Math.min(6, zones.length - 1)]?.name || '');
  const [startLat, setStartLat] = useState<string>('');
  const [startLon, setStartLon] = useState<string>('');
  const [endLat, setEndLat] = useState<string>('');
  const [endLon, setEndLon] = useState<string>('');

  const [addressQuery, setAddressQuery] = useState('');
  const [addressTarget, setAddressTarget] = useState<'start' | 'end'>('start');
  const [geocodeResults, setGeocodeResults] = useState<any[]>([]);
  const [pickMode, setPickMode] = useState<'none' | 'start' | 'end'>('none');
  const [viewMode, setViewMode] = useState<'split' | '3d' | '2d'>('split');
  const [animateDispatch, setAnimateDispatch] = useState<boolean>(true);
  const [threshold, setThreshold] = useState(0.65);
  const [routeData, setRouteData] = useState<RoutePlanData | null>(initialRoute);
  const [loading, setLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  useEffect(() => {
    setRouteData(initialRoute);
    setStartName(initialRoute.start_name);
    setEndName(initialRoute.end_name);
  }, [initialRoute]);

  const executeRoute = async (mode: 'find_route' | 'safest' | 'nearest_hospital' | 'safe_shelter') => {
    setLoading(true);
    try {
      const payload: any = {
        city,
        start_name: startName,
        end_name: endName,
        mode,
        avoid_hazard_threshold: threshold,
      };
      if (startLat && startLon) {
        payload.start_lat = Number(startLat);
        payload.start_lon = Number(startLon);
      }
      if (endLat && endLon && mode !== 'nearest_hospital' && mode !== 'safe_shelter') {
        payload.end_lat = Number(endLat);
        payload.end_lon = Number(endLon);
      }
      const res = await api.planRoute(payload);
      setRouteData(res);
      if (res.selected_facility) {
        setEndName(res.selected_facility.name);
        setEndLat(String(res.selected_facility.latitude));
        setEndLon(String(res.selected_facility.longitude));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGeocode = async () => {
    if (addressQuery.trim().length < 2) return;
    const res = await api.geocode(addressQuery, city);
    setGeocodeResults(res.results || []);
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Browser geolocation not supported.');
      return;
    }
    setGpsStatus('Requesting user consent for GPS location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStartLat(pos.coords.latitude.toFixed(6));
        setStartLon(pos.coords.longitude.toFixed(6));
        setStartName('My GPS Location');
        setGpsStatus(`GPS set (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`);
      },
      (err) => {
        setGpsStatus(`Location permission declined or unavailable (${err.message}).`);
      },
      { timeout: 8000 }
    );
  };

  const handleMapClick = (lat: number, lon: number) => {
    if (pickMode === 'start') {
      setStartLat(String(lat));
      setStartLon(String(lon));
      setStartName(`Map Point (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
      setPickMode('none');
    } else if (pickMode === 'end') {
      setEndLat(String(lat));
      setEndLon(String(lon));
      setEndName(`Map Point (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
      setPickMode('none');
    }
  };

  const handleClear = () => {
    setRouteData(null);
    setStartLat('');
    setStartLon('');
    setEndLat('');
    setEndLon('');
    setPickMode('none');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Navigation className="h-5 w-5 text-emerald-400" /> Real-Time AI Emergency Route Intelligence — {city}
          </h2>
          <p className="text-xs text-slate-400">
            Engine: {routeData?.algorithm || 'OSRM + Hazard-Weighted A*'} • OSM Hospitals &amp; Shelters Mapped:{' '}
            <strong className="text-cyan-300">{facilities.length}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAnimateDispatch((v) => !v)}
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
              animateDispatch
                ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                : 'bg-navy-950 border border-slate-700 text-slate-300'
            }`}
          >
            {animateDispatch ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {animateDispatch ? 'Pause Dispatch' : 'Animate Route'}
          </button>
          <DataStatusBadge status={routeData?.hazard_data_status || risk.data_status} />
          <div className="flex rounded-xl bg-navy-950 p-1 border border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${viewMode === 'split' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
            >
              3D + 2D Split
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${viewMode === '3d' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
            >
              3D Digital Twin
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${viewMode === '2d' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`}
            >
              2D Road Map
            </button>
          </div>
        </div>
      </div>

      {routeData?.reroute_recommended && (
        <div className="rounded-xl glass-danger px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            HIGH-RISK ROUTE ALERT: Selected corridor passes near elevated flood-risk zone(s). Click &quot;Find Safest Route&quot; to reroute.
          </span>
          <button
            onClick={() => executeRoute('safest')}
            className="rounded-lg bg-rose-500 px-3 py-1 text-xs font-bold text-white hover:bg-rose-400"
          >
            Auto-Reroute Now
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Controls & Route Summaries */}
        <div className="rounded-2xl glass-panel p-4 space-y-3 xl:col-span-4">
          {/* Address Geocoding Search */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-cyan-300">Address Lookup (OSM Nominatim)</label>
            <div className="flex gap-1.5">
              <select
                value={addressTarget}
                onChange={(e) => setAddressTarget(e.target.value as 'start' | 'end')}
                className="rounded-xl border border-cyan-500/25 bg-navy-950 px-2 py-1.5 text-[11px] text-white"
              >
                <option value="start">Start</option>
                <option value="end">Dest</option>
              </select>
              <input
                type="text"
                placeholder="Search Bengaluru place/address..."
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                className="flex-1 rounded-xl border border-cyan-500/25 bg-navy-950 px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleGeocode}
                className="rounded-xl bg-cyan-500/20 border border-cyan-400/35 px-2.5 text-cyan-200 hover:bg-cyan-500/30"
                title="Geocode Address"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            </div>
            {geocodeResults.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-700 bg-navy-950 p-1.5 space-y-1 text-[11px]">
                {geocodeResults.map((g, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      if (addressTarget === 'start') {
                        setStartName(g.display_name.split(',')[0]);
                        setStartLat(String(g.latitude));
                        setStartLon(String(g.longitude));
                      } else {
                        setEndName(g.display_name.split(',')[0]);
                        setEndLat(String(g.latitude));
                        setEndLon(String(g.longitude));
                      }
                      setGeocodeResults([]);
                    }}
                    className="block w-full truncate rounded px-2 py-1 text-left text-slate-200 hover:bg-cyan-500/20"
                  >
                    {g.display_name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Start Location + Map Pick + GPS Consent */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-300">Starting Location</label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('3d');
                    setPickMode((m) => (m === 'start' ? 'none' : 'start'));
                  }}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    pickMode === 'start' ? 'bg-cyan-500 text-white' : 'bg-navy-950 text-cyan-300 border border-cyan-500/30'
                  }`}
                >
                  <MapPin className="inline h-3 w-3 mr-0.5" />
                  {pickMode === 'start' ? 'Click 3D Map...' : 'Pick on Map'}
                </button>
                <button
                  type="button"
                  onClick={handleUseBrowserGps}
                  className="rounded bg-navy-950 px-2 py-0.5 text-[10px] text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/15"
                >
                  <Crosshair className="inline h-3 w-3 mr-0.5" /> Use GPS
                </button>
              </div>
            </div>
            <select
              value={zones.some((z) => z.name === startName) ? startName : ''}
              onChange={(e) => {
                setStartName(e.target.value);
                setStartLat('');
                setStartLon('');
              }}
              className="w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
            >
              {!zones.some((z) => z.name === startName) && <option value="">{startName}</option>}
              {zones.map((z) => (
                <option key={z.name} value={z.name}>
                  {z.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="Start Lat (opt)"
                value={startLat}
                onChange={(e) => setStartLat(e.target.value)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1 text-[11px] text-slate-200"
              />
              <input
                type="text"
                placeholder="Start Lon (opt)"
                value={startLon}
                onChange={(e) => setStartLon(e.target.value)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1 text-[11px] text-slate-200"
              />
            </div>
            {gpsStatus && <p className="text-[10px] text-emerald-300">{gpsStatus}</p>}
          </div>

          {/* Destination + Map Pick + Facilities */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-300">Destination / Facility</label>
              <button
                type="button"
                onClick={() => {
                  setViewMode('3d');
                  setPickMode((m) => (m === 'end' ? 'none' : 'end'));
                }}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  pickMode === 'end' ? 'bg-violet-500 text-white' : 'bg-navy-950 text-violet-300 border border-violet-500/30'
                }`}
              >
                <MapPin className="inline h-3 w-3 mr-0.5" />
                {pickMode === 'end' ? 'Click 3D Map...' : 'Pick on Map'}
              </button>
            </div>
            <select
              value={zones.some((z) => z.name === endName) || facilities.some((f) => f.name === endName) ? endName : ''}
              onChange={(e) => {
                setEndName(e.target.value);
                setEndLat('');
                setEndLon('');
              }}
              className="w-full rounded-xl border border-cyan-500/25 bg-navy-950 px-3 py-1.5 text-xs text-white"
            >
              {!(zones.some((z) => z.name === endName) || facilities.some((f) => f.name === endName)) && (
                <option value="">{endName}</option>
              )}
              <optgroup label="City Sectors">
                {zones.map((z) => (
                  <option key={z.name} value={z.name}>
                    {z.name}
                  </option>
                ))}
              </optgroup>
              {facilities.length > 0 && (
                <optgroup label="OSM Hospitals &amp; Shelters">
                  {facilities.slice(0, 20).map((f) => (
                    <option key={f.osm_id} value={f.name}>
                      [{f.category}] {f.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="Dest Lat (opt)"
                value={endLat}
                onChange={(e) => setEndLat(e.target.value)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1 text-[11px] text-slate-200"
              />
              <input
                type="text"
                placeholder="Dest Lon (opt)"
                value={endLon}
                onChange={(e) => setEndLon(e.target.value)}
                className="rounded-lg border border-slate-700 bg-navy-950 px-2 py-1 text-[11px] text-slate-200"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-300 flex justify-between">
              <span>A* Hazard Avoidance Threshold</span>
              <span className="font-bold text-cyan-300">{Math.round(threshold * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.25}
              max={0.95}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-1 w-full accent-cyan-400"
            />
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => executeRoute('find_route')}
              className="rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              <Compass className="inline h-3.5 w-3.5 mr-1" /> Find Route
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => executeRoute('safest')}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              <ShieldCheck className="inline h-3.5 w-3.5 mr-1" /> Find Safest Route
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => executeRoute('nearest_hospital')}
              className="rounded-xl border border-pink-400/40 bg-pink-500/15 py-2 text-xs font-semibold text-pink-200 hover:bg-pink-500/25"
            >
              <Hospital className="inline h-3.5 w-3.5 mr-1" /> Nearest Hospital
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => executeRoute('safe_shelter')}
              className="rounded-xl border border-violet-400/40 bg-violet-500/15 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
            >
              <Building className="inline h-3.5 w-3.5 mr-1" /> Find Safe Shelter
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => executeRoute((routeData?.mode as any) || 'find_route')}
              className="rounded-xl border border-cyan-400/35 bg-navy-950 py-1.5 text-xs text-cyan-200 hover:bg-cyan-500/15"
            >
              <RefreshCw className={`inline h-3.5 w-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Recalculate
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="rounded-xl border border-slate-700 bg-navy-950 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              <Trash2 className="inline h-3.5 w-3.5 mr-1" /> Clear Route
            </button>
          </div>

          {/* Route Comparison Cards */}
          {routeData && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Status: <strong className="text-cyan-300">{routeData.route_status}</strong></span>
                <span>Checked: {new Date(routeData.calculated_at).toLocaleTimeString()}</span>
              </div>

              {routeData.primary_route && (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-2.5 text-xs">
                  <div className="flex justify-between font-bold text-emerald-300">
                    <span>Selected: {routeData.primary_route.label || 'Primary Route'}</span>
                    <span>Hazard: {routeData.primary_route.hazard_exposure ?? 'N/A'}</span>
                  </div>
                  <div className="mt-1 text-white">
                    {routeData.primary_route.distance_km} km • ~{routeData.primary_route.estimated_minutes} min
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-300 line-clamp-2">
                    {routeData.primary_route.road_names.join(' → ')}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                {[
                  { title: 'Fastest', rt: routeData.fastest_route, col: 'text-cyan-300' },
                  { title: 'Shortest', rt: routeData.shortest_route, col: 'text-blue-300' },
                  { title: 'Safest', rt: routeData.safest_route, col: 'text-emerald-300' },
                ].map((c) => (
                  <div key={c.title} className="rounded-xl bg-navy-950/80 p-2 border border-slate-800">
                    <div className={`font-bold ${c.col}`}>{c.title}</div>
                    <div className="text-white mt-0.5">{c.rt ? `${c.rt.distance_km} km` : 'N/A'}</div>
                    <div className="text-slate-400">{c.rt ? `${c.rt.estimated_minutes}m` : ''}</div>
                    <div className="text-slate-400">Haz: {c.rt?.hazard_exposure ?? 'N/A'}</div>
                  </div>
                ))}
              </div>

              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] text-amber-200">
                {routeData.disclaimer}
              </p>
            </div>
          )}
        </div>

        {/* 3D + 2D Split, Full 3D CesiumJS, or Full 2D Leaflet Map */}
        <div className="xl:col-span-8 space-y-3">
          {viewMode === 'split' ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <CesiumTwinMap
                  twin={twin}
                  risk={risk}
                  routePreview={routeData}
                  facilities={facilities}
                  activeLayers={activeLayers}
                  onToggleLayer={onToggleLayer}
                  simulationRainfall={twin.simulation.rainfall_mm}
                  onSimulationRainfallChange={() => {}}
                  onMapClick={handleMapClick}
                  animateRoute={animateDispatch}
                  heightClass="h-[580px]"
                  showFloatingSimulationBar={false}
                />
              </div>
              <div className="lg:col-span-5 space-y-3">
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs">
                  <div className="font-bold text-rose-300 flex items-center justify-between">
                    <span>Flood-Aware Traffic Rerouting</span>
                    <span className="text-[10px] rounded bg-navy-950/80 px-2 py-0.5 text-cyan-300">
                      {(routeData?.blocked_segments || []).length} Hazard Segments
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Electric cyan line shows the A* recommended corridor avoiding HIGH-risk corridors; red dashed zones indicate flood-prone blocks.
                  </p>
                </div>
                <RouteMap2D
                  centerLat={risk.zones[0]?.latitude || 12.9716}
                  centerLon={risk.zones[0]?.longitude || 77.5946}
                  routeData={routeData}
                  zones={risk.zones}
                  facilities={facilities}
                  animateDispatch={animateDispatch}
                  heightClass="h-[488px]"
                />
              </div>
            </div>
          ) : viewMode === '3d' ? (
            <CesiumTwinMap
              twin={twin}
              risk={risk}
              routePreview={routeData}
              facilities={facilities}
              activeLayers={activeLayers}
              onToggleLayer={onToggleLayer}
              simulationRainfall={twin.simulation.rainfall_mm}
              onSimulationRainfallChange={() => {}}
              onMapClick={handleMapClick}
              animateRoute={animateDispatch}
              heightClass="h-[580px]"
              showFloatingSimulationBar={false}
            />
          ) : (
            <RouteMap2D
              centerLat={risk.zones[0]?.latitude || 12.9716}
              centerLon={risk.zones[0]?.longitude || 77.5946}
              routeData={routeData}
              zones={risk.zones}
              facilities={facilities}
              animateDispatch={animateDispatch}
              heightClass="h-[580px]"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export const AlertsPage: React.FC<{
  city: string;
  alerts: AlertItem[];
  onAlertAcked: () => void;
}> = ({ city, alerts, onAlertAcked }) => {
  const [sevFilter, setSevFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const filtered = alerts.filter((a) => sevFilter === 'ALL' || a.severity === sevFilter);

  const handleAck = async (id: number) => {
    await api.ackAlert(id);
    onAlertAcked();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Bell className="h-5 w-5 text-rose-400" /> Alerts &amp; Notifications — {city}
          </h2>
          <p className="text-xs text-slate-400">High-risk susceptibility alerts and system notifications.</p>
        </div>
        <div className="flex gap-2">
          {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSevFilter(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                sevFilter === s ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'bg-navy-950 text-slate-300'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.map((a) => (
          <div
            key={a.id}
            className={`rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ${
              a.severity === 'HIGH' && !a.is_acknowledged ? 'glass-danger' : 'glass-panel'
            }`}
          >
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                    a.severity === 'HIGH'
                      ? 'bg-rose-500/25 text-rose-300'
                      : a.severity === 'MEDIUM'
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-cyan-500/25 text-cyan-300'
                  }`}
                >
                  {a.severity}
                </span>
                <span className="text-sm font-bold text-white">{a.title}</span>
                <span className="text-[11px] text-slate-400">• {a.source_module}</span>
              </div>
              <p className="text-xs text-slate-300">{a.message}</p>
              <p className="text-[10px] text-slate-400">{new Date(a.created_at).toLocaleString()}</p>
            </div>

            {a.is_acknowledged ? (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-300">
                <CheckCircle className="h-4 w-4" /> Acknowledged
              </span>
            ) : (
              <button
                onClick={() => handleAck(a.id)}
                className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition"
              >
                Acknowledge
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="rounded-2xl glass-panel p-6 text-center text-xs text-slate-400">
            No alerts matching filter for {city}.
          </div>
        )}
      </div>
    </div>
  );
};
