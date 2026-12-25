import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { RiskZone, RoutePlanData } from '../types';

interface RouteMap2DProps {
  centerLat: number;
  centerLon: number;
  routeData: RoutePlanData | null;
  zones?: RiskZone[];
  facilities?: Array<{ name: string; category: string; latitude: number; longitude: number }>;
  heightClass?: string;
  compact?: boolean;
  animateDispatch?: boolean;
  onSelectZone?: (zone: RiskZone) => void;
}

type TileStyle = 'dark_street' | 'satellite' | 'topo';

const TILE_CONFIGS: Record<
  TileStyle,
  { url: string; fallbackUrl?: string; maxNativeZoom: number; attribution: string; filter?: string }
> = {
  dark_street: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    fallbackUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    maxNativeZoom: 18,
    attribution: '&copy; OpenStreetMap contributors',
    filter: 'invert(92%) hue-rotate(185deg) brightness(88%) contrast(108%) saturate(125%)',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxNativeZoom: 17,
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
  },
  topo: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    maxNativeZoom: 16,
    attribution: 'Tiles &copy; Esri / DEM Topographic',
    filter: 'invert(90%) hue-rotate(180deg) brightness(86%) contrast(106%)',
  },
};

export const RouteMap2D: React.FC<RouteMap2DProps> = ({
  centerLat,
  centerLon,
  routeData,
  zones = [],
  facilities = [],
  heightClass = 'h-44',
  compact = false,
  animateDispatch = true,
  onSelectZone,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const animTimerRef = useRef<number | null>(null);
  const [tileStyle, setTileStyle] = useState<TileStyle>('dark_street');
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [centerLat, centerLon],
      zoom: compact ? 10 : 11,
      zoomControl: !compact,
      attributionControl: !compact,
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(mapElRef.current);
    const tId = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(tId);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Switch watermark-free Esri tile layers cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = TILE_CONFIGS[tileStyle];
    const tl = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: 19,
    }).addTo(map);
    let switchedFallback = false;
    tl.on('tileerror', () => {
      if (!switchedFallback && cfg.fallbackUrl && mapRef.current) {
        switchedFallback = true;
        tl.setUrl(cfg.fallbackUrl);
      }
    });

    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = cfg.filter || 'none';
    }
    tileLayerRef.current = tl;
  }, [tileStyle]);

  useEffect(() => {
    const map = mapRef.current;
    const lg = layerGroupRef.current;
    if (!map || !lg) return;

    lg.clearLayers();
    const bounds = L.latLngBounds([]);

    // Draw all city risk zones (Red = HIGH, Orange = MEDIUM, Green = LOW)
    for (const z of zones) {
      const color =
        z.risk_level === 'HIGH' ? '#ef4444' : z.risk_level === 'MEDIUM' ? '#f97316' : '#10b981';
      const latlngs = z.polygon.map((p) => [p[1], p[0]] as [number, number]);
      const poly = L.polygon(latlngs, {
        color,
        weight: z.risk_level === 'HIGH' ? 2.4 : 1.6,
        fillColor: color,
        fillOpacity: z.risk_level === 'HIGH' ? 0.38 : z.risk_level === 'MEDIUM' ? 0.28 : 0.16,
      })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;min-width:165px">
            <strong style="color:#0f172a">${z.zone_name}</strong><br/>
            <span style="font-weight:700;color:${color}">${z.risk_level} RISK (${z.risk_score}/100)</span><br/>
            Elev: ${z.elevation_m} m &bull; Est. Depth: ${z.inundation_depth_m} m<br/>
            Area: ${z.affected_area_km2} km&sup2; &bull; ${z.affected_buildings} Bldgs / ${z.affected_roads} Roads
          </div>`
        )
        .on('click', () => onSelectZoneRef.current?.(z))
        .addTo(lg);

      L.circleMarker([z.latitude, z.longitude], {
        radius: z.risk_level === 'HIGH' ? 6 : 4,
        color: '#ffffff',
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.95,
      })
        .bindTooltip(`${z.zone_name}: ${z.risk_score}/100 (${z.risk_level})`, {
          direction: 'top',
        })
        .on('click', () => onSelectZoneRef.current?.(z))
        .addTo(lg);

      bounds.extend(poly.getBounds());
    }

    // Facilities (Hospitals / Safe Shelters)
    for (const fac of facilities.slice(0, 20)) {
      const col = fac.category === 'hospital' || fac.category === 'clinic' ? '#ec4899' : '#10b981';
      L.circleMarker([fac.latitude, fac.longitude], {
        radius: 5,
        color: '#ffffff',
        weight: 1,
        fillColor: col,
        fillOpacity: 0.9,
      })
        .bindTooltip(`${fac.name} (${fac.category})`)
        .addTo(lg);
    }

    // Blocked road segments with red hazard border + incident callout
    for (const seg of routeData?.blocked_segments || []) {
      const pts = seg.coordinates.map((c) => [c[1], c[0]] as [number, number]);
      L.polyline(pts, { color: '#ef4444', weight: 7, opacity: 0.32 }).addTo(lg);
      L.polyline(pts, { color: '#f43f5e', weight: 3.5, dashArray: '6, 6', opacity: 0.95 })
        .bindPopup(`Hazard / Flood-Risk Segment: ${seg.road_name} (${Math.round(seg.hazard_score * 100)}%)`)
        .addTo(lg);
      const mid = pts[Math.floor(pts.length / 2)];
      if (mid) {
        L.circleMarker(mid, { radius: 8, color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.45 })
          .bindTooltip(`Hazard Alert: ${seg.road_name}`)
          .addTo(lg);
      }
    }

    // Alternative / Shortest route (violet dashed)
    if (routeData?.alternative_route?.coordinates?.length) {
      const altPts = routeData.alternative_route.coordinates.map((c) => [c[1], c[0]] as [number, number]);
      L.polyline(altPts, { color: '#a855f7', weight: 3.5, dashArray: '8, 6', opacity: 0.9 })
        .bindPopup(
          `Alternative Route: ${routeData.alternative_route.distance_km} km (${routeData.alternative_route.estimated_minutes} min)`
        )
        .addTo(lg);
    }

    if (animTimerRef.current) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }

    // Primary / Safest A* emergency route (electric blue/cyan double glow + moving rescue unit)
    if (routeData?.primary_route?.coordinates?.length) {
      const priPts = routeData.primary_route.coordinates.map((c) => [c[1], c[0]] as [number, number]);
      L.polyline(priPts, { color: '#0284c7', weight: 9, opacity: 0.35 }).addTo(lg);
      const poly = L.polyline(priPts, { color: '#22d3ee', weight: 4.5, opacity: 0.98 })
        .bindPopup(
          `Recommended Route: ${routeData.primary_route.distance_km} km (${routeData.primary_route.estimated_minutes} min)`
        )
        .addTo(lg);

      const startPt = priPts[0];
      const endPt = priPts[priPts.length - 1];
      L.circleMarker(startPt, { radius: 6, color: '#22c55e', fillColor: '#22c55e', fillOpacity: 1 })
        .bindTooltip(`Start: ${routeData.start_name}`)
        .addTo(lg);
      L.circleMarker(endPt, { radius: 6, color: '#f43f5e', fillColor: '#f43f5e', fillOpacity: 1 })
        .bindTooltip(`Destination: ${routeData.end_name}`)
        .addTo(lg);

      if (!compact && animateDispatch && priPts.length >= 2) {
        const vehicle = L.circleMarker(priPts[0], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#ef4444',
          fillOpacity: 1,
        })
          .bindTooltip('Emergency Dispatch Unit (Simulated Path)')
          .addTo(lg);

        let step = 0;
        animTimerRef.current = window.setInterval(() => {
          step = (step + 1) % priPts.length;
          vehicle.setLatLng(priPts[step]);
        }, 120);
      }

      map.fitBounds(poly.getBounds().pad(0.18));
    } else if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.12));
    } else {
      map.setView([centerLat, centerLon], compact ? 10 : 11);
    }

    return () => {
      if (animTimerRef.current) {
        window.clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      }
    };
  }, [centerLat, centerLon, routeData, zones, facilities, compact, animateDispatch]);

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-cyan-400/25 ${heightClass}`}>
      <div ref={mapElRef} className="h-full w-full" />
      {!compact && (
        <div className="pointer-events-auto absolute right-2.5 top-2.5 z-[500] flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-navy-950/90 p-1 text-[10px] backdrop-blur-md shadow-lg">
          {(
            [
              { id: 'dark_street', label: 'Dark Street' },
              { id: 'satellite', label: 'Satellite' },
              { id: 'topo', label: 'Terrain' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setTileStyle(mode.id)}
              className={`rounded px-2 py-0.5 font-semibold transition ${
                tileStyle === mode.id
                  ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      )}
      {!compact && routeData?.primary_route && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-xl border border-cyan-400/45 bg-navy-950/92 px-3 py-2 text-[11px] backdrop-blur-md shadow-xl">
          <div className="font-bold text-cyan-300">RECOMMENDED DETOUR — FLOOD AWARE</div>
          <div className="text-white mt-0.5">
            {routeData.primary_route.distance_km} km • Est. {routeData.primary_route.estimated_minutes} min •{' '}
            <span className="text-emerald-300">{routeData.avoided_hazards} hazard zones weighted</span>
          </div>
        </div>
      )}
    </div>
  );
};
