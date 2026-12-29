import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { attachSecondaryUv, createScreenTexture } from './cinemaTextures';

function buildCurvedScreenGeometry(width, height, curvatureDeg, segX = 64, segY = 16, zOffset = 0) {
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const rad = THREE.MathUtils.degToRad(Math.max(0, curvatureDeg));
  if (rad > 0.005) {
    const pos = geo.attributes.position;
    const radius = width / rad;
    const halfArc = rad * 0.5;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const t = x / (width * 0.5); // -1 .. 1
      const theta = t * halfArc;
      const nx = Math.sin(theta) * radius;
      // Curves edges subtly toward audience (+Z), center sits furthest back
      const nz = radius - Math.cos(theta) * radius;
      pos.setX(i, nx);
      pos.setZ(i, nz + zOffset);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  } else if (zOffset !== 0) {
    geo.translate(0, 0, zOffset);
  }
  return attachSecondaryUv(geo);
}

function buildCurvedFrameBar(width, barHeight, depth, curvatureDeg, yOffset, zBase) {
  const segX = 48;
  const geo = new THREE.BoxGeometry(width, barHeight, depth, segX, 1, 1);
  const rad = THREE.MathUtils.degToRad(Math.max(0, curvatureDeg));
  if (rad > 0.005) {
    const pos = geo.attributes.position;
    const radius = width / rad;
    const halfArc = rad * 0.5;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const t = THREE.MathUtils.clamp(x / (width * 0.5), -1, 1);
      const theta = t * halfArc;
      const nx = Math.sin(theta) * radius;
      const nz = radius - Math.cos(theta) * radius;
      pos.setX(i, nx);
      pos.setZ(i, pos.getZ(i) + nz + zBase);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  } else {
    geo.translate(0, 0, zBase);
  }
  geo.translate(0, yOffset, 0);
  return geo;
}

export function CinemaScreen({
  hall,
  movie,
  textures,
  profile,
  isSoftwareGl,
  onGlowColorChange,
  screenMuted = true,
  screenVolume = 0.7,
  onScreenVideoAvailable,
}) {
  const { widthMeters, screenWidthMeters, screenHeightMeters, screenElevationMeters } =
    hall.dimensions;
  const curvatureDeg = profile.screenCurvatureDeg;
  const screenCenterY = screenElevationMeters + screenHeightMeters * 0.5;
  const screenMatRef = useRef(null);
  const screenEntryRef = useRef(null);
  const videoRef = useRef(null);
  const [videoTex, setVideoTex] = useState(null);

  const screenTexture = useMemo(() => {
    if (screenEntryRef.current) screenEntryRef.current.dispose();
    const entry = createScreenTexture(movie, onGlowColorChange, isSoftwareGl ? 4 : 8);
    screenEntryRef.current = entry;
    return entry.texture;
  }, [movie, onGlowColorChange, isSoftwareGl]);

  useEffect(() => {
    return () => {
      if (screenEntryRef.current) {
        screenEntryRef.current.dispose();
        screenEntryRef.current = null;
      }
    };
  }, []);

  // Optional live looping trailer video on the curved 3D auditorium screen
  useEffect(() => {
    const trailerUrl = movie?.trailerUrl;
    if (!trailerUrl) {
      setVideoTex(null);
      videoRef.current = null;
      onScreenVideoAvailable?.(false);
      return undefined;
    }

    let cancelled = false;
    const video = document.createElement('video');
    video.src = trailerUrl;
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.defaultMuted = true;
    video.volume = Math.max(0, Math.min(1, screenVolume));
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    videoRef.current = video;

    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const onCanPlay = () => {
      if (cancelled) return;
      setVideoTex(tex);
      onScreenVideoAvailable?.(true);
      video.play().catch(() => {});
    };
    const onError = () => {
      if (!cancelled) {
        setVideoTex(null);
        onScreenVideoAvailable?.(false);
      }
    };

    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('error', onError);
    video.load();
    video.play().catch(() => {});

    return () => {
      cancelled = true;
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('error', onError);
      video.pause();
      video.removeAttribute('src');
      video.load();
      tex.dispose();
      videoRef.current = null;
      setVideoTex(null);
      onScreenVideoAvailable?.(false);
    };
  }, [movie?.trailerUrl, onScreenVideoAvailable]);

  // Apply mute & volume live from viewer controls (triggered by user gesture)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const safeVol = Math.max(0, Math.min(1, Number(screenVolume) || 0));
    video.volume = safeVol;
    video.muted = Boolean(screenMuted) || safeVol === 0;
    video.defaultMuted = video.muted;
    if (!video.muted && video.paused) {
      video.play().catch(() => {});
    }
  }, [screenMuted, screenVolume, videoTex]);

  const activeScreenMap = videoTex || screenTexture;

  const geometries = useMemo(() => {
    const masking = 0.28;
    const outerW = screenWidthMeters + masking * 2;
    const trimThick = 0.045;
    const screenGeo = buildCurvedScreenGeometry(
      screenWidthMeters,
      screenHeightMeters,
      curvatureDeg,
      64,
      16,
      0.14
    );
    const backingGeo = buildCurvedScreenGeometry(
      outerW + 0.16,
      screenHeightMeters + masking * 2 + 0.16,
      curvatureDeg,
      48,
      8,
      0.03
    );
    const topBarGeo = buildCurvedFrameBar(
      outerW,
      masking,
      0.22,
      curvatureDeg,
      screenHeightMeters * 0.5 + masking * 0.5,
      0.14
    );
    const botBarGeo = buildCurvedFrameBar(
      outerW,
      masking,
      0.22,
      curvatureDeg,
      -screenHeightMeters * 0.5 - masking * 0.5,
      0.14
    );
    const topTrimGeo = buildCurvedFrameBar(
      outerW + trimThick * 2,
      trimThick,
      0.08,
      curvatureDeg,
      screenHeightMeters * 0.5 + masking + trimThick * 0.5,
      0.23
    );
    const botTrimGeo = buildCurvedFrameBar(
      outerW + trimThick * 2,
      trimThick,
      0.08,
      curvatureDeg,
      -screenHeightMeters * 0.5 - masking - trimThick * 0.5,
      0.23
    );

    const rad = THREE.MathUtils.degToRad(Math.max(0, curvatureDeg));
    const edgeZ = rad > 0.005 ? (outerW / rad) * (1 - Math.cos(rad * 0.5)) : 0;
    const edgeX = rad > 0.005 ? (outerW / rad) * Math.sin(rad * 0.5) : outerW * 0.5;
    const sideHeight = screenHeightMeters + masking * 2;

    return {
      screenGeo,
      backingGeo,
      topBarGeo,
      botBarGeo,
      topTrimGeo,
      botTrimGeo,
      edgeZ,
      edgeX,
      sideHeight,
      masking,
    };
  }, [screenWidthMeters, screenHeightMeters, curvatureDeg]);

  useEffect(() => {
    return () => {
      geometries.screenGeo.dispose();
      geometries.backingGeo.dispose();
      geometries.topBarGeo.dispose();
      geometries.botBarGeo.dispose();
      geometries.topTrimGeo.dispose();
      geometries.botTrimGeo.dispose();
    };
  }, [geometries]);

  const marbleMap = useMemo(() => {
    const cloned = textures.marble.map.clone();
    cloned.repeat.set(Math.max(2, widthMeters / 4), 1.4);
    cloned.needsUpdate = true;
    return cloned;
  }, [textures.marble.map, widthMeters]);

  const marbleRough = useMemo(() => {
    const cloned = textures.marble.roughnessMap.clone();
    cloned.repeat.set(Math.max(2, widthMeters / 4), 1.4);
    cloned.needsUpdate = true;
    return cloned;
  }, [textures.marble.roughnessMap, widthMeters]);

  useEffect(() => {
    return () => {
      marbleMap.dispose();
      marbleRough.dispose();
    };
  }, [marbleMap, marbleRough]);

  // Subtle theatrical projection luminance pulse
  useFrame(({ clock }) => {
    if (!screenMatRef.current) return;
    const t = clock.getElapsedTime();
    screenMatRef.current.emissiveIntensity =
      1.02 + Math.sin(t * 0.65) * 0.028 + Math.sin(t * 1.9) * 0.012;
  });

  const stageDepth = Math.min(2.6, Math.max(1.4, hall.dimensions.firstRowDistanceMeters * 0.52));
  const stageH = Math.min(0.42, Math.max(0.2, screenElevationMeters * 0.28));
  const stageW = Math.min(widthMeters - 0.12, screenWidthMeters + 3.2);
  const trimColor = profile.hasBrassTrim ? '#b89152' : '#262932';

  return (
    <group name="cinema-screen-system">
      {/* Main projection assembly */}
      <group position={[0, screenCenterY, 0.05]}>
        {/* Curved perforated cinema screen */}
        <mesh geometry={geometries.screenGeo} dispose={null} receiveShadow={false}>
          <meshStandardMaterial
            key={videoTex ? 'video-screen' : 'static-screen'}
            ref={screenMatRef}
            map={activeScreenMap}
            emissive="#ffffff"
            emissiveMap={activeScreenMap}
            emissiveIntensity={1.04}
            roughness={0.84}
            metalness={0.02}
            toneMapped={false}
          />
        </mesh>

        {/* Shadow-box acoustic masking backing */}
        <mesh geometry={geometries.backingGeo} dispose={null}>
          <meshStandardMaterial color="#070709" roughness={0.98} metalness={0} />
        </mesh>

        {/* Velvet masking top & bottom rails */}
        <mesh geometry={geometries.topBarGeo} dispose={null}>
          <meshStandardMaterial color="#08080a" roughness={0.96} metalness={0} />
        </mesh>
        <mesh geometry={geometries.botBarGeo} dispose={null}>
          <meshStandardMaterial color="#08080a" roughness={0.96} metalness={0} />
        </mesh>

        {/* Velvet masking side rails */}
        {[-1, 1].map((side) => (
          <mesh
            key={`mask-side-${side}`}
            position={[
              side * (geometries.edgeX - geometries.masking * 0.42),
              0,
              geometries.edgeZ + 0.14,
            ]}
            rotation={[0, -side * THREE.MathUtils.degToRad(curvatureDeg * 0.5), 0]}
          >
            <boxGeometry args={[geometries.masking, geometries.sideHeight, 0.22]} />
            <meshStandardMaterial color="#08080a" roughness={0.96} metalness={0} />
          </mesh>
        ))}

        {/* Fine architectural trim framing */}
        <mesh geometry={geometries.topTrimGeo} dispose={null}>
          <meshPhysicalMaterial
            color={trimColor}
            metalness={profile.hasBrassTrim ? 0.88 : 0.4}
            roughness={profile.hasBrassTrim ? 0.28 : 0.55}
            clearcoat={profile.hasBrassTrim ? 0.35 : 0}
          />
        </mesh>
        <mesh geometry={geometries.botTrimGeo} dispose={null}>
          <meshPhysicalMaterial
            color={trimColor}
            metalness={profile.hasBrassTrim ? 0.88 : 0.4}
            roughness={profile.hasBrassTrim ? 0.28 : 0.55}
            clearcoat={profile.hasBrassTrim ? 0.35 : 0}
          />
        </mesh>
      </group>

      {/* Deep matte front curtain baffles flanking the screen wall */}
      {[-1, 1].map((side) => {
        const gapW = Math.max(0.4, (widthMeters - screenWidthMeters) * 0.5 - 0.18);
        return (
          <mesh
            key={`front-baffle-${side}`}
            position={[
              side * (screenWidthMeters * 0.5 + gapW * 0.5 + 0.2),
              hall.dimensions.heightMeters * 0.5,
              0.2,
            ]}
            receiveShadow
          >
            <boxGeometry args={[gapW, hall.dimensions.heightMeters, 0.35]} />
            <meshStandardMaterial
              color="#101013"
              map={textures.velvet.map}
              normalMap={textures.velvet.normalMap}
              normalScale={new THREE.Vector2(0.25, 0.25)}
              roughness={0.94}
              metalness={0}
            />
          </mesh>
        );
      })}

      {/* Architectural tiered stage apron with planar screen reflection */}
      <group position={[0, 0, stageDepth * 0.5]}>
        {/* Concrete riser body */}
        <mesh position={[0, stageH * 0.5, 0]} receiveShadow castShadow={!isSoftwareGl}>
          <boxGeometry args={[stageW, stageH, stageDepth]} />
          <meshStandardMaterial
            color="#151519"
            map={textures.concrete.map}
            normalMap={textures.concrete.normalMap}
            roughnessMap={textures.concrete.roughnessMap}
            roughness={0.86}
            metalness={0.04}
          />
        </mesh>

        {/* Honed obsidian marble stage deck */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, stageH + 0.008, 0]}
          receiveShadow
        >
          <planeGeometry args={[stageW - 0.06, stageDepth - 0.06]} />
          {profile.hasPlanarStage && !isSoftwareGl ? (
            <MeshReflectorMaterial
              map={marbleMap}
              roughnessMap={marbleRough}
              blur={[240, 80]}
              resolution={512}
              mixBlur={0.9}
              mixStrength={1.55}
              roughness={0.34}
              metalness={0.22}
              depthScale={0.5}
              minDepthThreshold={0.45}
              maxDepthThreshold={1.2}
              mirror={0.42}
              color="#1c1d22"
            />
          ) : (
            <meshPhysicalMaterial
              color="#17191f"
              map={marbleMap}
              roughnessMap={marbleRough}
              roughness={0.26}
              metalness={0.18}
              clearcoat={0.75}
              clearcoatRoughness={0.22}
            />
          )}
        </mesh>

        {/* Anodized brass/black stage bullnose lip */}
        <mesh position={[0, stageH - 0.015, stageDepth * 0.5 + 0.015]}>
          <boxGeometry args={[stageW + 0.02, 0.045, 0.035]} />
          <meshPhysicalMaterial
            color={trimColor}
            metalness={profile.hasBrassTrim ? 0.88 : 0.45}
            roughness={profile.hasBrassTrim ? 0.28 : 0.52}
          />
        </mesh>

        {/* Subtle recessed warm cove LED strip beneath stage overhang */}
        <mesh position={[0, stageH - 0.052, stageDepth * 0.5 + 0.008]}>
          <boxGeometry args={[stageW - 0.6, 0.016, 0.012]} />
          <meshBasicMaterial color={profile.accentLightHex} toneMapped={false} />
        </mesh>

        {/* Acoustic stage lower skirt panel */}
        <mesh position={[0, 0.06, stageDepth * 0.5 + 0.004]}>
          <boxGeometry args={[stageW, 0.12, 0.02]} />
          <meshStandardMaterial color="#0b0c0f" roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}