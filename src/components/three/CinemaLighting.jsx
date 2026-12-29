import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Environment, Lightformer } from '@react-three/drei';

export function CinemaLighting({ hall, profile, screenGlowHex, isSoftwareGl }) {
  const {
    widthMeters,
    lengthMeters,
    heightMeters,
    screenElevationMeters,
    screenHeightMeters,
    screenWidthMeters,
  } = hall.dimensions;

  const screenCenterY = screenElevationMeters + screenHeightMeters * 0.5;
  const halfW = widthMeters * 0.5;

  const warmAccent = useMemo(() => {
    const base = new THREE.Color(profile.accentLightHex || '#f2c98a');
    return base.getStyle();
  }, [profile.accentLightHex]);

  const sconceZPositions = useMemo(() => {
    const usableStart = 3.0;
    const usableEnd = Math.max(usableStart + 2, lengthMeters - 2.0);
    return [
      usableStart + (usableEnd - usableStart) * 0.28,
      usableStart + (usableEnd - usableStart) * 0.72,
    ];
  }, [lengthMeters]);

  const houseZPositions = useMemo(
    () => [lengthMeters * 0.38, lengthMeters * 0.72],
    [lengthMeters]
  );

  const shadowHalfW = Math.min(20, halfW + 2.5);
  const shadowFar = Math.min(65, lengthMeters + 14);
  const effectiveFog = Math.min(0.011, (profile.fogDensity || 0.012) * 0.65);

  return (
    <group name="cinema-lighting-rig">
      <color attach="background" args={[profile.bgHex || '#0b0b10']} />
      <fogExp2 attach="fog" args={[profile.bgHex || '#0b0b10', effectiveFog]} />

      {/* Brighter procedural HDR environment so velvet, leather, brass & walnut stay clearly defined */}
      <Environment resolution={256} frames={1} environmentIntensity={0.95 + profile.warmth * 0.15}>
        {/* Screen softbox */}
        <Lightformer
          form="rect"
          intensity={3.6}
          color={screenGlowHex}
          scale={[Math.max(10, screenWidthMeters), screenHeightMeters, 1]}
          position={[0, screenCenterY, -1]}
          rotation={[0, 0, 0]}
        />
        {/* Warm side sconce light strips */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color={warmAccent}
          scale={[1.8, lengthMeters * 0.8, 1]}
          position={[-halfW + 0.4, heightMeters * 0.5, lengthMeters * 0.5]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.4}
          color={warmAccent}
          scale={[1.8, lengthMeters * 0.8, 1]}
          position={[halfW - 0.4, heightMeters * 0.5, lengthMeters * 0.5]}
          rotation={[0, -Math.PI / 2, 0]}
        />
        {/* Overhead house ceiling bounce */}
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#a8b8d0"
          scale={[widthMeters, lengthMeters, 1]}
          position={[0, heightMeters, lengthMeters * 0.5]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Subtle warm carpet ground bounce */}
        <Lightformer
          form="rect"
          intensity={0.35}
          color="#46372c"
          scale={[widthMeters, lengthMeters, 1]}
          position={[0, -0.2, lengthMeters * 0.5]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Balanced hemisphere fill for natural dark-cinema depth with legible seats */}
      <hemisphereLight args={['#8ea4c8', '#5e4b3c', 0.92]} />

      {/* Safety ambient floor so dark upholstery & armrests never crush to pure black */}
      <ambientLight intensity={0.34} color="#e2e8f0" />

      {/* Primary dynamic screen-bounce directional light with soft PCF shadows */}
      <directionalLight
        color={screenGlowHex}
        intensity={2.3}
        position={[0, screenCenterY + 1.8, 0.9]}
        castShadow={!isSoftwareGl}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-shadowHalfW}
        shadow-camera-right={shadowHalfW}
        shadow-camera-top={Math.min(14, heightMeters + 2)}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={shadowFar}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-radius={4}
      />

      {/* Wide inverse-square screen projection wash */}
      <spotLight
        color={screenGlowHex}
        intensity={75}
        distance={lengthMeters * 1.25}
        angle={Math.PI * 0.44}
        penumbra={0.95}
        decay={1.8}
        position={[0, screenCenterY, 0.6]}
        target-position={[0, 1.3, lengthMeters * 0.52]}
      />

      {/* Warm dimmed house-light fill from rear-overhead so seat backs & cushions pop clearly */}
      <directionalLight
        color="#f0d7b5"
        intensity={0.95}
        position={[widthMeters * 0.25, heightMeters - 0.5, lengthMeters * 0.72]}
      />

      {/* Cool architectural cross-fill for crisp 3D edge separation */}
      <directionalLight
        color="#a8bfe0"
        intensity={0.55}
        position={[-widthMeters * 0.4, heightMeters * 0.72, lengthMeters * 0.38]}
      />

      {/* Warm 2700K wall sconce bounce lights along both walls */}
      {sconceZPositions.map((z, idx) => (
        <React.Fragment key={`wall-light-${idx}`}>
          <pointLight
            color={warmAccent}
            intensity={18}
            distance={16}
            decay={1.65}
            position={[-halfW + 1.0, Math.min(heightMeters - 1.1, 3.3), z]}
          />
          <pointLight
            color={warmAccent}
            intensity={18}
            distance={16}
            decay={1.65}
            position={[halfW - 1.0, Math.min(heightMeters - 1.1, 3.3), z]}
          />
        </React.Fragment>
      ))}

      {/* Dimmed overhead house lights over seating deck so all rows stay visible in POV */}
      {houseZPositions.map((z, idx) => (
        <pointLight
          key={`house-light-${idx}`}
          color="#f5e1c3"
          intensity={16}
          distance={20}
          decay={1.6}
          position={[0, Math.max(3.6, heightMeters - 0.8), z]}
        />
      ))}

      {/* Subtle rear projection booth aperture glow */}
      <pointLight
        color="#cfe0fa"
        intensity={7}
        distance={9}
        decay={2}
        position={[0, Math.min(heightMeters - 0.85, heightMeters * 0.78), lengthMeters - 0.7]}
      />
    </group>
  );
}