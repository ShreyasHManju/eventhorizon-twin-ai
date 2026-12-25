import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { DigitalTwinData } from '../types';

interface ThreeSceneProps {
  twin: DigitalTwinData;
  waterLevelM: number;
  rainfallMm: number;
}

const RainParticles: React.FC<{ intensity: number }> = ({ intensity }) => {
  const pointsRef = useRef<THREE.Points>(null);
  const count = Math.min(900, Math.max(60, Math.floor(intensity * 3.5)));

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 24;
      arr[i * 3 + 1] = Math.random() * 12;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    if (!pointsRef.current) return;
    const pos = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = pos.getY(i) - delta * (6 + intensity * 0.04);
      if (y < 0.2) y = 12;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  });

  if (intensity <= 1) return null;

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#38bdf8" size={0.09} transparent opacity={0.65} />
    </points>
  );
};

const AnimatedWaterPlane: React.FC<{ waterHeight: number }> = ({ waterHeight }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    meshRef.current.position.y = waterHeight + Math.sin(clock.getElapsedTime() * 1.8) * 0.04;
  });

  if (waterHeight <= 0.05) return null;

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, waterHeight, 0]}>
      <planeGeometry args={[22, 22, 32, 32]} />
      <meshStandardMaterial
        color="#06b6d4"
        transparent
        opacity={0.48}
        roughness={0.15}
        metalness={0.35}
        emissive="#0e7490"
        emissiveIntensity={0.35}
      />
    </mesh>
  );
};

const DigitalTwinMeshScene: React.FC<ThreeSceneProps> = ({ twin, waterLevelM, rainfallMm }) => {
  const cityLat = twin.city.latitude;
  const cityLon = twin.city.longitude;
  const affectedSet = useMemo(
    () => new Set((twin.simulation?.affected_buildings || []).map((b: any) => b.osm_id)),
    [twin]
  );

  const normalizedBuildings = useMemo(() => {
    return (twin.buildings || []).slice(0, 72).map((b) => {
      const x = (b.longitude - cityLon) * 180;
      const z = -(b.latitude - cityLat) * 180;
      const h = Math.max(0.35, Math.min(2.8, b.height_m / 15));
      const baseElev = ((b.elevation_m - twin.city.elevation_m) / 30) * 0.6;
      const isAffected = affectedSet.has(b.osm_id);
      return { id: b.osm_id, x, z, h, baseElev, isAffected };
    });
  }, [twin, cityLat, cityLon, affectedSet]);

  const waterSceneY = Math.min(1.6, Math.max(0.05, waterLevelM * 0.45));

  return (
    <>
      <PerspectiveCamera makeDefault position={[10, 8, 12]} fov={45} />
      <OrbitControls enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.1} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[12, 18, 10]} intensity={1.1} color="#93c5fd" />
      <pointLight position={[-8, 6, -8]} intensity={0.8} color="#a855f7" />

      {/* Ground Terrain Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.15, 0]}>
        <planeGeometry args={[24, 24, 24, 24]} />
        <meshStandardMaterial color="#0b1532" roughness={0.85} metalness={0.15} wireframe={false} />
      </mesh>
      <gridHelper args={[24, 24, '#1e3a8a', '#0f2147']} position={[0, -0.14, 0]} />

      {/* 3D Zone Elevation Pads */}
      {(twin.risk_zones || []).map((z) => {
        const zx = (z.longitude - cityLon) * 180;
        const zz = -(z.latitude - cityLat) * 180;
        const color = z.risk_level === 'HIGH' ? '#ef4444' : z.risk_level === 'MEDIUM' ? '#f59e0b' : '#10b981';
        return (
          <mesh key={z.zone_name} position={[zx, -0.08, zz]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.3, 24]} />
            <meshBasicMaterial color={color} transparent opacity={0.35} />
          </mesh>
        );
      })}

      {/* OSM Buildings */}
      {normalizedBuildings.map((b) => (
        <mesh key={b.id} position={[b.x, b.baseElev + b.h / 2, b.z]}>
          <boxGeometry args={[0.38, b.h, 0.38]} />
          <meshStandardMaterial
            color={b.isAffected ? '#f43f5e' : '#3b82f6'}
            emissive={b.isAffected ? '#991b1b' : '#1d4ed8'}
            emissiveIntensity={b.isAffected ? 0.45 : 0.2}
            roughness={0.35}
            metalness={0.5}
          />
        </mesh>
      ))}

      <AnimatedWaterPlane waterHeight={waterSceneY} />
      <RainParticles intensity={rainfallMm} />
    </>
  );
};

export const ThreeFloodSimulation: React.FC<{
  twin: DigitalTwinData | null;
  heightClass?: string;
}> = ({ twin, heightClass = 'h-[340px]' }) => {
  if (!twin) {
    return (
      <div className={`flex items-center justify-center rounded-2xl glass-panel ${heightClass} text-sm text-slate-400`}>
        Loading 3D Simulation Mesh...
      </div>
    );
  }
  return (
    <div className={`relative w-full overflow-hidden rounded-2xl glass-panel ${heightClass}`}>
      <Canvas>
        <color attach="background" args={['#050a18']} />
        <DigitalTwinMeshScene
          twin={twin}
          waterLevelM={twin.simulation.simulated_water_level_m}
          rainfallMm={twin.simulation.rainfall_mm}
        />
      </Canvas>
      <div className="pointer-events-none absolute bottom-2 left-3 rounded-lg bg-navy-950/80 px-2.5 py-1 text-[11px] text-cyan-200 border border-cyan-400/20">
        Three.js Simulation Layer • Water Level: {twin.simulation.simulated_water_level_m} m (Illustrative)
      </div>
    </div>
  );
};
