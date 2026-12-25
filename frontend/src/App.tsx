import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Wifi } from 'lucide-react';
import { api } from './services/api';
import type { CityInfo, OverviewPayload, PageId, RuntimeSettings } from './types';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { OverviewPage } from './pages/OverviewPage';
import { AIPredictionPage, LiveMonitoringPage } from './pages/MonitoringPredictionPages';
import { DigitalTwinPage, SatelliteImageryPage } from './pages/TwinSatellitePages';
import { DisasterTimeMachinePage } from './pages/DisasterTimeMachinePage';
import { AlertsPage, RiskAssessmentPage, RoutePlanningPage } from './pages/RiskRouteAlertsPages';
import { HistoricalDataPage, SettingsPage } from './pages/HistoricalSettingsPages';

export function App() {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [cities, setCities] = useState<CityInfo[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>('Bengaluru');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [health, setHealth] = useState<any>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [activeLayers, setActiveLayers] = useState<string[]>([
    'cesium_buildings',
    'risk_zones',
    'buildings',
    'roads',
    'flood_spread',
    'routes',
  ]);
  const [simulationRainfall, setSimulationRainfall] = useState<number>(85);
  const [rainfallOverride, setRainfallOverride] = useState<number | undefined>(undefined);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState<number>(60);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const simDebounceRef = useRef<number | null>(null);

  const loadData = useCallback(
    async (city: string, forceRefresh = false, rainOv?: number) => {
      setIsRefreshing(true);
      try {
        const [ov, hl] = await Promise.all([
          api.overview(city, forceRefresh, rainOv),
          api.health(),
        ]);
        setOverview(ov);
        setHealth(hl);
        if (rainOv === undefined) {
          setSimulationRainfall(Math.round(ov.digital_twin.simulation.rainfall_mm));
        }
        setAutoRefreshEnabled(ov.settings.auto_refresh_enabled);
        setRefreshIntervalSec(ov.settings.refresh_interval_seconds);
        setErrorMsg(null);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to connect to EventHorizon Twin AI backend.');
      } finally {
        setIsRefreshing(false);
      }
    },
    []
  );

  // Initial boot: load cities + Bengaluru overview
  useEffect(() => {
    api
      .cities()
      .then((res) => setCities(res.cities))
      .catch(() => {});
    loadData('Bengaluru', false);
  }, [loadData]);

  // WebSocket real-time updates
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/updates`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onerror = () => setWsConnected(false);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === 'telemetry_update' && msg.data?.city?.name === selectedCity) {
            setOverview(msg.data);
          }
        } catch {
          // ignore malformed frames
        }
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      if (ws) ws.close();
    };
  }, [selectedCity]);

  // Configurable auto-refresh interval
  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const id = window.setInterval(() => {
      loadData(selectedCity, true, rainfallOverride);
    }, Math.max(10, refreshIntervalSec) * 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshEnabled, refreshIntervalSec, selectedCity, rainfallOverride, loadData]);

  const handleCityChange = (city: string) => {
    setSelectedCity(city);
    setRainfallOverride(undefined);
    loadData(city, false);
  };

  const handleToggleLayer = (layer: string) => {
    setActiveLayers((prev) =>
      prev.includes(layer) ? prev.filter((l) => l !== layer) : [...prev, layer]
    );
  };

  const handleSimulationSlider = (val: number) => {
    setSimulationRainfall(val);
    setRainfallOverride(val);
    if (simDebounceRef.current) window.clearTimeout(simDebounceRef.current);
    simDebounceRef.current = window.setTimeout(() => {
      loadData(selectedCity, false, val);
    }, 320);
  };

  const handleToggleAutoRefresh = async () => {
    const next = !autoRefreshEnabled;
    setAutoRefreshEnabled(next);
    if (overview?.settings) {
      await api
        .updateSettings({
          ...overview.settings,
          city: selectedCity,
          auto_refresh_enabled: next,
        })
        .catch(() => {});
    }
  };

  const handleSaveSettings = async (newSettings: RuntimeSettings) => {
    await api.updateSettings(newSettings);
    setAutoRefreshEnabled(newSettings.auto_refresh_enabled);
    setRefreshIntervalSec(newSettings.refresh_interval_seconds);
    setActiveLayers(newSettings.active_layers);
    if (newSettings.city !== selectedCity) {
      handleCityChange(newSettings.city);
    } else {
      loadData(selectedCity, true, rainfallOverride);
    }
  };

  const activeCityInfo = cities.find((c) => c.name === selectedCity);
  const unreadAlerts = (overview?.alerts || []).filter((a) => !a.is_acknowledged).length;

  return (
    <div className="cmd-bg flex min-h-screen flex-col text-slate-100">
      <TopBar
        cities={cities}
        selectedCity={selectedCity}
        onSelectCity={handleCityChange}
        dataStatus={overview?.weather?.data_status || 'DATA UNAVAILABLE'}
        dataSource={overview?.weather?.data_source || 'Connecting...'}
        lastUpdated={overview?.last_updated || ''}
        wsConnected={wsConnected}
        isRefreshing={isRefreshing}
        onManualRefresh={() => loadData(selectedCity, true, rainfallOverride)}
        unreadAlerts={unreadAlerts}
        onOpenAlerts={() => setActivePage('alerts')}
      />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          unreadAlerts={unreadAlerts}
        />

        <main className="flex-1 overflow-y-auto p-4 lg:p-5">
          {errorMsg && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {!overview ? (
            <div className="flex h-[70vh] flex-col items-center justify-center gap-3">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
              <p className="text-sm text-cyan-200">
                Initializing EventHorizon AI & Twin AI 3D Geographical Environment...
              </p>
            </div>
          ) : (
            <>
              {activePage === 'overview' && (
                <OverviewPage
                  data={overview}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                  simulationRainfall={simulationRainfall}
                  onSimulationRainfallChange={handleSimulationSlider}
                  autoRefreshEnabled={autoRefreshEnabled}
                  refreshIntervalSec={refreshIntervalSec}
                  onToggleAutoRefresh={handleToggleAutoRefresh}
                  onNavigate={setActivePage}
                />
              )}

              {activePage === 'monitoring' && (
                <LiveMonitoringPage
                  city={selectedCity}
                  weather={overview.weather}
                  dataSources={overview.data_sources}
                  onRefresh={() => loadData(selectedCity, true, rainfallOverride)}
                  isRefreshing={isRefreshing}
                />
              )}

              {activePage === 'prediction' && (
                <AIPredictionPage
                  cityInfo={activeCityInfo}
                  city={selectedCity}
                  weather={overview.weather}
                  initialPrediction={overview.prediction}
                  onPredictionCreated={() => loadData(selectedCity, false, rainfallOverride)}
                />
              )}

              {activePage === 'digital-twin' && (
                <DigitalTwinPage
                  city={selectedCity}
                  twin={overview.digital_twin}
                  risk={overview.risk_assessment}
                  weather={overview.weather}
                  routePreview={overview.route_preview}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                />
              )}

              {activePage === 'time-machine' && (
                <DisasterTimeMachinePage
                  city={selectedCity}
                  baseTwin={overview.digital_twin}
                  routePreview={overview.route_preview}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                />
              )}

              {activePage === 'satellite' && <SatelliteImageryPage city={selectedCity} />}

              {activePage === 'risk' && (
                <RiskAssessmentPage
                  city={selectedCity}
                  risk={overview.risk_assessment}
                  weather={overview.weather}
                  twin={overview.digital_twin}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                  onRefreshLive={() => loadData(selectedCity, true, rainfallOverride)}
                />
              )}

              {activePage === 'routes' && (
                <RoutePlanningPage
                  city={selectedCity}
                  cityInfo={activeCityInfo}
                  twin={overview.digital_twin}
                  risk={overview.risk_assessment}
                  initialRoute={overview.route_preview}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                />
              )}

              {activePage === 'alerts' && (
                <AlertsPage
                  city={selectedCity}
                  alerts={overview.alerts}
                  onAlertAcked={() => loadData(selectedCity, false, rainfallOverride)}
                />
              )}

              {activePage === 'historical' && <HistoricalDataPage city={selectedCity} />}

              {activePage === 'settings' && (
                <SettingsPage
                  cities={cities}
                  settings={overview.settings}
                  health={health}
                  onSaveSettings={handleSaveSettings}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Bottom Telemetry Status Bar (Blueprint Footer) */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/20 bg-navy-950/90 px-5 py-2 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 text-emerald-300 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5" /> System Status: {health?.status || 'All Systems Operational'}
          </span>
          <span className="flex items-center gap-1.5">
            <Wifi className="h-3.5 w-3.5 text-cyan-400" /> Data Sources:{' '}
            <strong className="text-cyan-200">{overview?.weather?.data_status || 'Initializing'}</strong>
          </span>
          <span className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-violet-400" /> Database:{' '}
            <strong className="text-emerald-300">{health?.database?.status || 'Healthy'}</strong>{' '}
            <span className="text-slate-400">({health?.database?.engine || 'SQLite'})</span>
          </span>
        </div>
        <span className="text-cyan-300 font-medium">Building a Resilient &amp; Intelligent Tomorrow</span>
      </footer>
    </div>
  );
}

export default App;
