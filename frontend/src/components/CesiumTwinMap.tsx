import React, { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  CloudRain,
  Compass,
  Crosshair,
  GitBranch,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Mountain,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Search,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  CriticalInfraItem,
  DigitalTwinData,
  ImportantLocation,
  RiskAssessmentData,
  RoutePlanData,
  WeatherData,
} from '../types';

interface CesiumTwinMapProps {
  twin: DigitalTwinData | null;
  risk: RiskAssessmentData | null;
  weather?: WeatherData | null;
  routePreview?: RoutePlanData | null;
  importantLocations?: ImportantLocation[];
  facilities?: Array<{ name: string; category: string; latitude: number; longitude: number }>;
  activeLayers: string[];
  onToggleLayer: (layer: string) => void;
  simulationRainfall: number;
  onSimulationRainfallChange: (val: number) => void;
  onNavigateDetails?: () => void;
  onMapClick?: (lat: number, lon: number) => void;
  animateRoute?: boolean;
  heightClass?: string;
  showFloatingSimulationBar?: boolean;
}

type MapStyleMode = 'photorealistic' | 'satellite' | 'street' | 'terrain';
type TerrainMode = 'cesium_world' | 'ellipsoid';

interface InspectedBuilding {
  id: string;
  name: string;
  buildingType: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  heightM: number | null;
  estimatedDepthM: number;
  riskLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT DATA';
  riskScore: number | null;
  nearestZone: string;
  nearestRoad: string;
  nearestRoadDistM: number | null;
  nearestRoadStatus: string;
  sourceLabel: string;
}

const RISK_COLORS: Record<string, string> = {
  HIGH: '#ef4444',
  MEDIUM: '#f97316',
  LOW: '#10b981',
  'INSUFFICIENT DATA': '#64748b',
};

function isClosedPolygonRing(pts?: number[][]): boolean {
  if (!pts || pts.length < 4) return false;
  const first = pts[0];
  const last = pts[pts.length - 1];
  return Math.abs(first[0] - last[0]) < 0.00015 && Math.abs(first[1] - last[1]) < 0.00015;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function buildWaterPolygonDeg(lon: number, lat: number, radiusM: number, seedOffset = 0): number[] {
  const latDeg = radiusM / 111320;
  const lonDeg = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  const pts: number[] = [];
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const ripple = 1 + 0.14 * Math.sin(theta * 3 + seedOffset) + 0.08 * Math.cos(theta * 5 - seedOffset);
    pts.push(lon + lonDeg * ripple * Math.cos(theta), lat + latDeg * ripple * Math.sin(theta));
  }
  return pts;
}

export const CesiumTwinMap: React.FC<CesiumTwinMapProps> = ({
  twin,
  risk,
  weather = null,
  routePreview,
  importantLocations = [],
  facilities = [],
  activeLayers,
  onToggleLayer,
  simulationRainfall,
  onSimulationRainfallChange,
  onNavigateDetails,
  onMapClick,
  animateRoute = true,
  heightClass = 'h-[430px] xl:h-[470px]',
  showFloatingSimulationBar = true,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const osmBuildingsRef = useRef<Cesium.Cesium3DTileset | null>(null);
  const photorealisticRef = useRef<Cesium.Cesium3DTileset | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  const twinRef = useRef(twin);
  twinRef.current = twin;
  const riskRef = useRef(risk);
  riskRef.current = risk;

  const [mapMode, setMapMode] = useState<MapStyleMode>('satellite');
  const [terrainMode, setTerrainMode] = useState<TerrainMode>('cesium_world');
  const [is2D, setIs2D] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [inspectMode, setInspectMode] = useState(false);
  const inspectModeRef = useRef(inspectMode);
  inspectModeRef.current = inspectMode;

  const [inspectedBuilding, setInspectedBuilding] = useState<InspectedBuilding | null>(null);
  const [inspectedInfra, setInspectedInfra] = useState<CriticalInfraItem | null>(null);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [showColorLegend, setShowColorLegend] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [weatherFx, setWeatherFx] = useState(true);
  const [undergroundMode, setUndergroundMode] = useState(false);
  const [showDrainageVectors, setShowDrainageVectors] = useState(false);
  const [simPlaying, setSimPlaying] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchPin, setSearchPin] = useState<{ name: string; lat: number; lon: number } | null>(null);

  const [ionStatus, setIonStatus] = useState<{
    mode: 'photorealistic_active' | 'ion_active' | 'fallback';
    errorMessage: string | null;
    worldTerrainLoaded: boolean;
    osmBuildingsLoaded: boolean;
    photorealisticLoaded: boolean;
  }>({
    mode: 'fallback',
    errorMessage: null,
    worldTerrainLoaded: false,
    osmBuildingsLoaded: false,
    photorealisticLoaded: false,
  });
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [imageryState, setImageryState] = useState<{
    providerName: string;
    status: 'connecting' | 'connected' | 'fallback' | 'error';
    detail: string | null;
  }>({
    providerName: 'Connecting...',
    status: 'connecting',
    detail: null,
  });
  const lastCityRef = useRef<string>('');

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      await wrapperRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  // Compute building risk classification & nearest road accessibility deterministically
  const evaluatePointBuilding = (
    name: string,
    id: string,
    buildingType: string,
    lat: number,
    lon: number,
    heightM: number | null,
    elevOverride: number | null,
    sourceLabel: string
  ): InspectedBuilding => {
    const currentRisk = riskRef.current;
    const currentTwin = twinRef.current;

    let nearestZoneName = 'Outside Assessed Basin';
    let zoneRiskScore: number | null = null;
    let zoneElev: number | null = elevOverride;
    let nearestDistKm = 999;

    for (const z of currentRisk?.zones || []) {
      const dKm = haversineMeters(lat, lon, z.latitude, z.longitude) / 1000;
      if (dKm < nearestDistKm) {
        nearestDistKm = dKm;
        nearestZoneName = z.zone_name;
        zoneRiskScore = z.risk_score;
        if (zoneElev === null) zoneElev = z.elevation_m;
      }
    }

    // Check simulated flood depth from zone impacts
    let estDepth = 0;
    for (const zi of currentTwin?.simulation?.zone_impacts || []) {
      const dDeg = Math.hypot(lat - zi.latitude, lon - zi.longitude);
      if (dDeg < 0.018) {
        estDepth = Math.max(estDepth, zi.simulated_depth_m * Math.max(0, 1 - dDeg / 0.018));
      }
    }
    estDepth = Number(estDepth.toFixed(2));

    let riskLevel: InspectedBuilding['riskLevel'] = 'INSUFFICIENT DATA';
    if (currentRisk && currentRisk.data_status !== 'DATA UNAVAILABLE' && nearestDistKm <= 3.2 && zoneRiskScore !== null) {
      if (estDepth >= 0.65 || zoneRiskScore >= 65) riskLevel = 'HIGH';
      else if (estDepth >= 0.2 || zoneRiskScore >= 35) riskLevel = 'MEDIUM';
      else riskLevel = 'LOW';
    }

    // Nearest OSM road accessibility
    let nearestRoad = 'No mapped OSM road within radius';
    let nearestRoadDistM: number | null = null;
    let nearestRoadStatus = 'Unknown';
    const affectedRoadSet = new Set((currentTwin?.simulation?.affected_roads || []).map((r: any) => r.osm_id));

    for (const rd of currentTwin?.roads || []) {
      for (const pt of rd.coordinates || []) {
        const dM = haversineMeters(lat, lon, pt[1], pt[0]);
        if (nearestRoadDistM === null || dM < nearestRoadDistM) {
          nearestRoadDistM = Math.round(dM);
          nearestRoad = `${rd.name} (${rd.highway_type})`;
          nearestRoadStatus = affectedRoadSet.has(rd.osm_id)
            ? 'Potentially Flooded / Caution'
            : 'Accessible / Clear';
        }
      }
    }

    return {
      id,
      name,
      buildingType,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lon.toFixed(6)),
      elevationM: zoneElev !== null ? Number(zoneElev.toFixed(1)) : null,
      heightM,
      estimatedDepthM: estDepth,
      riskLevel,
      riskScore: zoneRiskScore,
      nearestZone: nearestZoneName,
      nearestRoad,
      nearestRoadDistM,
      nearestRoadStatus,
      sourceLabel,
    };
  };

  // Initialize CesiumJS Viewer once with Cesium ion assets (Google Photorealistic 3D, World Terrain, OSM Buildings) & verified fallback
  useEffect(() => {
    if (!containerRef.current || viewerRef.current) return;
    let cancelled = false;

    const token = (import.meta.env.VITE_CESIUM_ION_TOKEN || '').trim();
    Cesium.Ion.defaultAccessToken = token || '';

    const viewer = new Cesium.Viewer(containerRef.current, {
      animation: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      sceneModePicker: false,
      selectionIndicator: true,
      timeline: false,
      navigationHelpButton: false,
      shadows: false,
      shouldAnimate: true,
      baseLayer: false,
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    });

    viewer.imageryLayers.addImageryProvider(
      new Cesium.UrlTemplateImageryProvider({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        credit: 'Imagery © Esri',
        maximumLevel: 17,
      })
    );

    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a1628');
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#040814');
    viewer.scene.globe.depthTestAgainstTerrain = false;
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 140;
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = 120000;
    if (viewer.scene.skyAtmosphere) {
      viewer.scene.skyAtmosphere.hueShift = -0.04;
      viewer.scene.skyAtmosphere.saturationShift = 0.14;
    }

    const removeTileProgressListener = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
      (remaining: number) => {
        if (remaining === 0 && !cancelled) {
          setImageryState((prev) =>
            prev.status === 'error' ? prev : { ...prev, status: prev.status === 'fallback' ? 'fallback' : 'connected' }
          );
        }
      }
    );

    // Building Click Inspection + Map Coordinate Pick Handler
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const picked = viewer.scene.pick(movement.position);
      let cartesian: Cesium.Cartesian3 | undefined;
      if (viewer.scene.pickPositionSupported) {
        cartesian = viewer.scene.pickPosition(movement.position);
      }
      if (!cartesian) {
        cartesian = viewer.camera.pickEllipsoid(movement.position, viewer.scene.globe.ellipsoid) || undefined;
      }

      let lat = twinRef.current?.city.latitude || 12.9716;
      let lon = twinRef.current?.city.longitude || 77.5946;
      let pickedHeight: number | null = null;
      if (cartesian) {
        const carto = Cesium.Cartographic.fromCartesian(cartesian);
        lat = Number(Cesium.Math.toDegrees(carto.latitude).toFixed(6));
        lon = Number(Cesium.Math.toDegrees(carto.longitude).toFixed(6));
        if (carto.height > 10 && carto.height < 2000) {
          pickedHeight = Number(carto.height.toFixed(1));
        }
      }

      if (onMapClickRef.current && !inspectModeRef.current && cartesian) {
        onMapClickRef.current(lat, lon);
      }

      // Check if user clicked a Cesium 3D Tile Building Feature (Photorealistic or OSM 3D Tiles)
      if (picked instanceof Cesium.Cesium3DTileFeature) {
        let name = '3D Structure';
        let bType = 'building';
        let id = `3dtile_${Math.round(lat * 1e5)}_${Math.round(lon * 1e5)}`;
        let hM: number | null = null;
        try {
          const propIds = picked.getPropertyIds();
          if (propIds.includes('name') && picked.getProperty('name')) {
            name = String(picked.getProperty('name'));
          } else if (propIds.includes('addr:street') && picked.getProperty('addr:street')) {
            name = `Building on ${picked.getProperty('addr:street')}`;
          } else {
            name = `3D Structure (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
          }
          if (propIds.includes('building') && picked.getProperty('building')) {
            bType = String(picked.getProperty('building'));
          }
          if (propIds.includes('elementId') && picked.getProperty('elementId')) {
            id = `osm_${picked.getProperty('elementId')}`;
          }
          if (propIds.includes('cesium#estimatedHeight')) {
            const eh = Number(picked.getProperty('cesium#estimatedHeight'));
            if (!Number.isNaN(eh) && eh > 0) hM = Number(eh.toFixed(1));
          }
        } catch {
          // Photorealistic 3D mesh tiles may not expose OSM metadata properties
        }
        setInspectedBuilding(
          evaluatePointBuilding(
            name,
            id,
            bType,
            lat,
            lon,
            hM,
            pickedHeight,
            picked.tileset === photorealisticRef.current
              ? 'Google Photorealistic 3D Tiles'
              : 'Cesium ion OSM 3D Buildings'
          )
        );
        return;
      }

      // Check if user clicked a Critical Infrastructure pin (Hospital / School / Bridge / Shelter)
      const entity = picked?.id as Cesium.Entity | undefined;
      if (entity && (entity as any)._ehInfraMeta) {
        setInspectedBuilding(null);
        setInspectedInfra((entity as any)._ehInfraMeta);
        return;
      }

      // Check if user clicked a local OSM Entity building
      if (entity && (entity as any)._ehBuildingMeta) {
        const meta = (entity as any)._ehBuildingMeta;
        setInspectedInfra(null);
        setInspectedBuilding(
          evaluatePointBuilding(
            meta.name,
            meta.osm_id,
            meta.building_type,
            meta.latitude,
            meta.longitude,
            meta.height_m,
            meta.elevation_m,
            'OpenStreetMap Building Footprint'
          )
        );
        return;
      }

      // If Building Inspect Mode is ON, inspect nearest coordinates cleanly
      if (inspectModeRef.current && cartesian) {
        setInspectedBuilding(
          evaluatePointBuilding(
            `Selected Location (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
            `pt_${Math.round(lat * 1e5)}_${Math.round(lon * 1e5)}`,
            'surface/structure',
            lat,
            lon,
            null,
            pickedHeight,
            'Terrain / 3D Surface Pick'
          )
        );
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    viewerRef.current = viewer;

    // Initial Bengaluru 3D aerial view
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(77.5946, 12.928, 6800),
      orientation: {
        heading: Cesium.Math.toRadians(14),
        pitch: Cesium.Math.toRadians(-34),
        roll: 0,
      },
    });

    async function initCesiumIon() {
      if (!token) {
        setIonStatus({
          mode: 'fallback',
          errorMessage:
            'VITE_CESIUM_ION_TOKEN is empty in frontend/.env.local. Fallback map active using Esri World Imagery / Streets / Topo + OpenStreetMap 3D buildings.',
          worldTerrainLoaded: false,
          osmBuildingsLoaded: false,
          photorealisticLoaded: false,
        });
        return;
      }

      let terrainOk = false;
      let buildingsOk = false;
      let photoOk = false;
      let errText: string | null = null;

      try {
        const worldTerrain = await Cesium.createWorldTerrainAsync({
          requestWaterMask: true,
          requestVertexNormals: true,
        });
        if (!cancelled && viewerRef.current && !viewerRef.current.isDestroyed()) {
          viewerRef.current.terrainProvider = worldTerrain;
          viewerRef.current.scene.globe.depthTestAgainstTerrain = true;
          terrainOk = true;
        }
      } catch (err: any) {
        errText = `World Terrain error: ${err?.message || 'Unauthorized VITE_CESIUM_ION_TOKEN'}`;
      }

      try {
        const osmBuildings = await Cesium.createOsmBuildingsAsync();
        osmBuildings.maximumScreenSpaceError = 16;
        osmBuildings.dynamicScreenSpaceError = true;
        osmBuildings.skipLevelOfDetail = true;
        if (!cancelled && viewerRef.current && !viewerRef.current.isDestroyed()) {
          viewerRef.current.scene.primitives.add(osmBuildings);
          osmBuildingsRef.current = osmBuildings;
          buildingsOk = true;
        }
      } catch (err: any) {
        errText = errText || `OSM Buildings error: ${err?.message || 'Unauthorized VITE_CESIUM_ION_TOKEN'}`;
      }

      // Load Google Photorealistic 3D Tiles (Asset 2275207) with LOD optimization & failure fallback
      try {
        const photoTileset = await Cesium.Cesium3DTileset.fromIonAssetId(2275207, {
          maximumScreenSpaceError: 16,
          dynamicScreenSpaceError: true,
          skipLevelOfDetail: true,
        });
        let photoFailCount = 0;
        photoTileset.tileFailed.addEventListener(() => {
          photoFailCount += 1;
          if (photoFailCount >= 4 && !cancelled) {
            setMapMode((curr) => (curr === 'photorealistic' ? 'satellite' : curr));
            setImageryState({
              providerName: 'Bing Maps Aerial (Fallback)',
              status: 'fallback',
              detail: 'Google Photorealistic 3D Tiles stream failed; switched automatically to Satellite view.',
            });
          }
        });
        if (!cancelled && viewerRef.current && !viewerRef.current.isDestroyed()) {
          photoTileset.show = false;
          viewerRef.current.scene.primitives.add(photoTileset);
          photorealisticRef.current = photoTileset;
          photoOk = true;
          setMapMode('photorealistic');
        }
      } catch {
        // Asset 2275207 optional; gracefully keep Satellite + World Terrain + OSM 3D Buildings
      }

      if (!cancelled) {
        setIonStatus({
          mode: photoOk ? 'photorealistic_active' : terrainOk || buildingsOk ? 'ion_active' : 'fallback',
          errorMessage:
            terrainOk && buildingsOk
              ? null
              : `${errText || 'Cesium ion unavailable.'} Verified fallback map & local OSM 3D buildings remain active.`,
          worldTerrainLoaded: terrainOk,
          osmBuildingsLoaded: buildingsOk,
          photorealisticLoaded: photoOk,
        });
      }
    }

    initCesiumIon();

    return () => {
      cancelled = true;
      removeTileProgressListener();
      handler.destroy();
      osmBuildingsRef.current = null;
      photorealisticRef.current = null;
      if (viewerRef.current && !viewerRef.current.isDestroyed()) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
    };
  }, []);

  // Switch between Photorealistic 3D Tiles, Satellite (Cesium ion Bing Aerial -> Esri -> OSM), Street (Bing Road -> OSM), and Terrain (Esri Topo z<=16 -> OSM)
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    let cancelled = false;
    let detachError: (() => void) | null = null;

    const showCesiumTiles = activeLayers.includes('cesium_buildings');
    const photoActive = mapMode === 'photorealistic' && Boolean(photorealisticRef.current) && showCesiumTiles;

    if (photorealisticRef.current) {
      photorealisticRef.current.show = photoActive;
    }
    if (osmBuildingsRef.current) {
      osmBuildingsRef.current.show = !photoActive && showCesiumTiles;
    }
    viewer.scene.globe.show = !photoActive;

    if (photoActive) {
      setImageryState({
        providerName: 'Google Photorealistic 3D Tiles (Cesium ion)',
        status: 'connected',
        detail: null,
      });
      return () => {
        cancelled = true;
      };
    }

    async function loadVerifiedBaseImagery() {
      if (!viewer || viewer.isDestroyed() || cancelled) return;
      const token = (import.meta.env.VITE_CESIUM_ION_TOKEN || '').trim();

      type Candidate = {
        name: string;
        isFallback: boolean;
        build: () => Promise<Cesium.ImageryProvider>;
      };

      const candidates: Candidate[] = [];
      if (mapMode === 'satellite') {
        if (token) {
          candidates.push({
            name: 'Bing Maps Aerial (Cesium ion)',
            isFallback: false,
            build: () => Cesium.IonImageryProvider.fromAssetId(2),
          });
        }
        candidates.push({
          name: 'Esri World Imagery',
          isFallback: Boolean(token),
          build: async () =>
            new Cesium.UrlTemplateImageryProvider({
              url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              credit: 'Imagery © Esri, Maxar, Earthstar Geographics',
              maximumLevel: 17,
            }),
        });
        candidates.push({
          name: 'OpenStreetMap Fallback',
          isFallback: true,
          build: async () =>
            new Cesium.UrlTemplateImageryProvider({
              url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              credit: '© OpenStreetMap contributors',
              maximumLevel: 18,
            }),
        });
      } else if (mapMode === 'street') {
        if (token) {
          candidates.push({
            name: 'Bing Maps Road (Cesium ion)',
            isFallback: false,
            build: () => Cesium.IonImageryProvider.fromAssetId(4),
          });
        }
        candidates.push({
          name: 'OpenStreetMap Streets',
          isFallback: Boolean(token),
          build: async () =>
            new Cesium.UrlTemplateImageryProvider({
              url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              credit: '© OpenStreetMap contributors',
              maximumLevel: 18,
            }),
        });
      } else {
        // Terrain mode: Esri World Topo capped at z=16 (z>=17/18 returns "Map data not yet available" placeholders in Bengaluru)
        candidates.push({
          name: 'Esri World Topographic (z≤16)',
          isFallback: false,
          build: async () =>
            new Cesium.UrlTemplateImageryProvider({
              url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
              credit: 'Tiles © Esri / DEM Topographic',
              maximumLevel: 16,
            }),
        });
        candidates.push({
          name: 'OpenStreetMap Fallback',
          isFallback: true,
          build: async () =>
            new Cesium.UrlTemplateImageryProvider({
              url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              credit: '© OpenStreetMap contributors',
              maximumLevel: 18,
            }),
        });
      }

      const tryCandidate = async (idx: number, prevErr?: string) => {
        if (cancelled || !viewer || viewer.isDestroyed()) return;
        if (idx >= candidates.length) {
          setImageryState({
            providerName: 'All Imagery Providers Failed',
            status: 'error',
            detail: prevErr || 'No geographical map tiles could be loaded from Cesium ion, Esri, or OpenStreetMap.',
          });
          return;
        }
        const cand = candidates[idx];
        setImageryState({
          providerName: cand.name,
          status: cand.isFallback ? 'fallback' : 'connecting',
          detail: prevErr || null,
        });
        try {
          const provider = await cand.build();
          if (cancelled || !viewer || viewer.isDestroyed()) return;
          viewer.imageryLayers.removeAll();
          viewer.imageryLayers.addImageryProvider(provider);

          let errCount = 0;
          if (detachError) detachError();
          detachError = provider.errorEvent.addEventListener((tileErr: any) => {
            errCount += 1;
            if (errCount >= 4 && !cancelled) {
              if (detachError) {
                detachError();
                detachError = null;
              }
              void tryCandidate(
                idx + 1,
                `${cand.name} tile failure (${tileErr?.message || 'HTTP/Network error'}). Switched to fallback.`
              );
            }
          });
        } catch (err: any) {
          void tryCandidate(idx + 1, `${cand.name} unavailable (${err?.message || 'Initialization failed'}).`);
        }
      };

      await tryCandidate(0);
    }

    void loadVerifiedBaseImagery();
    return () => {
      cancelled = true;
      if (detachError) detachError();
    };
  }, [mapMode, activeLayers, ionStatus.photorealisticLoaded, ionStatus.osmBuildingsLoaded]);

  // Toggle Cesium World Terrain vs Ellipsoid
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    let active = true;

    async function applyTerrain() {
      if (!viewer || viewer.isDestroyed()) return;
      if (terrainMode === 'ellipsoid') {
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
        return;
      }
      const token = (import.meta.env.VITE_CESIUM_ION_TOKEN || '').trim();
      if (!token) {
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
        return;
      }
      try {
        const wt = await Cesium.createWorldTerrainAsync({
          requestWaterMask: true,
          requestVertexNormals: true,
        });
        if (active && !viewer.isDestroyed()) {
          viewer.terrainProvider = wt;
        }
      } catch {
        if (active && !viewer.isDestroyed()) {
          viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
        }
      }
    }

    applyTerrain();
    return () => {
      active = false;
    };
  }, [terrainMode]);

  // Dynamic Risk-Based Color Styling for Cesium OSM 3D Buildings (Red/Orange/Green/Grey)
  useEffect(() => {
    const osmTiles = osmBuildingsRef.current;
    if (!osmTiles || !risk?.zones?.length) return;
    try {
      const highZones = risk.zones.filter((z) => z.risk_level === 'HIGH');
      const medZones = risk.zones.filter((z) => z.risk_level === 'MEDIUM');
      const conditions: [string, string][] = [];

      for (const z of highZones.slice(0, 8)) {
        conditions.push([
          `Boolean(\${feature['cesium#latitude']}) && abs(\${feature['cesium#latitude']} - ${z.latitude}) < 0.011 && abs(\${feature['cesium#longitude']} - ${z.longitude}) < 0.011`,
          "color('#ef4444', 0.88)",
        ]);
      }
      for (const z of medZones.slice(0, 8)) {
        conditions.push([
          `Boolean(\${feature['cesium#latitude']}) && abs(\${feature['cesium#latitude']} - ${z.latitude}) < 0.011 && abs(\${feature['cesium#longitude']} - ${z.longitude}) < 0.011`,
          "color('#f97316', 0.84)",
        ]);
      }
      if (risk.data_status === 'DATA UNAVAILABLE') {
        conditions.push(['true', "color('#64748b', 0.72)"]);
      } else {
        conditions.push(['true', "color('#60a5fa', 0.76)"]);
      }
      osmTiles.style = new Cesium.Cesium3DTileStyle({
        color: { conditions },
      });
    } catch {
      osmTiles.style = new Cesium.Cesium3DTileStyle({
        color: "color('#60a5fa', 0.76)",
      });
    }
  }, [risk]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (is2D) viewer.scene.morphTo2D(0.6);
    else viewer.scene.morphTo3D(0.6);
  }, [is2D]);

  // Day / Night dynamic solar lighting & atmospheric tint
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    viewer.scene.globe.enableLighting = nightMode;
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(
      new Date(nightMode ? '2026-12-11T17:30:00Z' : '2026-12-11T06:30:00Z')
    );
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString(nightMode ? '#02040a' : '#040814');
    if (viewer.scene.skyAtmosphere) {
      viewer.scene.skyAtmosphere.brightnessShift = nightMode ? -0.45 : 0.0;
    }
  }, [nightMode]);

  // Underground Infrastructure / Terrain Cutaway mode (Cesium globe translucency + subsurface visibility)
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const tr = viewer.scene.globe.translucency;
    tr.enabled = undergroundMode;
    tr.frontFaceAlpha = undergroundMode ? 0.36 : 1.0;
    tr.backFaceAlpha = undergroundMode ? 0.2 : 1.0;

    if (photorealisticRef.current && mapMode === 'photorealistic') {
      // Photorealistic 3D Tiles have no native subsurface transparency; show Terrain Cutaway globe seamlessly when inspecting underground
      photorealisticRef.current.show = !undergroundMode && activeLayers.includes('cesium_buildings');
      viewer.scene.globe.show = undergroundMode || !activeLayers.includes('cesium_buildings');
    }
  }, [undergroundMode, mapMode, activeLayers]);

  // Flood Simulation Play / Pause auto-ramp inside Floating Bar
  useEffect(() => {
    if (!simPlaying) return;
    const id = window.setInterval(() => {
      onSimulationRainfallChange(simulationRainfall >= 240 ? 0 : simulationRainfall + 25);
    }, 1800);
    return () => window.clearInterval(id);
  }, [simPlaying, simulationRainfall, onSimulationRainfallChange]);

  // Guided AI Camera Tour stops
  const tourStops = twin
    ? [
        {
          title: `${twin.city.name} Aerial Overview`,
          desc: `Live telemetry (${weather?.temperature_c ?? 'N/A'}°C, ${weather?.rainfall_24h_mm ?? 0} mm rain) over real Bengaluru terrain & lakes.`,
          lon: twin.city.longitude,
          lat: twin.city.latitude - 0.043,
          height: 6800,
          pitch: -34,
        },
        {
          title: `Highest Flood-Risk Sector — ${risk?.zones?.[0]?.zone_name || 'Bellandur'}`,
          desc: `Risk Score ${risk?.zones?.[0]?.risk_score ?? 'N/A'}/100 (${risk?.zones?.[0]?.risk_level || 'LOW'}) • DEM ${risk?.zones?.[0]?.elevation_m ?? 'N/A'}m.`,
          lon: risk?.zones?.[0]?.longitude || 77.6762,
          lat: (risk?.zones?.[0]?.latitude || 12.926) - 0.014,
          height: 1850,
          pitch: -36,
        },
        {
          title: `Critical Asset & Drain Corridor — ${twin.buildings?.[0]?.name || 'Koramangala Basin'}`,
          desc: `Close-up building risk colors & mapped OSM storm drainage corridor.`,
          lon: twin.buildings?.[0]?.longitude || 77.6245,
          lat: (twin.buildings?.[0]?.latitude || 12.9352) - 0.008,
          height: 950,
          pitch: -38,
        },
        {
          title: `Emergency Corridor — ${routePreview?.start_name || 'Koramangala'} → ${routePreview?.end_name || 'Majestic'}`,
          desc: routePreview?.primary_route
            ? `Recommended route: ${routePreview.primary_route.distance_km} km (~${routePreview.primary_route.estimated_minutes} min), avoiding HIGH-risk corridors.`
            : 'OSRM + Hazard-weighted A* emergency routing view.',
          lon: routePreview?.primary_route?.coordinates?.[Math.floor((routePreview.primary_route.coordinates.length || 1) / 2)]?.[0] || 77.6,
          lat: (routePreview?.primary_route?.coordinates?.[Math.floor((routePreview.primary_route.coordinates.length || 1) / 2)]?.[1] || 12.95) - 0.018,
          height: 3200,
          pitch: -38,
        },
        {
          title: `High-Elevation Safe Zone — ${risk?.zones?.[risk.zones.length - 1]?.zone_name || 'Majestic Ridge'}`,
          desc: `Higher terrain elevation (${risk?.zones?.[risk.zones.length - 1]?.elevation_m ?? 924}m) • Recommended shelter orientation.`,
          lon: risk?.zones?.[risk.zones.length - 1]?.longitude || 77.5713,
          lat: (risk?.zones?.[risk.zones.length - 1]?.latitude || 12.9767) - 0.014,
          height: 1950,
          pitch: -35,
        },
      ]
    : [];

  useEffect(() => {
    const viewer = viewerRef.current;
    if (tourStep === null || !viewer || viewer.isDestroyed() || !tourStops[tourStep]) return;
    const stop = tourStops[tourStep];
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(stop.lon, stop.lat, stop.height),
      orientation: {
        heading: Cesium.Math.toRadians(12),
        pitch: Cesium.Math.toRadians(stop.pitch),
        roll: 0,
      },
      duration: 1.4,
    });
  }, [tourStep]);

  // Render real OSM water bodies, risk heatmap, photorealistic translucent flood surfaces, risk-colored buildings & emergency routes
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !twin) return;

    viewer.entities.removeAll();

    const showRisk = activeLayers.includes('risk_zones');
    const showBuildings = activeLayers.includes('buildings');
    const showRoads = activeLayers.includes('roads');
    const showFlood = activeLayers.includes('flood_spread') || activeLayers.includes('rainfall');
    const showRoute = activeLayers.includes('routes');
    const photoActive =
      mapMode === 'photorealistic' &&
      Boolean(photorealisticRef.current) &&
      activeLayers.includes('cesium_buildings');

    // 1. Real OSM Lakes (closed polygons) & Drains/Streams (polylines only — never auto-close linear drains into triangles!)
    const linearWaterTypes = new Set(['drain', 'stream', 'river', 'canal', 'ditch']);
    for (const wb of twin.water_bodies || []) {
      if (!wb.polygon || wb.polygon.length < 2) continue;
      const flat = wb.polygon.flatMap((pt) => [pt[0], pt[1]]);
      const isArealLake =
        wb.geometry_type !== 'line' &&
        !linearWaterTypes.has(wb.type) &&
        isClosedPolygonRing(wb.polygon);

      if (isArealLake) {
        viewer.entities.add({
          name: wb.name,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
            material: Cesium.Color.fromCssColorString('#0369a1').withAlpha(0.58),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.75),
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      } else {
        viewer.entities.add({
          name: `${wb.name} (${wb.type})`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(flat),
            width: undergroundMode ? 3.8 : 2.2,
            material: undergroundMode
              ? new Cesium.PolylineArrowMaterialProperty(Cesium.Color.fromCssColorString('#22d3ee'))
              : Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.68),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
    }

    // 1b. Terrain Intelligence — Slope & Downslope Drainage Flow Vectors
    if (showDrainageVectors && twin.terrain_intelligence?.drainage_vectors?.length) {
      for (const dv of twin.terrain_intelligence.drainage_vectors) {
        viewer.entities.add({
          name: `Drainage Vector: ${dv.from_zone} → ${dv.to_zone} (-${dv.elevation_drop_m}m, ${dv.slope_deg}°)`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray([
              dv.from_coords[0],
              dv.from_coords[1],
              dv.to_coords[0],
              dv.to_coords[1],
            ]),
            width: 5,
            material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.fromCssColorString('#facc15').withAlpha(0.9)),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
    }

    // 2. Risk Heatmap / Zone Overlays + Pins
    if (showRisk && risk?.zones) {
      for (const z of risk.zones) {
        const cssColor = RISK_COLORS[z.risk_level] || '#22d3ee';
        const baseColor = Cesium.Color.fromCssColorString(cssColor);
        const flat = z.polygon.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `${z.zone_name} — ${z.risk_level} RISK (${z.risk_score}/100)`,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
            material: baseColor.withAlpha(z.risk_level === 'HIGH' ? 0.34 : z.risk_level === 'MEDIUM' ? 0.22 : 0.12),
            outline: true,
            outlineColor: baseColor.withAlpha(0.9),
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });

        viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(z.longitude, z.latitude, 960),
          point: {
            pixelSize: z.risk_level === 'HIGH' ? 11 : 7,
            color: baseColor,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
            heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
          },
          label: {
            text: `${z.zone_name}\n${z.risk_score}/100`,
            font: '600 11px Inter, sans-serif',
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 2.5,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: new Cesium.Cartesian2(0, -14),
            heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 26000),
          },
        });
      }
    }

    // 3. Real OSM Roads (render flood-affected corridors everywhere; skip cluttering dry streets in Photorealistic/Street modes)
    if (showRoads) {
      const affectedRoadIds = new Set((twin.simulation?.affected_roads || []).map((r: any) => r.osm_id));
      for (const rd of twin.roads || []) {
        if (!rd.coordinates || rd.coordinates.length < 2) continue;
        const isAffected = affectedRoadIds.has(rd.osm_id);
        if ((photoActive || mapMode === 'street') && !isAffected) continue;
        const flat = rd.coordinates.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `${rd.name} (${isAffected ? 'Flood-Exposed' : rd.highway_type})`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(flat),
            width: isAffected ? 4.5 : 1.5,
            material: isAffected
              ? Cesium.Color.fromCssColorString('#f43f5e').withAlpha(0.92)
              : Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.42),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
    }

    // 4. Risk-Colored Building Footprints (Red = HIGH, Orange = MEDIUM, Green = LOW, Grey = INSUFFICIENT DATA)
    if (showBuildings) {
      const affectedMap = new Map<string, any>(
        (twin.simulation?.affected_buildings || []).map((b: any) => [b.osm_id, b])
      );
      const zoneImpacts = twin.simulation?.zone_impacts || [];
      const riskZones = risk?.zones || [];

      for (const b of (twin.buildings || []).slice(0, 260)) {
        if (!isClosedPolygonRing(b.footprint)) continue;
        const aff = affectedMap.get(b.osm_id);
        let bRisk: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT DATA' = 'INSUFFICIENT DATA';

        if (aff) {
          bRisk = aff.impact_level === 'HIGH' ? 'HIGH' : 'MEDIUM';
        } else if (risk && risk.data_status !== 'DATA UNAVAILABLE' && riskZones.length) {
          let bestZ = riskZones[0];
          let bestD = 999;
          for (const z of riskZones) {
            const d = haversineMeters(b.latitude, b.longitude, z.latitude, z.longitude) / 1000;
            if (d < bestD) {
              bestD = d;
              bestZ = z;
            }
          }
          if (bestD <= 3.2) {
            bRisk = bestZ.risk_level;
          }
        } else if (zoneImpacts.length) {
          bRisk = 'LOW';
        }

        // In Photorealistic 3D, Street, or Cesium OSM Buildings mode, only highlight HIGH/MEDIUM buildings to avoid clutter & Z-fighting
        if ((photoActive || ionStatus.osmBuildingsLoaded || mapMode === 'street') && bRisk === 'LOW') {
          continue;
        }

        const cssHex = RISK_COLORS[bRisk];
        let flatPts: number[];
        if (b.footprint && b.footprint.length >= 3) {
          flatPts = b.footprint.flatMap((pt: number[]) => [pt[0], pt[1]]);
        } else {
          const half = 0.0002;
          flatPts = [
            b.longitude - half, b.latitude - half,
            b.longitude + half, b.latitude - half,
            b.longitude + half, b.latitude + half,
            b.longitude - half, b.latitude + half,
          ];
        }

        const ent = viewer.entities.add({
          name: `${b.name} (${bRisk})`,
          polygon: photoActive
            ? {
                hierarchy: Cesium.Cartesian3.fromDegreesArray(flatPts),
                material: Cesium.Color.fromCssColorString(cssHex).withAlpha(bRisk === 'HIGH' ? 0.62 : 0.45),
                outline: true,
                outlineColor: Cesium.Color.fromCssColorString(cssHex),
                classificationType: Cesium.ClassificationType.CESIUM_3D_TILE,
              }
            : {
                hierarchy: Cesium.Cartesian3.fromDegreesArray(flatPts),
                height: 0,
                extrudedHeight: Math.max(11, b.height_m * 1.65),
                material: Cesium.Color.fromCssColorString(cssHex).withAlpha(bRisk === 'HIGH' ? 0.86 : 0.72),
                outline: true,
                outlineColor: Cesium.Color.WHITE.withAlpha(0.3),
              },
        });
        (ent as any)._ehBuildingMeta = b;
      }
    }

    // 5. Photorealistic Translucent Blue Floodwater Surface Polygons (zero boxy cylinders)
    if (showFlood && twin.simulation?.flood_cells?.length) {
      twin.simulation.flood_cells.forEach((cell, idx) => {
        const ringFlat = buildWaterPolygonDeg(cell.longitude, cell.latitude, cell.radius_m * 1.15, idx * 0.7);
        const alpha = Math.min(0.62, 0.34 + cell.depth_m * 0.16);
        viewer.entities.add({
          name: `Illustrative Flood Water — ${cell.zone_name}`,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(ringFlat),
            material: Cesium.Color.fromCssColorString('#0ea5e9').withAlpha(alpha),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString('#7dd3fc').withAlpha(0.55),
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      });
    }

    // 6. Critical Landmarks & Real OSM Emergency Facilities (Hospitals / Safe Shelters)
    for (const lm of importantLocations) {
      const lmColor =
        lm.exposure_status === 'EXPOSED'
          ? '#f43f5e'
          : lm.exposure_status === 'WATCH'
          ? '#f97316'
          : '#22d3ee';
      viewer.entities.add({
        name: `${lm.name} (${lm.category})`,
        position: Cesium.Cartesian3.fromDegrees(lm.longitude, lm.latitude, 35),
        point: {
          pixelSize: 10,
          color: Cesium.Color.fromCssColorString(lmColor),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
        },
        label: {
          text: `${lm.name} [${lm.exposure_status}]`,
          font: '600 10px Inter, sans-serif',
          fillColor: Cesium.Color.fromCssColorString('#e0f2fe'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -12),
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 22000),
        },
      });
    }

    const infraList = twin.critical_infrastructure?.length ? twin.critical_infrastructure : facilities;
    for (const fac of infraList.slice(0, 45)) {
      const cat = fac.category;
      const isHosp = cat === 'hospital' || cat === 'clinic';
      const isSchool = cat === 'school';
      const isBridge = cat === 'bridge';
      const pinColor = isHosp ? '#ec4899' : isSchool ? '#facc15' : isBridge ? '#38bdf8' : '#10b981';
      const prefix = isHosp ? '🏥' : isSchool ? '🏫' : isBridge ? '🌉' : '🛡';
      const ent = viewer.entities.add({
        name: `${fac.name} (${cat})`,
        position: Cesium.Cartesian3.fromDegrees(fac.longitude, fac.latitude, 18),
        point: {
          pixelSize: 8.5,
          color: Cesium.Color.fromCssColorString(pinColor),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1.5,
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
        },
        label: {
          text: `${prefix} ${fac.name}`,
          font: '600 10px Inter, sans-serif',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -10),
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 11000),
        },
      });
      (ent as any)._ehInfraMeta = fac;
    }

    // 7. Real-Time Emergency Routes (Primary/Safest, Fastest, Alternative, Hazard Blocks & Animated Vehicle)
    if (showRoute && routePreview) {
      for (const seg of routePreview.blocked_segments || []) {
        if (!seg.coordinates?.length) continue;
        const bFlat = seg.coordinates.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `Hazardous Corridor: ${seg.road_name}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(bFlat),
            width: 7,
            material: new Cesium.PolylineDashMaterialProperty({
              color: Cesium.Color.fromCssColorString('#ef4444'),
              dashLength: 16,
            }),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
      if (routePreview.alternative_route?.coordinates?.length) {
        const altFlat = routePreview.alternative_route.coordinates.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `Alternative Route (${routePreview.alternative_route.distance_km} km)`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(altFlat),
            width: 5,
            material: new Cesium.PolylineGlowMaterialProperty({
              glowPower: 0.25,
              color: Cesium.Color.fromCssColorString('#a855f7'),
            }),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
      if (routePreview.fastest_route?.coordinates?.length) {
        const fastFlat = routePreview.fastest_route.coordinates.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `Fastest Route (${routePreview.fastest_route.distance_km} km)`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(fastFlat),
            width: 4,
            material: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.85),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });
      }
      if (routePreview.primary_route?.coordinates?.length) {
        const priPts = routePreview.primary_route.coordinates;
        const priFlat = priPts.flatMap((pt) => [pt[0], pt[1]]);
        viewer.entities.add({
          name: `Recommended Emergency Route: ${routePreview.start_name} → ${routePreview.end_name}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(priFlat),
            width: 8,
            material: new Cesium.PolylineGlowMaterialProperty({
              glowPower: 0.45,
              color: Cesium.Color.fromCssColorString('#10b981'),
            }),
            clampToGround: true,
            classificationType: Cesium.ClassificationType.BOTH,
          },
        });

        if (animateRoute && priPts.length >= 2) {
          const animPos = new Cesium.CallbackProperty(() => {
            const frac = ((performance.now() / 1000) * 0.085) % 1;
            const exact = frac * (priPts.length - 1);
            const i0 = Math.floor(exact);
            const i1 = Math.min(priPts.length - 1, i0 + 1);
            const alpha = exact - i0;
            const lon = priPts[i0][0] + (priPts[i1][0] - priPts[i0][0]) * alpha;
            const lat = priPts[i0][1] + (priPts[i1][1] - priPts[i0][1]) * alpha;
            return Cesium.Cartesian3.fromDegrees(lon, lat, 28);
          }, false);

          viewer.entities.add({
            name: 'Emergency Dispatch Unit (Animated)',
            position: animPos as any,
            point: {
              pixelSize: 13,
              color: Cesium.Color.fromCssColorString('#ef4444'),
              outlineColor: Cesium.Color.WHITE,
              outlineWidth: 2.5,
              heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
            },
            label: {
              text: '🚑 Dispatch',
              font: '700 10px Inter, sans-serif',
              fillColor: Cesium.Color.WHITE,
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 2,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              pixelOffset: new Cesium.Cartesian2(0, -12),
              heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
            },
          });
        }
      }
    }

    // 7b. Selected Building Visual Highlight Beacon Ring
    if (inspectedBuilding) {
      const selRing = buildWaterPolygonDeg(inspectedBuilding.longitude, inspectedBuilding.latitude, 42, 0);
      viewer.entities.add({
        name: `Selected: ${inspectedBuilding.name}`,
        polygon: {
          hierarchy: Cesium.Cartesian3.fromDegreesArray(selRing),
          material: Cesium.Color.fromCssColorString('#facc15').withAlpha(0.32),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString('#fde047'),
          classificationType: Cesium.ClassificationType.BOTH,
        },
        position: Cesium.Cartesian3.fromDegrees(inspectedBuilding.longitude, inspectedBuilding.latitude, 45),
        point: {
          pixelSize: 12,
          color: Cesium.Color.fromCssColorString('#fde047'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
        },
      });
    }

    // 8. Location Search Marker
    if (searchPin) {
      viewer.entities.add({
        name: `Search Target: ${searchPin.name}`,
        position: Cesium.Cartesian3.fromDegrees(searchPin.lon, searchPin.lat, 40),
        point: {
          pixelSize: 13,
          color: Cesium.Color.fromCssColorString('#22d3ee'),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2.5,
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
        },
        label: {
          text: searchPin.name,
          font: '700 11px Inter, sans-serif',
          fillColor: Cesium.Color.fromCssColorString('#22d3ee'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2.5,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -14),
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
        },
      });
    }

    if (lastCityRef.current !== twin.city.name) {
      lastCityRef.current = twin.city.name;
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(twin.city.longitude, twin.city.latitude - 0.043, 6800),
        orientation: {
          heading: Cesium.Math.toRadians(14),
          pitch: Cesium.Math.toRadians(-34),
          roll: 0,
        },
        duration: 1.0,
      });
    }
  }, [
    twin,
    risk,
    routePreview,
    importantLocations,
    facilities,
    activeLayers,
    mapMode,
    searchPin,
    inspectedBuilding,
    undergroundMode,
    showDrainageVectors,
    animateRoute,
    ionStatus.osmBuildingsLoaded,
    ionStatus.photorealisticLoaded,
  ]);

  const handleSearchLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2 || !twin) return;
    setSearching(true);
    try {
      const res = await api.geocode(searchQuery.trim(), twin.city.name);
      setSearchResults(res.results || []);
    } finally {
      setSearching(false);
    }
  };

  const flyToLocation = (name: string, lat: number, lon: number) => {
    setSearchPin({ name, lat, lon });
    setSearchResults([]);
    const viewer = viewerRef.current;
    if (viewer && !viewer.isDestroyed()) {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(lon, lat - 0.012, 1650),
        orientation: {
          heading: Cesium.Math.toRadians(10),
          pitch: Cesium.Math.toRadians(-36),
          roll: 0,
        },
        duration: 1.0,
      });
    }
  };

  const handleZoom = (direction: 'in' | 'out') => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const height = viewer.camera.positionCartographic.height;
    const step = Math.max(250, height * 0.32);
    if (direction === 'in') {
      if (height > 180) viewer.camera.zoomIn(Math.min(step, height - 160));
    } else {
      viewer.camera.zoomOut(step);
    }
  };

  const handleRotate = (degDelta: number) => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    viewer.camera.setView({
      orientation: {
        heading: viewer.camera.heading + Cesium.Math.toRadians(degDelta),
        pitch: viewer.camera.pitch,
        roll: viewer.camera.roll,
      },
    });
  };

  const handleTilt = (degDelta: number) => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const nextPitch = Math.max(
      Cesium.Math.toRadians(-89),
      Math.min(Cesium.Math.toRadians(-10), viewer.camera.pitch + Cesium.Math.toRadians(degDelta))
    );
    viewer.camera.setView({
      orientation: {
        heading: viewer.camera.heading,
        pitch: nextPitch,
        roll: viewer.camera.roll,
      },
    });
  };

  const handleRecenter = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed() || !twin) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(twin.city.longitude, twin.city.latitude - 0.043, 6800),
      orientation: {
        heading: Cesium.Math.toRadians(14),
        pitch: Cesium.Math.toRadians(-34),
        roll: 0,
      },
      duration: 0.9,
    });
  };

  const topZone = risk?.zones?.[0];

  return (
    <div
      ref={wrapperRef}
      className={`relative w-full overflow-hidden rounded-2xl glass-panel ${isFullscreen ? 'h-screen w-screen rounded-none' : heightClass}`}
    >
      <div ref={containerRef} className={`h-full w-full ${inspectMode ? 'cursor-crosshair' : ''}`} />

      {/* Feature 3: Visual Weather FX Overlay (visually illustrates active rain/scenario, separate from measured API readout) */}
      {weatherFx && (simulationRainfall > 5 || (weather?.rainfall_1h_mm ?? 0) > 0.2) && (
        <div
          className="pointer-events-none absolute inset-0 z-[5]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(108deg, rgba(125,211,252,0.16) 0px, rgba(125,211,252,0.16) 1px, transparent 1px, transparent 14px)',
            opacity: Math.min(0.42, 0.14 + simulationRainfall / 450),
          }}
        >
          <span className="absolute right-3 top-12 rounded-md border border-cyan-400/30 bg-navy-950/80 px-2 py-0.5 text-[9px] text-cyan-200">
            Visual FX Only • Measured Rain: {weather?.rainfall_1h_mm ?? 0} mm/1h
          </span>
        </div>
      )}

      {/* Top-Left Map Mode Pills & Search Bar */}
      <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-175px)]">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-navy-950/88 p-1 backdrop-blur-md border border-cyan-400/25 shadow-lg">
          {(
            [
              ...(ionStatus.photorealisticLoaded ? [{ id: 'photorealistic', label: 'Photorealistic 3D' }] : []),
              { id: 'satellite', label: 'Satellite' },
              { id: 'street', label: 'Street' },
              { id: 'terrain', label: 'Terrain' },
            ] as Array<{ id: MapStyleMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMapMode(tab.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                mapMode === tab.id
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setTerrainMode((m) => (m === 'cesium_world' ? 'ellipsoid' : 'cesium_world'))}
            title="Toggle Cesium World Terrain vs Ellipsoid"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
              terrainMode === 'cesium_world' && ionStatus.worldTerrainLoaded
                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Mountain className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{terrainMode === 'cesium_world' && ionStatus.worldTerrainLoaded ? 'World DEM' : 'Ellipsoid'}</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectMode((v) => !v)}
            title="Building Inspection Mode — Click any 3D building to inspect flood exposure"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              inspectMode
                ? 'bg-violet-500/35 text-violet-100 border border-violet-400/50'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Inspect</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            title="Toggle Twin Layers"
            className={`rounded-lg p-1.5 transition ${
              showLayerMenu ? 'bg-cyan-500/25 text-cyan-300' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setNightMode((v) => !v)}
            title="Dynamic Day / Night Solar Lighting"
            className={`rounded-lg p-1.5 transition ${
              nightMode ? 'bg-indigo-500/35 text-indigo-200 border border-indigo-400/40' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {nightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setWeatherFx((v) => !v)}
            title="Toggle Visual Rain FX Overlay"
            className={`rounded-lg p-1.5 transition ${
              weatherFx ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400 hover:bg-white/10'
            }`}
          >
            <CloudRain className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setUndergroundMode((v) => !v)}
            title="Terrain Cutaway & Underground Drainage Channels"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
              undergroundMode ? 'bg-cyan-500/30 text-cyan-100 border border-cyan-400/45' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Cutaway</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDrainageVectors((v) => !v)}
            title="3D Terrain Slope & Drainage Flow Arrows"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
              showDrainageVectors ? 'bg-amber-500/30 text-amber-200 border border-amber-400/45' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Slope</span>
          </button>

          <button
            type="button"
            onClick={() => setTourStep((prev) => (prev === null ? 0 : null))}
            title="Guided AI Camera Tour across Risk Zones, Buildings & Routes"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              tourStep !== null ? 'bg-violet-500/35 text-violet-100 border border-violet-400/50' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden md:inline">AI Tour</span>
          </button>

          <button
            type="button"
            onClick={() => setShowColorLegend((v) => !v)}
            title="Photorealistic 3D Color Key (What Red & other colors mean)"
            className={`rounded-lg p-1.5 transition ${
              showColorLegend ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Location Search Overlay */}
        <form onSubmit={handleSearchLocation} className="relative flex items-center">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${twin?.city.name || 'Bengaluru'} place...`}
            className="w-40 sm:w-48 rounded-xl border border-cyan-400/30 bg-navy-950/88 pl-2.5 pr-7 py-1.5 text-[11px] text-white placeholder-slate-400 backdrop-blur-md focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="absolute right-2 text-cyan-300 hover:text-white"
            title="Search Location"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          {searchResults.length > 0 && (
            <div className="absolute left-0 top-9 z-40 w-64 rounded-xl border border-cyan-500/35 bg-navy-950/95 p-1.5 text-[11px] shadow-2xl backdrop-blur-md">
              {searchResults.map((r, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => flyToLocation(r.display_name.split(',')[0], r.latitude, r.longitude)}
                  className="flex w-full items-center gap-1.5 truncate rounded-lg px-2 py-1 text-left text-slate-200 hover:bg-cyan-500/20"
                >
                  <MapPin className="h-3 w-3 shrink-0 text-cyan-400" />
                  <span className="truncate">{r.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </form>
      </div>

      {/* Cesium ion / Imagery Provider Notice Banner */}
      {(ionStatus.errorMessage || imageryState.status === 'error' || imageryState.status === 'fallback') && !bannerDismissed && (
        <div className="absolute left-3 top-14 z-20 max-w-md rounded-xl border border-amber-400/45 bg-navy-950/92 px-3 py-2 text-[11px] text-amber-200 shadow-xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <div>
                <div className="font-semibold text-amber-300">
                  {imageryState.status === 'error'
                    ? 'Map Imagery Error'
                    : `Fallback Map Active — ${imageryState.providerName}`}
                </div>
                <p className="mt-0.5 leading-snug text-slate-300">
                  {imageryState.detail || ionStatus.errorMessage}
                </p>
              </div>
            </div>
            <button onClick={() => setBannerDismissed(true)} className="rounded p-0.5 text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Layer Dropdown Menu */}
      {showLayerMenu && (
        <div className="absolute left-3 top-14 z-30 w-60 rounded-xl glass-panel p-3 text-xs shadow-2xl">
          <p className="mb-2 font-semibold uppercase tracking-wider text-cyan-300">Active 3D Twin Layers</p>
          {[
            { id: 'cesium_buildings', label: 'Photorealistic / Cesium 3D Tiles' },
            { id: 'buildings', label: 'Building Risk Colors (R/O/G)' },
            { id: 'flood_spread', label: 'Translucent Flood Water' },
            { id: 'risk_zones', label: 'Risk Heatmap Zones' },
            { id: 'roads', label: 'Road Network (OSM)' },
            { id: 'routes', label: 'Emergency Routes & Hospitals' },
          ].map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center justify-between py-1 text-slate-200 hover:text-cyan-200">
              <span>{l.label}</span>
              <input
                type="checkbox"
                checked={activeLayers.includes(l.id)}
                onChange={() => onToggleLayer(l.id)}
                className="accent-cyan-400"
              />
            </label>
          ))}
        </div>
      )}

      {/* Top-Right Verified Provider Badge, Fullscreen & Compass */}
      <div className="pointer-events-auto absolute right-3 top-3 z-20 flex items-center gap-1.5">
        <span
          title={imageryState.detail || imageryState.providerName}
          className={`hidden sm:inline rounded-lg border px-2 py-1 text-[10px] font-semibold backdrop-blur-md ${
            imageryState.status === 'error'
              ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
              : imageryState.status === 'fallback'
              ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
              : imageryState.status === 'connected'
              ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
              : 'border-cyan-400/40 bg-navy-950/80 text-cyan-200'
          }`}
        >
          {imageryState.providerName}
        </span>
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen 3D Twin'}
          className="flex h-8 w-8 items-center justify-center rounded-xl glass-panel border-cyan-400/30 text-cyan-200 hover:bg-cyan-500/20"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <div className="flex h-8 w-8 items-center justify-center rounded-full glass-panel border-cyan-400/30">
          <Compass className="h-4 w-4 text-cyan-300" />
        </div>
      </div>

      {/* Left Vertical Camera Controls */}
      <div className="absolute left-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-xl bg-navy-950/88 p-1.5 backdrop-blur-md border border-cyan-400/25 shadow-lg">
        <button type="button" onClick={() => handleZoom('in')} title="Zoom In" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => handleZoom('out')} title="Zoom Out" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <Minus className="h-3.5 w-3.5" />
        </button>
        <div className="my-0.5 h-px bg-slate-700/70" />
        <button type="button" onClick={() => handleRotate(-18)} title="Rotate Left" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => handleRotate(18)} title="Rotate Right" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => handleTilt(8)} title="Tilt Up" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={() => handleTilt(-8)} title="Tilt Down" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <div className="my-0.5 h-px bg-slate-700/70" />
        <button type="button" onClick={handleRecenter} title="Reset Camera" className="rounded-lg p-1 text-slate-200 hover:bg-cyan-500/20 hover:text-cyan-300">
          <LocateFixed className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setIs2D((v) => !v)}
          title="Switch 3D / 2D"
          className="rounded-lg px-1 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/20"
        >
          {is2D ? '3D' : '2D'}
        </button>
      </div>

      {/* Underground Cutaway Notice Banner */}
      {undergroundMode && (
        <div className="absolute left-3 top-24 z-20 max-w-md rounded-xl border border-cyan-400/45 bg-navy-950/92 px-3 py-2 text-[11px] text-cyan-100 shadow-xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold text-cyan-300">Subsurface Drainage Cutaway Active</div>
              <p className="mt-0.5 leading-snug text-slate-300">
                Showing OpenStreetMap open storm drains (`K100`/`K109`, cyan arrows). Municipal enclosed underground sewer/pipe CAD blueprints are <strong>DATA UNAVAILABLE</strong> without utility GIS access.
              </p>
            </div>
            <button onClick={() => setUndergroundMode(false)} className="text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Photorealistic 3D Color Key Popover */}
      {showColorLegend && (
        <div className="absolute right-3 top-14 z-30 w-64 rounded-2xl border border-cyan-400/40 bg-navy-950/95 p-3 text-[11px] shadow-2xl backdrop-blur-md space-y-1.5">
          <div className="flex items-center justify-between font-semibold text-cyan-300">
            <span>Photorealistic 3D Color Guide</span>
            <button onClick={() => setShowColorLegend(false)} className="text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0" /><span><strong>Red:</strong> High Flood Risk Zones, High-Risk Buildings &amp; Hazardous Roads</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-orange-500 shrink-0" /><span><strong>Orange:</strong> Medium Risk Basins &amp; Moderate Exposure</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" /><span><strong>Green:</strong> Low Risk Zones, Safe Shelters &amp; Recommended Route</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-sky-500 shrink-0" /><span><strong>Blue / Cyan:</strong> Translucent Flood Spread, Lakes, Drains &amp; Bridges</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-pink-500 shrink-0" /><span><strong>Pink:</strong> Verified Hospitals &amp; Clinics (OSM)</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-yellow-400 shrink-0" /><span><strong>Yellow:</strong> Schools, Selected Building Ring &amp; Slope Vectors</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-purple-500 shrink-0" /><span><strong>Violet:</strong> Alternative Comparison Route</span></div>
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-slate-500 shrink-0" /><span><strong>Grey:</strong> Insufficient Elevation / Risk Data</span></div>
        </div>
      )}

      {/* Critical Infrastructure Click Card (Hospital / School / Bridge / Shelter) */}
      {inspectedInfra && (
        <div className="absolute right-3 top-14 z-30 w-72 rounded-2xl border border-cyan-400/45 bg-navy-950/94 p-3.5 text-xs shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-white line-clamp-1">{inspectedInfra.name}</div>
              <div className="text-[10px] text-cyan-300 uppercase mt-0.5">
                {inspectedInfra.category} • {inspectedInfra.data_source || 'OpenStreetMap'}
              </div>
            </div>
            <button onClick={() => setInspectedInfra(null)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 space-y-1 text-[11px] text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Coordinates:</span>
              <span className="font-mono text-[10px] text-cyan-200">{inspectedInfra.latitude}, {inspectedInfra.longitude}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Nearest Sector:</span>
              <span className="text-white">{inspectedInfra.nearest_zone || 'Bengaluru'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Hazard Exposure:</span>
              <span className="font-bold text-cyan-300">
                {inspectedInfra.risk_level || 'INSUFFICIENT DATA'} ({inspectedInfra.estimated_depth_m ?? 0} m)
              </span>
            </div>
            {inspectedInfra.address && (
              <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 truncate">
                Address: {inspectedInfra.address}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AI Camera Tour Floating Narration Controls */}
      {tourStep !== null && tourStops[tourStep] && (
        <div className="absolute bottom-14 left-1/2 z-30 w-[92%] max-w-lg -translate-x-1/2 rounded-2xl border border-violet-400/50 bg-navy-950/95 p-3 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              AI Camera Tour ({tourStep + 1}/{tourStops.length}): {tourStops[tourStep].title}
            </span>
            <button onClick={() => setTourStep(null)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-300">{tourStops[tourStep].desc}</p>
          <div className="mt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTourStep((s) => ((s ?? 0) - 1 + tourStops.length) % tourStops.length)}
              className="rounded-lg border border-slate-700 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            >
              Prev Stop
            </button>
            <button
              type="button"
              onClick={() => setTourStep((s) => ((s ?? 0) + 1) % tourStops.length)}
              className="rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 px-3 py-1 text-[11px] font-semibold text-white"
            >
              Next Stop
            </button>
          </div>
        </div>
      )}

      {/* Building Risk Inspection Card (on click of 3D building) */}
      {inspectedBuilding && (
        <div className="absolute right-3 top-14 z-30 w-72 rounded-2xl border border-cyan-400/45 bg-navy-950/94 p-3.5 text-xs shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-cyan-300" />
                <span className="font-bold text-white line-clamp-1">{inspectedBuilding.name}</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                ID: {inspectedBuilding.id} • {inspectedBuilding.sourceLabel}
              </div>
            </div>
            <button onClick={() => setInspectedBuilding(null)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/5 px-2.5 py-1.5 border border-slate-800">
            <span className="text-[11px] text-slate-300">Risk Classification</span>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                inspectedBuilding.riskLevel === 'HIGH'
                  ? 'bg-rose-500/25 text-rose-300 border border-rose-400/50'
                  : inspectedBuilding.riskLevel === 'MEDIUM'
                  ? 'bg-orange-500/25 text-orange-300 border border-orange-400/50'
                  : inspectedBuilding.riskLevel === 'LOW'
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                  : 'bg-slate-600/30 text-slate-300 border border-slate-500/40'
              }`}
            >
              {inspectedBuilding.riskLevel}
              {inspectedBuilding.riskScore !== null ? ` (${inspectedBuilding.riskScore}/100)` : ''}
            </span>
          </div>

          <div className="mt-2 space-y-1 text-[11px] text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Coordinates:</span>
              <span className="font-mono text-[10px] text-cyan-200">
                {inspectedBuilding.latitude}, {inspectedBuilding.longitude}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Basin / Zone:</span>
              <span className="text-white">{inspectedBuilding.nearestZone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">DEM Elevation / Height:</span>
              <span className="text-white">
                {inspectedBuilding.elevationM !== null ? `${inspectedBuilding.elevationM} m` : 'N/A'} /{' '}
                {inspectedBuilding.heightM !== null ? `${inspectedBuilding.heightM} m` : 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Est. Flood Exposure:</span>
              <span className={inspectedBuilding.estimatedDepthM > 0 ? 'font-bold text-rose-300' : 'text-emerald-300'}>
                {inspectedBuilding.estimatedDepthM > 0
                  ? `${inspectedBuilding.estimatedDepthM} m (Illustrative)`
                  : '0.0 m (Observed Dry)'}
              </span>
            </div>
            <div className="pt-1 border-t border-slate-800">
              <div className="text-slate-400">Nearest Road Access:</div>
              <div className="text-white truncate">{inspectedBuilding.nearestRoad}</div>
              <div className="text-[10px] text-cyan-300">
                {inspectedBuilding.nearestRoadDistM !== null ? `${inspectedBuilding.nearestRoadDistM} m away • ` : ''}
                {inspectedBuilding.nearestRoadStatus}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Center City Risk Callout Pill */}
      {risk && !inspectedBuilding && (
        <div className="pointer-events-none absolute left-1/2 top-14 sm:top-4 z-10 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-xl bg-navy-950/88 px-3.5 py-1.5 backdrop-blur-md border border-cyan-500/40 shadow-lg">
            <AlertTriangle
              className={`h-4 w-4 ${
                risk.overall_risk_level === 'HIGH'
                  ? 'text-rose-400'
                  : risk.overall_risk_level === 'MEDIUM'
                  ? 'text-orange-400'
                  : 'text-emerald-400'
              }`}
            />
            <div className="leading-tight">
              <div className="text-xs font-semibold text-white">{risk.city}</div>
              <div
                className={`text-[10px] font-bold ${
                  risk.overall_risk_level === 'HIGH'
                    ? 'text-rose-400'
                    : risk.overall_risk_level === 'MEDIUM'
                    ? 'text-orange-400'
                    : 'text-emerald-400'
                }`}
              >
                {risk.overall_risk_level} ({risk.overall_risk_score !== null ? `${risk.overall_risk_score}/100` : 'N/A'})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right-Bottom Affected Area Callout + Building Risk Legend */}
      {twin && risk && (
        <div className="absolute bottom-14 right-3 z-10 w-60 rounded-xl glass-panel p-3 shadow-2xl border-cyan-400/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-cyan-300" />
              Twin Impact
            </span>
            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
              {topZone?.zone_name || twin.city.name}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-300">
            <span className="font-semibold text-cyan-300">{twin.simulation.affected_buildings_count}</span> Buildings •{' '}
            <span className="font-semibold text-violet-300">{twin.simulation.affected_roads_count}</span> Roads
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Spread: {twin.simulation.affected_area_km2} km² • Peak {twin.simulation.simulated_water_level_m} m
          </p>
          <div className="mt-1.5 flex items-center gap-2 text-[9px] text-slate-300 border-t border-slate-800 pt-1.5">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" />High</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" />Med</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />Low</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-500" />N/A</span>
          </div>
          {onNavigateDetails && (
            <button
              type="button"
              onClick={onNavigateDetails}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-blue-600/80 to-violet-600/80 py-1.5 text-xs font-medium text-white hover:from-blue-500 hover:to-violet-500 transition"
            >
              Inspect Full Twin <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Bottom-Left Floating What-If Flood Simulation Slider with Play / Pause / Reset */}
      {showFloatingSimulationBar && (
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2.5 rounded-xl glass-panel px-3 py-2 border-cyan-400/30">
          <button
            type="button"
            onClick={() => setSimPlaying((p) => !p)}
            title={simPlaying ? 'Pause Flood Timeline' : 'Play Flood Spread Timeline'}
            className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 p-1 text-cyan-200 hover:bg-cyan-500/35"
          >
            {simPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSimPlaying(false);
              onSimulationRainfallChange(weather?.rainfall_24h_mm ?? 0);
            }}
            title="Reset to Observed Weather"
            className="rounded-lg border border-slate-700 bg-navy-950 p-1 text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <Waves className="h-4 w-4 text-cyan-400" />
            <span className="hidden sm:inline">What-If Rain</span>
          </div>
          <input
            type="range"
            min={0}
            max={250}
            step={5}
            value={simulationRainfall}
            onChange={(e) => onSimulationRainfallChange(Number(e.target.value))}
            className="h-1.5 w-24 sm:w-28 cursor-pointer accent-cyan-400"
          />
          <span className="text-xs font-semibold text-white min-w-[54px]">
            {simulationRainfall} mm
          </span>
        </div>
      )}
    </div>
  );
};
