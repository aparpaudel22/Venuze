import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { attachSecondaryUv } from './cinemaTextures';

function VolumetricBeam({ origin, targetW, targetH, targetCenterY, tintHex }) {
  const matRef = useRef(null);

  const geometry = useMemo(() => {
    const [ox, oy, oz] = origin;
    const hw = targetW * 0.49;
    const hh = targetH * 0.49;
    const zEnd = 0.24;
    const positions = new Float32Array([
      // Left face
      ox, oy, oz,  -hw, targetCenterY - hh, zEnd,  -hw, targetCenterY + hh, zEnd,
      // Right face
      ox, oy, oz,  hw, targetCenterY + hh, zEnd,   hw, targetCenterY - hh, zEnd,
      // Top face
      ox, oy, oz,  -hw, targetCenterY + hh, zEnd,  hw, targetCenterY + hh, zEnd,
      // Bottom face
      ox, oy, oz,  hw, targetCenterY - hh, zEnd,   -hw, targetCenterY - hh, zEnd,
    ]);
    const uvs = new Float32Array([
      0, 0.5,  1, 0,  1, 1,
      0, 0.5,  1, 1,  1, 0,
      0, 0.5,  1, 0,  1, 1,
      0, 0.5,  1, 1,  1, 0,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }, [origin, targetW, targetH, targetCenterY]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(tintHex || '#bfd5f5') },
      uTime: { value: 0 },
    }),
    [tintHex]
  );

  useEffect(() => {
    if (matRef.current) matRef.current.uniforms.uColor.value.set(tintHex || '#bfd5f5');
  }, [tintHex]);

  useFrame(({ clock }) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = clock.getElapsedTime();
  });

  return (
    <mesh geometry={geometry} dispose={null} renderOrder={4}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform vec3 uColor;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float axial = pow(1.0 - vUv.x, 1.55);
            float edge = sin(vUv.y * 3.14159265);
            float softEdge = smoothstep(0.0, 0.32, edge);
            float drift = 0.86 + 0.14 * sin(vUv.x * 16.0 - uTime * 0.6 + vUv.y * 6.0);
            float alpha = axial * softEdge * drift * 0.075;
            gl_FragColor = vec4(uColor, alpha);
          }
        `}
      />
    </mesh>
  );
}

function ProjectorDustMotes({ origin, targetW, targetH, targetCenterY, count = 110 }) {
  const ref = useRef(null);
  const { positions, phases } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    let seed = 7331;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const [ox, oy, oz] = origin;
    for (let i = 0; i < count; i += 1) {
      const t = 0.06 + rand() * 0.86; // along beam
      const spreadX = targetW * 0.42 * t;
      const spreadY = targetH * 0.38 * t;
      pos[i * 3] = ox + (rand() * 2 - 1) * spreadX;
      pos[i * 3 + 1] = THREE.MathUtils.lerp(oy, targetCenterY, t) + (rand() * 2 - 1) * spreadY;
      pos[i * 3 + 2] = THREE.MathUtils.lerp(oz, 0.4, t);
      ph[i] = rand() * Math.PI * 2;
    }
    return { positions: pos, phases: ph };
  }, [origin, targetW, targetH, targetCenterY, count]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    const attr = ref.current.geometry.attributes.position;
    for (let i = 0; i < count; i += 1) {
      const ph = phases[i];
      attr.setY(i, positions[i * 3 + 1] + Math.sin(t * 0.25 + ph) * 0.08);
      attr.setX(i, positions[i * 3] + Math.cos(t * 0.18 + ph * 1.3) * 0.06);
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} renderOrder={5}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        color="#e5edf7"
        size={0.045}
        transparent
        opacity={0.28}
        depthWrite={false}
        sizeAttenuation
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function WallSconce({ position, side, accentHex, useBrass }) {
  const metalCol = useBrass ? '#b78f50' : '#2c303a';
  return (
    <group position={position} rotation={[0, side === -1 ? Math.PI / 2 : -Math.PI / 2, 0]}>
      {/* Wall mounting plate */}
      <mesh position={[0, 0, 0.02]}>
        <boxGeometry args={[0.24, 0.62, 0.04]} />
        <meshPhysicalMaterial color={metalCol} metalness={0.86} roughness={0.32} />
      </mesh>
      {/* Top & bottom architectural light shields */}
      <mesh position={[0, 0.26, 0.085]}>
        <boxGeometry args={[0.18, 0.045, 0.12]} />
        <meshStandardMaterial color="#181a20" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, -0.26, 0.085]}>
        <boxGeometry args={[0.18, 0.045, 0.12]} />
        <meshStandardMaterial color="#181a20" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Frosted warm diffuser glass */}
      <mesh position={[0, 0, 0.095]}>
        <boxGeometry args={[0.13, 0.46, 0.06]} />
        <meshStandardMaterial
          color="#fff4de"
          emissive={accentHex}
          emissiveIntensity={1.55}
          roughness={0.35}
          metalness={0}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function SurroundSpeaker({ position, side, grilleMap, isRear = false }) {
  const rotY = isRear ? Math.PI : side === -1 ? Math.PI / 2 : -Math.PI / 2;
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Wall steel mounting bracket */}
      <mesh position={[0, 0.04, 0.05]}>
        <boxGeometry args={[0.14, 0.22, 0.1]} />
        <meshStandardMaterial color="#181a20" metalness={0.78} roughness={0.38} />
      </mesh>
      {/* Angled speaker cabinet */}
      <group position={[0, 0, 0.18]} rotation={[0.18, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.38, 0.56, 0.24]} />
          <meshStandardMaterial color="#15161b" roughness={0.62} metalness={0.18} />
        </mesh>
        {/* Recessed baffle lip */}
        <mesh position={[0, 0, 0.122]}>
          <boxGeometry args={[0.34, 0.51, 0.015]} />
          <meshStandardMaterial color="#0b0c10" roughness={0.85} />
        </mesh>
        {/* Perforated acoustic grille */}
        <mesh position={[0, 0, 0.132]}>
          <planeGeometry args={[0.31, 0.47]} />
          <meshStandardMaterial
            map={grilleMap}
            color="#2a2d36"
            metalness={0.65}
            roughness={0.44}
          />
        </mesh>
      </group>
    </group>
  );
}

function AtmosCeilingSpeaker({ position, grilleMap }) {
  return (
    <group position={position} rotation={[0.26, 0, 0]}>
      {/* U-yoke ceiling drop bracket */}
      <mesh position={[0, 0.24, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.34, 10]} />
        <meshStandardMaterial color="#1d1f26" metalness={0.82} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.08, 0]}>
        <boxGeometry args={[0.56, 0.04, 0.16]} />
        <meshStandardMaterial color="#1d1f26" metalness={0.8} roughness={0.38} />
      </mesh>
      {/* Enclosure */}
      <mesh position={[0, -0.06, 0]}>
        <boxGeometry args={[0.5, 0.24, 0.36]} />
        <meshStandardMaterial color="#14151a" roughness={0.62} metalness={0.16} />
      </mesh>
      {/* Downward grille */}
      <mesh position={[0, -0.184, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.45, 0.31]} />
        <meshStandardMaterial
          map={grilleMap}
          color="#2b2e37"
          metalness={0.62}
          roughness={0.45}
        />
      </mesh>
    </group>
  );
}

export function CinemaArchitecture({ hall, textures, profile, screenGlowHex, isSoftwareGl }) {
  const { widthMeters, lengthMeters, heightMeters, screenWidthMeters, screenHeightMeters, screenElevationMeters } =
    hall.dimensions;
  const halfW = widthMeters * 0.5;
  const screenCenterY = screenElevationMeters + screenHeightMeters * 0.5;

  // Scaled texture clones so slat & tile proportions remain physically accurate for any hall size
  const maps = useMemo(() => {
    const walnutMap = textures.walnut.map.clone();
    const walnutNorm = textures.walnut.normalMap.clone();
    const walnutRough = textures.walnut.roughnessMap.clone();
    const walnutAo = textures.walnut.aoMap.clone();
    const repX = Math.max(4, lengthMeters / 2.2);
    const repY = Math.max(1.5, heightMeters / 3.2);
    [walnutMap, walnutNorm, walnutRough, walnutAo].forEach((t) => {
      t.repeat.set(repX, repY);
      t.needsUpdate = true;
    });

    const ceilingMap = textures.ceiling.map.clone();
    ceilingMap.repeat.set(Math.max(4, widthMeters / 2.4), Math.max(6, lengthMeters / 2.4));
    ceilingMap.needsUpdate = true;

    const concreteMap = textures.concrete.map.clone();
    const concreteNorm = textures.concrete.normalMap.clone();
    concreteMap.repeat.set(Math.max(4, lengthMeters / 3.5), 1);
    concreteNorm.repeat.set(Math.max(4, lengthMeters / 3.5), 1);
    concreteMap.needsUpdate = true;
    concreteNorm.needsUpdate = true;

    return {
      walnutMap,
      walnutNorm,
      walnutRough,
      walnutAo,
      ceilingMap,
      concreteMap,
      concreteNorm,
    };
  }, [textures, widthMeters, lengthMeters, heightMeters]);

  useEffect(() => {
    return () => {
      Object.values(maps).forEach((t) => t && t.dispose && t.dispose());
    };
  }, [maps]);

  const wallGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(lengthMeters, heightMeters - 1.35);
    return attachSecondaryUv(g);
  }, [lengthMeters, heightMeters]);

  useEffect(() => () => wallGeo.dispose(), [wallGeo]);

  // Pilaster bays, sconces, surround speakers, trusses, Atmos array
  const layout = useMemo(() => {
    const bayCount = Math.max(4, Math.round(lengthMeters / 3.6));
    const pilasters = [];
    const sconces = [];
    const surrounds = [];
    for (let i = 1; i < bayCount; i += 1) {
      const z = (i / bayCount) * lengthMeters;
      pilasters.push(z);
      if (i % 2 === 1 && z > 2.2 && z < lengthMeters - 1.6) {
        sconces.push(z);
      }
      if (z > 3.5 && z < lengthMeters - 1.2 && i % 2 === 0) {
        surrounds.push(z);
      }
    }

    const trusses = [];
    const trussCount = Math.max(4, Math.round(lengthMeters / 3.8));
    for (let i = 1; i < trussCount; i += 1) {
      trusses.push((i / trussCount) * lengthMeters);
    }

    const atmos = [];
    const atmosZStart = hall.dimensions.firstRowDistanceMeters + 1.2;
    const atmosZEnd = Math.max(atmosZStart + 2, hall.dimensions.lastRowDistanceMeters - 1.2);
    const atmosRows = 3;
    const atmosX = Math.min(halfW - 1.8, Math.max(2.6, widthMeters * 0.24));
    for (let i = 0; i < atmosRows; i += 1) {
      const z = atmosZStart + (i / (atmosRows - 1)) * (atmosZEnd - atmosZStart);
      atmos.push([-atmosX, heightMeters - 0.56, z]);
      atmos.push([atmosX, heightMeters - 0.56, z]);
    }

    const downlights = [];
    const dlRows = Math.max(3, Math.round(lengthMeters / 4.8));
    for (let i = 1; i <= dlRows; i += 1) {
      const z = (i / (dlRows + 1)) * lengthMeters;
      downlights.push([-halfW + 1.4, heightMeters - 0.14, z]);
      downlights.push([halfW - 1.4, heightMeters - 0.14, z]);
    }

    return { pilasters, sconces, surrounds, trusses, atmos, downlights };
  }, [hall.dimensions, widthMeters, lengthMeters, heightMeters, halfW]);

  const boothY = Math.min(heightMeters - 1.1, Math.max(3.6, heightMeters * 0.72));
  const boothOrigin = useMemo(() => [0, boothY, lengthMeters - 0.18], [boothY, lengthMeters]);
  const trimColor = profile.hasBrassTrim ? '#b89152' : '#262932';
  const wainscotH = 1.35;

  return (
    <group name="cinema-architecture">
      {/* Sub-floor grounding slab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, lengthMeters * 0.5]} receiveShadow>
        <planeGeometry args={[widthMeters + 0.6, lengthMeters + 0.6]} />
        <meshStandardMaterial color="#0b0c0f" roughness={0.95} />
      </mesh>

      {/* Screen back wall */}
      <mesh position={[0, heightMeters * 0.5, -0.06]}>
        <boxGeometry args={[widthMeters + 0.3, heightMeters + 0.2, 0.2]} />
        <meshStandardMaterial color="#0a0a0d" roughness={0.96} />
      </mesh>

      {/* Rear wall */}
      <mesh position={[0, heightMeters * 0.5, lengthMeters + 0.08]} receiveShadow>
        <boxGeometry args={[widthMeters + 0.3, heightMeters + 0.2, 0.22]} />
        <meshStandardMaterial
          color={profile.wallPaletteHex}
          map={maps.walnutMap}
          normalMap={maps.walnutNorm}
          roughnessMap={maps.walnutRough}
          roughness={0.78}
        />
      </mesh>

      {/* Rear wall surround speakers */}
      <SurroundSpeaker
        position={[-Math.min(halfW - 1.6, widthMeters * 0.28), Math.min(heightMeters - 1.8, 3.6), lengthMeters - 0.02]}
        side={-1}
        grilleMap={textures.speakerGrille}
        isRear
      />
      <SurroundSpeaker
        position={[Math.min(halfW - 1.6, widthMeters * 0.28), Math.min(heightMeters - 1.8, 3.6), lengthMeters - 0.02]}
        side={1}
        grilleMap={textures.speakerGrille}
        isRear
      />

      {/* Left & right sidewalls: acoustic walnut slats above concrete wainscot */}
      {[-1, 1].map((side) => (
        <group key={`side-wall-${side}`}>
          {/* Lower concrete wainscot plinth */}
          <mesh
            position={[side * (halfW + 0.02), wainscotH * 0.5, lengthMeters * 0.5]}
            rotation={[0, side === -1 ? Math.PI / 2 : -Math.PI / 2, 0]}
            receiveShadow
          >
            <planeGeometry args={[lengthMeters, wainscotH]} />
            <meshStandardMaterial
              color="#1b1c22"
              map={maps.concreteMap}
              normalMap={maps.concreteNorm}
              roughness={0.86}
              metalness={0.05}
            />
          </mesh>

          {/* Dado molding rail separating wainscot & acoustic slats */}
          <mesh position={[side * (halfW - 0.05), wainscotH, lengthMeters * 0.5]}>
            <boxGeometry args={[0.1, 0.09, lengthMeters]} />
            <meshPhysicalMaterial
              color={trimColor}
              metalness={profile.hasBrassTrim ? 0.85 : 0.35}
              roughness={profile.hasBrassTrim ? 0.3 : 0.58}
            />
          </mesh>

          {/* Upper acoustic walnut slat wall */}
          <mesh
            geometry={wallGeo}
            dispose={null}
            position={[side * halfW, wainscotH + (heightMeters - wainscotH) * 0.5, lengthMeters * 0.5]}
            rotation={[0, side === -1 ? Math.PI / 2 : -Math.PI / 2, 0]}
            receiveShadow
          >
            <meshStandardMaterial
              color={profile.wallPaletteHex}
              map={maps.walnutMap}
              normalMap={maps.walnutNorm}
              normalScale={new THREE.Vector2(1.15, 1.15)}
              roughnessMap={maps.walnutRough}
              aoMap={maps.walnutAo}
              aoMapIntensity={0.85}
              roughness={0.85}
              metalness={0.04}
            />
          </mesh>

          {/* Vertical structural pilasters + optional brass inlay */}
          {layout.pilasters.map((z, idx) => (
            <group key={`pilaster-${side}-${idx}`} position={[side * (halfW - 0.11), heightMeters * 0.5, z]}>
              <mesh castShadow={!isSoftwareGl} receiveShadow>
                <boxGeometry args={[0.22, heightMeters, 0.28]} />
                <meshStandardMaterial color="#141418" roughness={0.78} metalness={0.08} />
              </mesh>
              {profile.hasBrassTrim && (
                <mesh position={[-side * 0.112, 0, 0]}>
                  <boxGeometry args={[0.015, heightMeters - 0.4, 0.028]} />
                  <meshPhysicalMaterial color="#b89152" metalness={0.9} roughness={0.26} />
                </mesh>
              )}
            </group>
          ))}

          {/* Acoustic frosted 2700K wall sconces */}
          {layout.sconces.map((z, idx) => (
            <WallSconce
              key={`sconce-${side}-${idx}`}
              position={[side * (halfW - 0.02), Math.min(heightMeters - 1.5, 3.15), z]}
              side={side}
              accentHex={profile.accentLightHex}
              useBrass={profile.hasBrassTrim}
            />
          ))}

          {/* Sidewall surround speakers */}
          {layout.surrounds.map((z, idx) => (
            <SurroundSpeaker
              key={`surround-${side}-${idx}`}
              position={[side * (halfW - 0.02), Math.min(heightMeters - 1.65, 3.65), z]}
              side={side}
              grilleMap={textures.speakerGrille}
            />
          ))}

          {/* Corner acoustic bass traps */}
          {[0.38, lengthMeters - 0.38].map((z, idx) => (
            <mesh
              key={`basstrap-${side}-${idx}`}
              position={[side * (halfW - 0.26), heightMeters * 0.5, z]}
              rotation={[0, Math.PI / 4, 0]}
            >
              <boxGeometry args={[0.56, heightMeters, 0.56]} />
              <meshStandardMaterial color="#121216" roughness={0.94} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Coffered suspended acoustic ceiling */}
      <mesh
        position={[0, heightMeters + 0.04, lengthMeters * 0.5]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[widthMeters + 0.4, lengthMeters + 0.4]} />
        <meshStandardMaterial
          map={maps.ceilingMap}
          color="#1f2128"
          roughness={0.94}
          metalness={0.05}
        />
      </mesh>

      {/* Transverse structural ceiling trusses & side acoustic coves */}
      {layout.trusses.map((z, idx) => (
        <mesh key={`truss-${idx}`} position={[0, heightMeters - 0.2, z]}>
          <boxGeometry args={[widthMeters - 0.08, 0.34, 0.26]} />
          <meshStandardMaterial color="#121318" roughness={0.62} metalness={0.55} />
        </mesh>
      ))}

      {/* Longitudinal ceiling cornice rails */}
      {[-1, 1].map((side) => (
        <mesh
          key={`ceiling-cove-${side}`}
          position={[side * (halfW - 0.36), heightMeters - 0.16, lengthMeters * 0.5]}
        >
          <boxGeometry args={[0.72, 0.24, lengthMeters]} />
          <meshStandardMaterial color="#13141a" roughness={0.86} />
        </mesh>
      ))}

      {/* Overhead Dolby Atmos speaker array */}
      {layout.atmos.map((pos, idx) => (
        <AtmosCeilingSpeaker key={`atmos-${idx}`} position={pos} grilleMap={textures.speakerGrille} />
      ))}

      {/* Recessed gimbal ceiling downlights */}
      {layout.downlights.map((pos, idx) => (
        <group key={`downlight-${idx}`} position={pos}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.1, 0.02, 8, 20]} />
            <meshStandardMaterial color="#1f2129" metalness={0.78} roughness={0.35} />
          </mesh>
          <mesh position={[0, -0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.085, 16]} />
            <meshBasicMaterial color={profile.accentLightHex} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Rear Glass Projection Booth window + twin laser lenses */}
      <group position={[0, boothY, lengthMeters - 0.06]}>
        {/* Outer aluminum mullion frame */}
        <mesh>
          <boxGeometry args={[3.4, 1.38, 0.16]} />
          <meshStandardMaterial color="#13151b" metalness={0.72} roughness={0.38} />
        </mesh>
        {/* Dark booth interior cavity */}
        <mesh position={[0, 0, 0.04]}>
          <planeGeometry args={[3.16, 1.14]} />
          <meshStandardMaterial color="#090b10" roughness={0.9} />
        </mesh>
        {/* Twin projector optical lenses */}
        {[-0.42, 0.42].map((lx, i) => (
          <group key={`proj-lens-${i}`} position={[lx, -0.04, 0.01]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.13, 0.16, 0.16, 20]} />
              <meshStandardMaterial color="#252832" metalness={0.85} roughness={0.28} />
            </mesh>
            <mesh position={[0, 0, -0.085]} rotation={[Math.PI, 0, 0]}>
              <circleGeometry args={[0.1, 20]} />
              <meshBasicMaterial color={i === 0 ? '#dcebff' : '#9cc4ff'} toneMapped={false} />
            </mesh>
          </group>
        ))}
        {/* Low-glare optical window glass */}
        <mesh position={[0, 0, -0.09]}>
          <planeGeometry args={[3.16, 1.14]} />
          <meshPhysicalMaterial
            color="#9fb4cc"
            transparent
            opacity={0.18}
            roughness={0.08}
            metalness={0.15}
            clearcoat={1}
            depthWrite={false}
          />
        </mesh>
        {/* Center window mullion divider */}
        <mesh position={[0, 0, -0.075]}>
          <boxGeometry args={[0.07, 1.16, 0.06]} />
          <meshStandardMaterial color="#16181f" metalness={0.75} roughness={0.36} />
        </mesh>
      </group>

      {/* Subtle volumetric projection shaft + backlit dust motes */}
      <VolumetricBeam
        origin={boothOrigin}
        targetW={screenWidthMeters}
        targetH={screenHeightMeters}
        targetCenterY={screenCenterY}
        tintHex={screenGlowHex}
      />
      <ProjectorDustMotes
        origin={boothOrigin}
        targetW={screenWidthMeters}
        targetH={screenHeightMeters}
        targetCenterY={screenCenterY}
        count={isSoftwareGl ? 60 : 120}
      />
    </group>
  );
}