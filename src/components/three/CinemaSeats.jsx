import React, { Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { attachSecondaryUv, getSeatPlaqueTexture } from './cinemaTextures';

function createRoundedExtrude(points, depth, bevel = 0.026) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  geo.computeVertexNormals();
  return attachSecondaryUv(geo);
}

function buildSeatGeometries() {
  const cushion = createRoundedExtrude(
    [
      [-0.25, -0.055],
      [0.2, -0.055],
      [0.27, -0.02],
      [0.27, 0.045],
      [0.2, 0.068],
      [-0.22, 0.055],
      [-0.27, 0.01],
    ],
    0.45,
    0.022
  );
  cushion.rotateY(Math.PI / 2);

  const backrest = createRoundedExtrude(
    [
      [-0.06, -0.34],
      [0.06, -0.34],
      [0.085, -0.14],
      [0.065, 0.14],
      [0.045, 0.34],
      [-0.055, 0.34],
      [-0.075, 0.1],
      [-0.075, -0.16],
    ],
    0.43,
    0.024
  );
  backrest.rotateY(Math.PI / 2);

  const bolster = new THREE.CapsuleGeometry(0.052, 0.44, 6, 12);

  const headrest = createRoundedExtrude(
    [
      [-0.06, -0.085],
      [0.055, -0.085],
      [0.075, 0],
      [0.045, 0.085],
      [-0.055, 0.085],
    ],
    0.39,
    0.024
  );
  headrest.rotateY(Math.PI / 2);

  const footrest = createRoundedExtrude(
    [
      [-0.05, -0.16],
      [0.05, -0.16],
      [0.06, 0.14],
      [-0.04, 0.14],
    ],
    0.46,
    0.02
  );
  footrest.rotateY(Math.PI / 2);

  const armCheek = createRoundedExtrude(
    [
      [-0.22, -0.26],
      [0.2, -0.26],
      [0.23, 0.06],
      [0.14, 0.12],
      [-0.2, 0.12],
      [-0.24, -0.02],
    ],
    0.052,
    0.014
  );
  armCheek.rotateY(Math.PI / 2);

  const armPad = new THREE.BoxGeometry(0.086, 0.036, 0.44);
  const cupRim = new THREE.TorusGeometry(0.044, 0.008, 8, 18);
  cupRim.rotateX(Math.PI / 2);
  const cupWell = new THREE.CylinderGeometry(0.038, 0.034, 0.065, 16);
  const leg = new THREE.BoxGeometry(0.055, 0.34, 0.24);
  const flange = new THREE.BoxGeometry(0.11, 0.024, 0.32);
  const backShell = new THREE.BoxGeometry(0.47, 0.66, 0.035);
  const plaque = new THREE.PlaneGeometry(0.11, 0.058);

  return {
    cushion,
    backrest,
    bolster,
    headrest,
    footrest,
    armCheek,
    armPad,
    cupRim,
    cupWell,
    leg,
    flange,
    backShell,
    plaque,
  };
}

class SeatModelErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function getSeatPaletteHex(seat, isSelected, isHovered, baseSeatHex) {
  if (isSelected) return '#16a34a';
  if (seat.status === 'sold') return '#1c1f27';
  if (seat.status === 'reserved') return '#b45309';
  if (seat.category === 'recliner') return isHovered ? '#6e283b' : '#4a1b28';
  if (seat.category === 'accessible') return isHovered ? '#0284c7' : '#0369a1';
  if (seat.category === 'premium') return isHovered ? '#58347a' : '#3a2252';
  return isHovered ? '#623143' : baseSeatHex;
}

function GltfSeatInstance({
  url,
  seat,
  isSelected,
  isHovered,
  baseSeatHex,
  onSelect,
  onPov,
  onHover,
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = size.y > 0.001 ? 0.96 / size.y : 1;
    c.scale.setScalar(scale);
    c.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    return c;
  }, [scene]);

  const tintHex = getSeatPaletteHex(seat, isSelected, isHovered, baseSeatHex);
  useEffect(() => {
    const tint = new THREE.Color(tintHex);
    cloned.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material && obj.material.isMeshStandardMaterial) {
          obj.material = obj.material.clone();
          obj.material.color.lerp(tint, isSelected || isHovered ? 0.65 : 0.4);
        }
      }
    });
  }, [cloned, tintHex, isSelected, isHovered]);

  return (
    <group
      position={[seat.x, seat.y, seat.z]}
      rotation={[0, seat.rotationY, 0]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(seat);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(null);
      }}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        onSelect(seat);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onPov(seat);
      }}
    >
      <primitive object={cloned} />
    </group>
  );
}

function ProceduralSeat({
  seat,
  geos,
  textures,
  profile,
  isSelected,
  isHovered,
  onSelect,
  onPov,
  onHover,
  isSoftwareGl,
}) {
  const isRecliner = seat.category === 'recliner';
  const isAccessible = seat.category === 'accessible';
  const isPremium = seat.category === 'premium';
  const isBlocked = seat.category === 'blocked';

  const seatColor = getSeatPaletteHex(seat, isSelected, isHovered, profile.seatPaletteHex);
  const plaqueTex = useMemo(
    () => getSeatPlaqueTexture(textures, seat.id, profile.hasBrassTrim),
    [textures, seat.id, profile.hasBrassTrim]
  );

  if (isBlocked) return null;

  const scaleX = isRecliner ? 1.12 : isPremium ? 1.04 : 1.0;
  const trimHex = profile.hasBrassTrim ? '#b78f50' : '#4a4f5c';

  if (isAccessible) {
    return (
      <group
        position={[seat.x, seat.y, seat.z]}
        rotation={[0, seat.rotationY, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(seat);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHover(null);
        }}
        onClick={(e) => {
          if (e.delta > 6) return;
          e.stopPropagation();
          onSelect(seat);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onPov(seat);
        }}
      >
        <mesh position={[0, 0.015, 0]} receiveShadow>
          <boxGeometry args={[0.78, 0.02, 0.86]} />
          <meshStandardMaterial color={isSelected ? '#16a34a' : '#0b4a6f'} roughness={0.62} />
        </mesh>
        <mesh position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.2, 0.24, 24]} />
          <meshBasicMaterial color={isSelected ? '#86efac' : '#7dd3fc'} />
        </mesh>
        <mesh position={[0, 0.42, -0.4]}>
          <boxGeometry args={[0.76, 0.04, 0.04]} />
          <meshStandardMaterial color="#8d95a5" metalness={0.85} roughness={0.28} />
        </mesh>
        {[-0.36, 0.36].map((px) => (
          <mesh key={`acc-post-${px}`} position={[px, 0.21, -0.4]}>
            <cylinderGeometry args={[0.02, 0.02, 0.42, 8]} />
            <meshStandardMaterial color="#2c303a" metalness={0.8} roughness={0.38} />
          </mesh>
        ))}
        <mesh geometry={geos.plaque} dispose={null} position={[0, 0.47, -0.37]}>
          <meshStandardMaterial map={plaqueTex} roughness={0.35} metalness={0.45} />
        </mesh>
      </group>
    );
  }

  const upholsteryRough = isRecliner
    ? Math.max(0.24, 0.42 + profile.roughnessBias)
    : Math.max(0.68, 0.86 + profile.roughnessBias);

  return (
    <group
      position={[seat.x, seat.y, seat.z]}
      rotation={[0, seat.rotationY, 0]}
      scale={[scaleX, 1, 1]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(seat);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(null);
      }}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        onSelect(seat);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onPov(seat);
      }}
    >
      {/* Dual die-cast floor pedestal legs + bolted anchor flanges */}
      {[-0.24, 0.24].map((lx) => (
        <React.Fragment key={`leg-${lx}`}>
          <mesh geometry={geos.flange} dispose={null} position={[lx, 0.012, -0.02]} receiveShadow>
            <meshStandardMaterial color="#14161b" metalness={0.8} roughness={0.42} />
          </mesh>
          <mesh geometry={geos.leg} dispose={null} position={[lx, 0.18, -0.02]} castShadow={!isSoftwareGl}>
            <meshStandardMaterial color="#1b1d24" metalness={0.76} roughness={0.38} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Sculpted waterfall seat cushion */}
      <mesh
        geometry={geos.cushion}
        dispose={null}
        position={[0, 0.42, 0.06]}
        castShadow={!isSoftwareGl}
        receiveShadow
      >
        {isRecliner ? (
          <meshPhysicalMaterial
            color={seatColor}
            map={textures.leather.map}
            normalMap={textures.leather.normalMap}
            normalScale={new THREE.Vector2(0.7, 0.7)}
            roughnessMap={textures.leather.roughnessMap}
            roughness={upholsteryRough}
            metalness={0.05}
            clearcoat={Math.max(0.28, profile.clearcoatLevel)}
            clearcoatRoughness={0.32}
          />
        ) : (
          <meshPhysicalMaterial
            color={seatColor}
            map={textures.velvet.map}
            normalMap={textures.velvet.normalMap}
            normalScale={new THREE.Vector2(0.65, 0.65)}
            roughnessMap={textures.velvet.roughnessMap}
            aoMap={textures.velvet.aoMap}
            aoMapIntensity={0.65}
            roughness={upholsteryRough}
            metalness={0.02}
            sheen={0.55}
            sheenRoughness={0.75}
            sheenColor={isSelected ? '#bbf7d0' : '#d6c3cc'}
          />
        )}
      </mesh>

      {/* Recliner plush extended footrest */}
      {isRecliner && (
        <mesh
          geometry={geos.footrest}
          dispose={null}
          position={[0, 0.27, 0.34]}
          rotation={[0.26, 0, 0]}
          castShadow={!isSoftwareGl}
        >
          <meshPhysicalMaterial
            color={seatColor}
            map={textures.leather.map}
            normalMap={textures.leather.normalMap}
            roughness={upholsteryRough}
            clearcoat={Math.max(0.28, profile.clearcoatLevel)}
            clearcoatRoughness={0.34}
          />
        </mesh>
      )}

      {/* Ergonomic lumbar backrest + side bolsters + headrest */}
      <group position={[0, 0.73, -0.22]} rotation={[isRecliner ? -0.32 : -0.18, 0, 0]}>
        <mesh
          geometry={geos.backrest}
          dispose={null}
          castShadow={!isSoftwareGl}
          receiveShadow
        >
          {isRecliner ? (
            <meshPhysicalMaterial
              color={seatColor}
              map={textures.leather.map}
              normalMap={textures.leather.normalMap}
              normalScale={new THREE.Vector2(0.7, 0.7)}
              roughnessMap={textures.leather.roughnessMap}
              roughness={upholsteryRough}
              clearcoat={Math.max(0.28, profile.clearcoatLevel)}
              clearcoatRoughness={0.32}
            />
          ) : (
            <meshPhysicalMaterial
              color={seatColor}
              map={textures.velvet.map}
              normalMap={textures.velvet.normalMap}
              normalScale={new THREE.Vector2(0.65, 0.65)}
              roughnessMap={textures.velvet.roughnessMap}
              roughness={upholsteryRough}
              sheen={0.55}
              sheenRoughness={0.75}
              sheenColor={isSelected ? '#bbf7d0' : '#d6c3cc'}
            />
          )}
        </mesh>

        {[-0.21, 0.21].map((bx) => (
          <mesh
            key={`bolster-${bx}`}
            geometry={geos.bolster}
            dispose={null}
            position={[bx, 0.02, 0.045]}
            castShadow={!isSoftwareGl}
          >
            <meshStandardMaterial
              color={seatColor}
              roughness={isRecliner ? 0.36 : 0.82}
              metalness={0.04}
            />
          </mesh>
        ))}

        <mesh
          geometry={geos.headrest}
          dispose={null}
          position={[0, isRecliner || isPremium ? 0.34 : 0.29, 0.03]}
          scale={[1, isRecliner ? 1.05 : 0.9, 1]}
          castShadow={!isSoftwareGl}
        >
          <meshPhysicalMaterial
            color={seatColor}
            roughness={isRecliner ? 0.34 : 0.82}
            clearcoat={isRecliner ? 0.38 : 0}
            sheen={isRecliner ? 0 : 0.45}
          />
        </mesh>

        <mesh geometry={geos.backShell} dispose={null} position={[0, -0.02, -0.092]}>
          <meshStandardMaterial color="#14151a" roughness={0.48} metalness={0.25} />
        </mesh>
      </group>

      {/* Curved cheek armrests + padded caps + recessed cupholders */}
      {[-0.27, 0.27].map((ax, sideIdx) => (
        <group key={`arm-${ax}`} position={[ax, 0.48, 0.04]}>
          <mesh geometry={geos.armCheek} dispose={null} castShadow={!isSoftwareGl}>
            <meshStandardMaterial color="#1a1b22" roughness={0.55} metalness={0.28} />
          </mesh>
          <mesh geometry={geos.armPad} dispose={null} position={[0, 0.145, 0.01]}>
            <meshPhysicalMaterial
              color="#1e1b20"
              map={textures.leather.map}
              roughness={0.38}
              clearcoat={0.25}
            />
          </mesh>
          {sideIdx === 1 && (
            <group position={[0, 0.15, 0.25]}>
              <mesh geometry={geos.cupRim} dispose={null}>
                <meshPhysicalMaterial color={trimHex} metalness={0.86} roughness={0.28} />
              </mesh>
              <mesh geometry={geos.cupWell} dispose={null} position={[0, -0.032, 0]}>
                <meshStandardMaterial color="#0b0c10" roughness={0.9} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Crisp engraved brushed-brass seat-number plaque */}
      <mesh geometry={geos.plaque} dispose={null} position={[0, 0.415, 0.358]}>
        <meshStandardMaterial map={plaqueTex} roughness={0.36} metalness={0.5} />
      </mesh>
      {isSelected && (
        <mesh position={[0, 0.365, 0.34]}>
          <boxGeometry args={[0.36, 0.018, 0.018]} />
          <meshBasicMaterial color="#4ade80" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function CinemaSeats({
  hall,
  seats,
  textures,
  profile,
  selectedSeatIds,
  hoveredSeatId,
  hiddenSeatId = null,
  onSelectSeat,
  onSetActiveSeat,
  onJumpToPov,
  onHoverSeat,
  isSoftwareGl,
}) {
  const geos = useMemo(() => buildSeatGeometries(), []);
  const selectedSet = useMemo(() => new Set(selectedSeatIds || []), [selectedSeatIds]);
  const [modelFailed, setModelFailed] = useState(false);

  useEffect(() => {
    setModelFailed(false);
  }, [hall.seatModelUrl]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g && g.dispose && g.dispose());
    };
  }, [geos]);

  const handleSelect = (seat) => {
    if (seat.status === 'sold' || seat.category === 'blocked') return;
    if (onSetActiveSeat) onSetActiveSeat(seat.id);
    if (onSelectSeat) onSelectSeat(seat.id);
  };

  const handlePov = (seat) => {
    if (onSetActiveSeat) onSetActiveSeat(seat.id);
    if (onJumpToPov) onJumpToPov(seat.id);
  };

  // Hide the occupied seat during Seat POV so its own headrest/shell never clips the lens
  const visibleSeats = useMemo(
    () => (hiddenSeatId ? seats.filter((s) => s.id !== hiddenSeatId) : seats),
    [seats, hiddenSeatId]
  );

  const customUrl = hall && typeof hall.seatModelUrl === 'string' && hall.seatModelUrl.trim();
  const useGltfModel = Boolean(customUrl && !modelFailed);

  const proceduralFallback = (
    <group name="cinema-seats-procedural">
      {visibleSeats.map((seat) => (
        <ProceduralSeat
          key={seat.id}
          seat={seat}
          geos={geos}
          textures={textures}
          profile={profile}
          isSelected={selectedSet.has(seat.id)}
          isHovered={hoveredSeatId === seat.id}
          onSelect={handleSelect}
          onPov={handlePov}
          onHover={onHoverSeat}
          isSoftwareGl={isSoftwareGl}
        />
      ))}
    </group>
  );

  if (!useGltfModel) return proceduralFallback;

  return (
    <SeatModelErrorBoundary fallback={proceduralFallback}>
      <Suspense fallback={proceduralFallback}>
        <group name="cinema-seats-gltf">
          {visibleSeats.map((seat) =>
            seat.category === 'blocked' ? null : (
              <GltfSeatInstance
                key={seat.id}
                url={customUrl}
                seat={seat}
                isSelected={selectedSet.has(seat.id)}
                isHovered={hoveredSeatId === seat.id}
                baseSeatHex={profile.seatPaletteHex}
                onSelect={handleSelect}
                onPov={handlePov}
                onHover={onHoverSeat}
              />
            )
          )}
        </group>
      </Suspense>
    </SeatModelErrorBoundary>
  );
}