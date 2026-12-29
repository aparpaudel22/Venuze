import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { attachSecondaryUv } from './cinemaTextures';

function HandrailRun({ start, end, useBrass }) {
  const { railGeo, postPositions, flangePositions } = useMemo(() => {
    const s = new THREE.Vector3(...start);
    const e = new THREE.Vector3(...end);
    const delta = new THREE.Vector3().subVectors(e, s);
    const len = delta.length();
    const postCount = Math.max(2, Math.round(len / 2.2) + 1);

    const railH = 0.92;
    const pStart = s.clone().add(new THREE.Vector3(0, railH, 0));
    const pEnd = e.clone().add(new THREE.Vector3(0, railH, 0));

    // Smooth curved return ends at top & bottom of stair rail
    const curve = new THREE.CatmullRomCurve3([
      s.clone().add(new THREE.Vector3(0, railH - 0.14, 0)),
      pStart,
      pEnd,
      e.clone().add(new THREE.Vector3(0, railH - 0.14, 0)),
    ]);
    const rGeo = new THREE.TubeGeometry(curve, 24, 0.024, 10, false);

    const posts = [];
    const flanges = [];
    for (let i = 0; i < postCount; i += 1) {
      const t = i / (postCount - 1);
      const base = new THREE.Vector3().lerpVectors(s, e, t);
      posts.push([base.x, base.y + railH * 0.5, base.z]);
      flanges.push([base.x, base.y + 0.01, base.z]);
    }

    return { railGeo: rGeo, postPositions: posts, flangePositions: flanges };
  }, [start, end]);

  useEffect(() => () => railGeo.dispose(), [railGeo]);

  const metalCol = useBrass ? '#b89152' : '#8a92a1';
  const postCol = useBrass ? '#25262d' : '#2a2e38';

  return (
    <group>
      {/* Continuous top tubular handrail */}
      <mesh geometry={railGeo} dispose={null} castShadow>
        <meshPhysicalMaterial
          color={metalCol}
          metalness={0.9}
          roughness={0.26}
          clearcoat={0.25}
        />
      </mesh>

      {/* Vertical stanchions & bolted floor anchor flanges */}
      {postPositions.map((pos, idx) => (
        <React.Fragment key={`post-${idx}`}>
          <mesh position={pos} castShadow>
            <cylinderGeometry args={[0.019, 0.019, 0.92, 10]} />
            <meshStandardMaterial color={postCol} metalness={0.82} roughness={0.34} />
          </mesh>
          <mesh position={flangePositions[idx]}>
            <cylinderGeometry args={[0.055, 0.06, 0.02, 12]} />
            <meshStandardMaterial color="#181a20" metalness={0.78} roughness={0.4} />
          </mesh>
        </React.Fragment>
      ))}
    </group>
  );
}

function EmergencyExitDoor({ position, side, exitSignMap }) {
  const rotY = side === -1 ? Math.PI / 2 : -Math.PI / 2;
  const doorW = 1.62;
  const doorH = 2.24;

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Recessed dark structural door frame */}
      <mesh position={[0, doorH * 0.5, 0.02]}>
        <boxGeometry args={[doorW + 0.18, doorH + 0.14, 0.14]} />
        <meshStandardMaterial color="#121318" metalness={0.5} roughness={0.52} />
      </mesh>

      {/* Double acoustic fire-exit door leaves */}
      {[-1, 1].map((leaf) => {
        const lx = leaf * (doorW * 0.25 + 0.008);
        const lw = doorW * 0.5 - 0.016;
        return (
          <group key={`leaf-${leaf}`} position={[lx, doorH * 0.5, 0.055]}>
            {/* Door slab */}
            <mesh>
              <boxGeometry args={[lw, doorH - 0.06, 0.06]} />
              <meshStandardMaterial color="#1a1d24" roughness={0.58} metalness={0.38} />
            </mesh>
            {/* Stainless bottom kickplate */}
            <mesh position={[0, -doorH * 0.5 + 0.16, 0.032]}>
              <boxGeometry args={[lw - 0.04, 0.26, 0.008]} />
              <meshStandardMaterial color="#6e7584" metalness={0.85} roughness={0.32} />
            </mesh>
            {/* Stainless horizontal panic push bar */}
            <mesh position={[0, -0.06, 0.065]}>
              <boxGeometry args={[lw - 0.12, 0.055, 0.045]} />
              <meshStandardMaterial color="#9ea5b4" metalness={0.9} roughness={0.24} />
            </mesh>
            <mesh position={[-lw * 0.36, -0.06, 0.042]}>
              <boxGeometry args={[0.05, 0.09, 0.04]} />
              <meshStandardMaterial color="#2c303a" metalness={0.8} roughness={0.35} />
            </mesh>
            <mesh position={[lw * 0.36, -0.06, 0.042]}>
              <boxGeometry args={[0.05, 0.09, 0.04]} />
              <meshStandardMaterial color="#2c303a" metalness={0.8} roughness={0.35} />
            </mesh>
            {/* Overhead hydraulic door closer */}
            <mesh position={[-leaf * 0.14, doorH * 0.5 - 0.11, 0.055]}>
              <boxGeometry args={[0.24, 0.065, 0.05]} />
              <meshStandardMaterial color="#373c48" metalness={0.76} roughness={0.38} />
            </mesh>
          </group>
        );
      })}

      {/* Center vertical astragal seam */}
      <mesh position={[0, doorH * 0.5, 0.088]}>
        <boxGeometry args={[0.025, doorH - 0.06, 0.015]} />
        <meshStandardMaterial color="#0c0d11" roughness={0.75} />
      </mesh>

      {/* Subtle architectural backlit EXIT sign blade */}
      <group position={[0, doorH + 0.28, 0.09]}>
        <mesh>
          <boxGeometry args={[0.58, 0.22, 0.06]} />
          <meshStandardMaterial color="#111318" metalness={0.65} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0, 0.032]}>
          <planeGeometry args={[0.53, 0.19]} />
          <meshBasicMaterial map={exitSignMap} toneMapped={false} />
        </mesh>
        {/* Very subtle local emerald safety bounce */}
        <pointLight color="#34d399" intensity={1.8} distance={3.2} decay={2} position={[0, -0.1, 0.25]} />
      </group>
    </group>
  );
}

export function CinemaWalkwaysAndDoors({ hall, seats, textures, profile, isSoftwareGl }) {
  const {
    widthMeters,
    lengthMeters,
    floorInclinationDeg,
    rowSpacingMeters,
    firstRowDistanceMeters,
    lastRowDistanceMeters,
    aisleWidthMeters,
  } = hall.dimensions;
  const halfW = widthMeters * 0.5;
  const rowCount = Math.max(1, hall.rows.length);

  // Scaled woven carpet maps
  const carpetMaps = useMemo(() => {
    const map = textures.carpet.map.clone();
    const normalMap = textures.carpet.normalMap.clone();
    const roughnessMap = textures.carpet.roughnessMap.clone();
    const aoMap = textures.carpet.aoMap.clone();
    const rx = Math.max(4, widthMeters / 2.6);
    const ry = Math.max(1, rowSpacingMeters / 1.1);
    [map, normalMap, roughnessMap, aoMap].forEach((t) => {
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
    });
    return { map, normalMap, roughnessMap, aoMap };
  }, [textures.carpet, widthMeters, rowSpacingMeters]);

  useEffect(() => {
    return () => {
      Object.values(carpetMaps).forEach((t) => t && t.dispose && t.dispose());
    };
  }, [carpetMaps]);

  // Stepped stadium risers built strictly from hall.rows & computed seats
  const tierData = useMemo(() => {
    const slopeTan = Math.tan(THREE.MathUtils.degToRad(floorInclinationDeg || 0));
    const tiers = [];
    const aisleStrips = [];
    let minSeatX = Infinity;
    let maxSeatX = -Infinity;

    seats.forEach((s) => {
      if (s.x < minSeatX) minSeatX = s.x;
      if (s.x > maxSeatX) maxSeatX = s.x;
    });
    if (!Number.isFinite(minSeatX)) {
      minSeatX = -halfW + 1.8;
      maxSeatX = halfW - 1.8;
    }

    const rowSeatsMap = new Map();
    seats.forEach((s) => {
      if (!rowSeatsMap.has(s.rowIndex)) rowSeatsMap.set(s.rowIndex, []);
      rowSeatsMap.get(s.rowIndex).push(s);
    });

    const numRowsDenom = Math.max(rowCount - 1, 1);
    for (let r = 0; r < rowCount; r += 1) {
      const zCenter =
        firstRowDistanceMeters + (r / numRowsDenom) * (lastRowDistanceMeters - firstRowDistanceMeters);
      const nextZ =
        r < rowCount - 1
          ? firstRowDistanceMeters +
            ((r + 1) / numRowsDenom) * (lastRowDistanceMeters - firstRowDistanceMeters)
          : lengthMeters;
      const prevZ =
        r > 0
          ? firstRowDistanceMeters +
            ((r - 1) / numRowsDenom) * (lastRowDistanceMeters - firstRowDistanceMeters)
          : Math.max(0, firstRowDistanceMeters - rowSpacingMeters * 0.6);

      const frontEdgeZ = r === 0 ? Math.max(0, zCenter - rowSpacingMeters * 0.58) : (prevZ + zCenter) * 0.5;
      const backEdgeZ = r === rowCount - 1 ? lengthMeters : (zCenter + nextZ) * 0.5;
      const depth = Math.max(0.6, backEdgeZ - frontEdgeZ);
      const tierCenterZ = (frontEdgeZ + backEdgeZ) * 0.5;
      const yTop = Math.max(0, r * rowSpacingMeters * slopeTan);
      const prevY = r > 0 ? Math.max(0, (r - 1) * rowSpacingMeters * slopeTan) : 0;
      const riserH = Math.max(0.02, yTop - prevY);

      tiers.push({
        rowIndex: r,
        centerZ: tierCenterZ,
        frontEdgeZ,
        depth,
        yTop,
        riserH,
      });

      // Place warm amber recessed step LEDs strictly on admin-defined walkways ONLY
      const rowSeats = (rowSeatsMap.get(r) || []).slice().sort((a, b) => a.x - b.x);
      if (rowSeats.length > 0 && r > 0) {
        // Interior aisle gaps explicitly configured by admin (row.aisleAfterCols)
        rowSeats.forEach((seat, idx) => {
          if (seat.hasAisleAfter && idx < rowSeats.length - 1) {
            const nextSeat = rowSeats[idx + 1];
            const aisleCenterX = (seat.x + nextSeat.x) * 0.5;
            const stripW = Math.max(0.55, Math.min(aisleWidthMeters * 0.72, nextSeat.x - seat.x - 0.55));
            aisleStrips.push({
              key: `aisle-led-${r}-${seat.colNumber}`,
              x: aisleCenterX,
              y: yTop,
              z: frontEdgeZ,
              w: stripW,
            });
          }
        });

        // Side outer walkways (between outer seat block and sidewall)
        const leftGap = rowSeats[0].x - 0.45 - -halfW;
        if (leftGap >= 0.7) {
          aisleStrips.push({
            key: `side-led-L-${r}`,
            x: -halfW + leftGap * 0.5,
            y: yTop,
            z: frontEdgeZ,
            w: Math.min(1.15, leftGap * 0.72),
          });
        }
        const rightGap = halfW - (rowSeats[rowSeats.length - 1].x + 0.45);
        if (rightGap >= 0.7) {
          aisleStrips.push({
            key: `side-led-R-${r}`,
            x: halfW - rightGap * 0.5,
            y: yTop,
            z: frontEdgeZ,
            w: Math.min(1.15, rightGap * 0.72),
          });
        }
      }
    }

    // Sloped handrail bounds for outer side stairs (only if space exists beyond seats)
    const handrails = [];
    const firstTier = tiers[0];
    const lastTier = tiers[tiers.length - 1];
    if (firstTier && lastTier && lastTier.yTop - firstTier.yTop > 0.25) {
      const leftMargin = minSeatX - 0.42 - -halfW;
      const rightMargin = halfW - (maxSeatX + 0.42);
      const stairZStart = firstTier.frontEdgeZ + 0.2;
      const stairZEnd = Math.min(lengthMeters - 1.1, lastTier.centerZ + 0.25);

      if (leftMargin >= 0.78) {
        const railX = -halfW + 0.22;
        handrails.push({
          key: 'rail-L',
          start: [railX, firstTier.yTop, stairZStart],
          end: [railX, lastTier.yTop, stairZEnd],
        });
      }
      if (rightMargin >= 0.78) {
        const railX = halfW - 0.22;
        handrails.push({
          key: 'rail-R',
          start: [railX, firstTier.yTop, stairZStart],
          end: [railX, lastTier.yTop, stairZEnd],
        });
      }
    }

    return { tiers, aisleStrips, handrails };
  }, [
    hall.rows,
    seats,
    rowCount,
    floorInclinationDeg,
    rowSpacingMeters,
    firstRowDistanceMeters,
    lastRowDistanceMeters,
    lengthMeters,
    aisleWidthMeters,
    halfW,
  ]);

  const frontFlatDepth = Math.max(0.4, tierData.tiers[0] ? tierData.tiers[0].frontEdgeZ : firstRowDistanceMeters);

  // Reusable riser top tread geometry so aoMap uses uv1/uv2 properly
  const flatFloorGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(widthMeters, frontFlatDepth);
    return attachSecondaryUv(g);
  }, [widthMeters, frontFlatDepth]);

  useEffect(() => () => flatFloorGeo.dispose(), [flatFloorGeo]);

  // Exit doors placed cleanly along side walkways
  const exitDoors = useMemo(() => {
    const doors = [
      { key: 'exit-FL', side: -1, pos: [-halfW + 0.01, 0, Math.max(2.6, frontFlatDepth * 0.6)] },
      { key: 'exit-FR', side: 1, pos: [halfW - 0.01, 0, Math.max(2.6, frontFlatDepth * 0.6)] },
    ];
    if (lengthMeters >= 15 && tierData.tiers.length > 0) {
      const last = tierData.tiers[tierData.tiers.length - 1];
      doors.push({
        key: 'exit-BL',
        side: -1,
        pos: [-halfW + 0.01, last.yTop, Math.min(lengthMeters - 1.3, last.centerZ + 0.5)],
      });
      doors.push({
        key: 'exit-BR',
        side: 1,
        pos: [halfW - 0.01, last.yTop, Math.min(lengthMeters - 1.3, last.centerZ + 0.5)],
      });
    }
    return doors;
  }, [halfW, frontFlatDepth, lengthMeters, tierData.tiers]);

  const treadGeoCache = useMemo(() => {
    return tierData.tiers.map((t) => attachSecondaryUv(new THREE.BoxGeometry(widthMeters, Math.max(0.06, t.yTop + 0.04), t.depth)));
  }, [tierData.tiers, widthMeters]);

  useEffect(() => {
    return () => treadGeoCache.forEach((g) => g.dispose());
  }, [treadGeoCache]);

  const trimCol = profile.hasBrassTrim ? '#9e7c44' : '#2c303a';

  return (
    <group name="cinema-walkways-and-doors">
      {/* Front flat carpeted orchestra floor */}
      <mesh
        geometry={flatFloorGeo}
        dispose={null}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.002, frontFlatDepth * 0.5]}
        receiveShadow
      >
        <meshStandardMaterial
          color={profile.carpetPaletteHex}
          map={carpetMaps.map}
          normalMap={carpetMaps.normalMap}
          normalScale={new THREE.Vector2(0.8, 0.8)}
          roughnessMap={carpetMaps.roughnessMap}
          aoMap={carpetMaps.aoMap}
          aoMapIntensity={0.75}
          roughness={0.94}
          metalness={0.02}
        />
      </mesh>

      {/* Stepped stadium seating tiers (zero flat slanted ramps) */}
      {tierData.tiers.map((tier, idx) => {
        const boxH = Math.max(0.06, tier.yTop + 0.04);
        const boxCenterY = tier.yTop - boxH * 0.5;
        return (
          <group key={`tier-${tier.rowIndex}`}>
            {/* Solid carpeted/concrete riser platform */}
            <mesh
              geometry={treadGeoCache[idx]}
              dispose={null}
              position={[0, boxCenterY, tier.centerZ]}
              receiveShadow
              castShadow={!isSoftwareGl && tier.rowIndex > 0}
            >
              <meshStandardMaterial
                color={profile.carpetPaletteHex}
                map={carpetMaps.map}
                normalMap={carpetMaps.normalMap}
                normalScale={new THREE.Vector2(0.75, 0.75)}
                roughnessMap={carpetMaps.roughnessMap}
                aoMap={carpetMaps.aoMap}
                aoMapIntensity={0.8}
                roughness={0.94}
                metalness={0.02}
              />
            </mesh>

            {/* Dark concrete vertical riser face shadow detail */}
            {tier.rowIndex > 0 && (
              <mesh position={[0, tier.yTop - tier.riserH * 0.5, tier.frontEdgeZ - 0.006]} receiveShadow>
                <planeGeometry args={[widthMeters, tier.riserH]} />
                <meshStandardMaterial
                  color="#15161c"
                  map={textures.concrete.map}
                  normalMap={textures.concrete.normalMap}
                  roughness={0.88}
                />
              </mesh>
            )}

            {/* Anodized metal stair nosing trim across front edge of riser */}
            {tier.rowIndex > 0 && (
              <mesh position={[0, tier.yTop - 0.012, tier.frontEdgeZ - 0.012]}>
                <boxGeometry args={[widthMeters, 0.032, 0.034]} />
                <meshPhysicalMaterial
                  color={trimCol}
                  metalness={profile.hasBrassTrim ? 0.8 : 0.55}
                  roughness={0.36}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Warm recessed 2700K amber step-edge LED strips strictly on admin-defined walkways */}
      {tierData.aisleStrips.map((strip) => (
        <group key={strip.key} position={[strip.x, strip.y - 0.016, strip.z - 0.028]}>
          {/* Dark aluminum housing channel */}
          <mesh>
            <boxGeometry args={[strip.w + 0.04, 0.022, 0.016]} />
            <meshStandardMaterial color="#18191f" metalness={0.7} roughness={0.4} />
          </mesh>
          {/* Diffused warm LED strip */}
          <mesh position={[0, 0, -0.009]}>
            <boxGeometry args={[strip.w, 0.011, 0.008]} />
            <meshBasicMaterial color={profile.accentLightHex} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Tubular steel/brass side staircase handrails */}
      {tierData.handrails.map((rail) => (
        <HandrailRun
          key={rail.key}
          start={rail.start}
          end={rail.end}
          useBrass={profile.hasBrassTrim}
        />
      ))}

      {/* Recessed Emergency Exit double doors + backlit EXIT blades */}
      {exitDoors.map((d) => (
        <EmergencyExitDoor
          key={d.key}
          position={d.pos}
          side={d.side}
          exitSignMap={textures.exitSign}
        />
      ))}
    </group>
  );
}