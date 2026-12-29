import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { getHallWalkBounds } from '../../utils/hallGeometry';

const _targetPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _targetQuat = new THREE.Quaternion();

function computeSeatPovPosition(seat, out) {
  const dirLen = Math.hypot(seat.x, seat.z) || 1;
  const fwdX = -seat.x / dirLen;
  const fwdZ = -seat.z / dirLen;
  const forwardOffset = seat.category === 'recliner' ? 0.36 : 0.32;
  const safeEyeY = Math.max(seat.eyeY || 0, (seat.y || 0) + 1.24);
  return out.set(seat.x + fwdX * forwardOffset, safeEyeY, seat.z + fwdZ * forwardOffset);
}

export function CinemaCameraRig({
  hall,
  mode,
  activeSeat,
  allowFreeExplore,
  resetNonce,
  moveCommandRef,
  isSoftwareGl,
}) {
  const { camera, gl, size } = useThree();
  const controlsRef = useRef(null);

  const bounds = useMemo(() => getHallWalkBounds(hall), [hall]);
  const screenCenterY =
    hall.dimensions.screenElevationMeters + hall.dimensions.screenHeightMeters * 0.5;

  const transitionRef = useRef({
    active: true,
    pos: new THREE.Vector3(0, 4.9, hall.dimensions.lengthMeters * 0.8),
    look: new THREE.Vector3(0, screenCenterY - 0.3, hall.dimensions.lengthMeters * 0.2),
    fov: 58,
  });

  const fpYawRef = useRef(0);
  const fpPitchRef = useRef(-0.04);
  const povYawOffsetRef = useRef(0);
  const povPitchOffsetRef = useRef(0);
  const panoYawRef = useRef(0);
  const panoPitchRef = useRef(0.02);
  const draggingRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const lastPtrRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef({ w: false, a: false, s: false, d: false, shift: false });
  const snappedPovRef = useRef(false);
  const snappedFreeRef = useRef(false);

  // Sync full viewport & aspect ratio after container resize or mode switch
  useEffect(() => {
    if (!gl || !camera) return;
    gl.setScissorTest(false);
    if (size.width > 0 && size.height > 0 && camera.isPerspectiveCamera) {
      camera.aspect = size.width / size.height;
      camera.updateProjectionMatrix();
    }
  }, [gl, camera, size.width, size.height, mode]);

  useEffect(() => {
    const fallbackZ = Math.min(bounds.maxZ - 1, hall.dimensions.lengthMeters * 0.62);
    const fallbackY = bounds.floorHeightAtZ(fallbackZ) + 1.62;

    if (mode === 'seat-pov' && activeSeat) {
      povYawOffsetRef.current = 0;
      povPitchOffsetRef.current = 0;
      const dest = computeSeatPovPosition(activeSeat, new THREE.Vector3());
      transitionRef.current = {
        active: true,
        pos: dest,
        look: new THREE.Vector3(0, screenCenterY, 0.15),
        fov: 62,
      };
      if (!snappedPovRef.current) {
        snappedPovRef.current = true;
        camera.position.copy(dest);
        const dx = -dest.x;
        const dz = 0.15 - dest.z;
        const dist = Math.hypot(dx, dz) || 1;
        const baseYaw = Math.atan2(dest.x, dest.z);
        const basePitch = THREE.MathUtils.clamp(
          Math.atan2(screenCenterY - dest.y, dist),
          -0.4,
          0.45
        );
        _lookEuler.set(basePitch, baseYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_lookEuler);
        if (camera.isPerspectiveCamera) {
          camera.fov = 62;
          camera.updateProjectionMatrix();
        }
      }
    } else if (mode === 'view-360') {
      const origin = activeSeat
        ? computeSeatPovPosition(activeSeat, new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0))
        : new THREE.Vector3(0, fallbackY, fallbackZ);
      panoYawRef.current = Math.atan2(origin.x, origin.z);
      panoPitchRef.current = 0.02;
      transitionRef.current = {
        active: true,
        pos: origin,
        look: new THREE.Vector3(0, screenCenterY, 0.15),
        fov: 68,
      };
    } else if (mode === 'first-person') {
      const startZ = Math.min(
        bounds.maxZ - 0.6,
        Math.max(bounds.minZ + 1.2, hall.dimensions.lengthMeters * 0.56)
      );
      const startY = bounds.floorHeightAtZ(startZ) + 1.65;
      fpYawRef.current = 0;
      fpPitchRef.current = -0.02;
      transitionRef.current = {
        active: true,
        pos: new THREE.Vector3(0, startY, startZ),
        look: new THREE.Vector3(0, screenCenterY, 0.15),
        fov: 62,
      };
    } else {
      // Admin Free Camera — always cleanly inside hall walls with wide seating overview
      const overviewPos = new THREE.Vector3(
        Math.min(hall.dimensions.widthMeters * 0.28, 3.8),
        Math.min(hall.dimensions.heightMeters - 1.1, 4.9),
        Math.max(bounds.minZ + 3.2, hall.dimensions.lengthMeters * 0.8)
      );
      const overviewLook = new THREE.Vector3(
        0,
        screenCenterY - 0.35,
        hall.dimensions.lengthMeters * 0.2
      );
      transitionRef.current = {
        active: !snappedFreeRef.current ? false : true,
        pos: overviewPos,
        look: overviewLook,
        fov: 58,
      };
      if (!snappedFreeRef.current || resetNonce > 0) {
        snappedFreeRef.current = true;
        camera.position.copy(overviewPos);
        camera.lookAt(overviewLook);
        if (controlsRef.current) {
          controlsRef.current.target.copy(overviewLook);
          controlsRef.current.update();
        }
        if (camera.isPerspectiveCamera) {
          camera.fov = 58;
          camera.updateProjectionMatrix();
        }
        transitionRef.current.active = false;
      }
    }
  }, [mode, activeSeat, resetNonce, hall.dimensions, bounds, screenCenterY, camera]);

  // Pointer & touch drag look for Seat POV, 360°, and First-Person modes (locks mobile scroll)
  useEffect(() => {
    const dom = gl.domElement;
    if (!dom) return undefined;

    dom.style.touchAction = 'none';

    const onDown = (e) => {
      if (mode === 'free') return;
      if (e.isPrimary === false) return;
      draggingRef.current = true;
      activePointerIdRef.current = e.pointerId ?? null;
      lastPtrRef.current = { x: e.clientX, y: e.clientY };
      if (typeof e.pointerId === 'number') {
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unsupported
        }
      }
    };
    const onMove = (e) => {
      if (!draggingRef.current || mode === 'free') return;
      if (
        activePointerIdRef.current !== null &&
        typeof e.pointerId === 'number' &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      const dx = e.clientX - lastPtrRef.current.x;
      const dy = e.clientY - lastPtrRef.current.y;
      lastPtrRef.current = { x: e.clientX, y: e.clientY };
      const sens = 0.0042;
      if (mode === 'first-person') {
        fpYawRef.current -= dx * sens;
        fpPitchRef.current = THREE.MathUtils.clamp(fpPitchRef.current - dy * sens, -0.75, 0.82);
      } else if (mode === 'view-360') {
        panoYawRef.current -= dx * sens * 1.15;
        panoPitchRef.current = THREE.MathUtils.clamp(panoPitchRef.current - dy * sens, -0.68, 0.72);
      } else if (mode === 'seat-pov') {
        povYawOffsetRef.current = THREE.MathUtils.clamp(
          povYawOffsetRef.current - dx * sens,
          -1.2,
          1.2
        );
        povPitchOffsetRef.current = THREE.MathUtils.clamp(
          povPitchOffsetRef.current - dy * sens,
          -0.45,
          0.55
        );
      }
    };
    const onUp = (e) => {
      if (
        activePointerIdRef.current !== null &&
        typeof e?.pointerId === 'number' &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      draggingRef.current = false;
      if (activePointerIdRef.current !== null) {
        try {
          dom.releasePointerCapture(activePointerIdRef.current);
        } catch {
          // ignore
        }
      }
      activePointerIdRef.current = null;
    };
    const onTouchMove = (e) => {
      if (mode !== 'free' && e.cancelable) {
        e.preventDefault();
      }
    };

    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gl, mode]);

  // WASD / Arrow keyboard walking in First-Person mode
  useEffect(() => {
    const onKey = (down) => (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') keysRef.current.w = down;
      if (k === 's' || k === 'arrowdown') keysRef.current.s = down;
      if (k === 'a' || k === 'arrowleft') keysRef.current.a = down;
      if (k === 'd' || k === 'arrowright') keysRef.current.d = down;
      if (k === 'shift') keysRef.current.shift = down;
    };
    const downH = onKey(true);
    const upH = onKey(false);
    window.addEventListener('keydown', downH);
    window.addEventListener('keyup', upH);
    return () => {
      window.removeEventListener('keydown', downH);
      window.removeEventListener('keyup', upH);
    };
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const tr = transitionRef.current;

    if (camera.isPerspectiveCamera && Math.abs(camera.fov - tr.fov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, tr.fov, 6, dt);
      camera.updateProjectionMatrix();
    }

    if (mode === 'free') {
      if (tr.active) {
        camera.position.lerp(tr.pos, 1 - Math.exp(-6.5 * dt));
        if (controlsRef.current) {
          controlsRef.current.target.lerp(tr.look, 1 - Math.exp(-6.5 * dt));
          controlsRef.current.update();
        }
        if (camera.position.distanceTo(tr.pos) < 0.05) {
          tr.active = false;
        }
      }
      return;
    }

    if (mode === 'seat-pov' && activeSeat) {
      computeSeatPovPosition(activeSeat, _targetPos);
      camera.position.lerp(_targetPos, 1 - Math.exp(-8 * dt));

      const baseYaw = Math.atan2(_targetPos.x, _targetPos.z);
      const dx = -_targetPos.x;
      const dz = 0.15 - _targetPos.z;
      const dist = Math.hypot(dx, dz) || 1;
      const basePitch = THREE.MathUtils.clamp(
        Math.atan2(screenCenterY - _targetPos.y, dist),
        -0.4,
        0.45
      );

      _lookEuler.set(
        basePitch + povPitchOffsetRef.current,
        baseYaw + povYawOffsetRef.current,
        0,
        'YXZ'
      );
      _targetQuat.setFromEuler(_lookEuler);
      camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-10 * dt));
      return;
    }

    if (mode === 'view-360') {
      camera.position.lerp(tr.pos, 1 - Math.exp(-6.5 * dt));
      if (!draggingRef.current) {
        panoYawRef.current += dt * 0.045;
      }
      _lookEuler.set(panoPitchRef.current, panoYawRef.current, 0, 'YXZ');
      _targetQuat.setFromEuler(_lookEuler);
      camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-10 * dt));
      return;
    }

    if (mode === 'first-person') {
      if (tr.active) {
        camera.position.lerp(tr.pos, 1 - Math.exp(-6 * dt));
        if (camera.position.distanceTo(tr.pos) < 0.08) tr.active = false;
      }

      const cmd = moveCommandRef ? moveCommandRef.current : { fwd: 0, right: 0 };
      const moveFwd =
        (keysRef.current.w ? 1 : 0) - (keysRef.current.s ? 1 : 0) + (cmd.fwd || 0);
      const moveRight =
        (keysRef.current.d ? 1 : 0) - (keysRef.current.a ? 1 : 0) + (cmd.right || 0);

      if (moveFwd !== 0 || moveRight !== 0) {
        tr.active = false;
        const speed = keysRef.current.shift ? 5.2 : 3.4;
        _fwd.set(-Math.sin(fpYawRef.current), 0, -Math.cos(fpYawRef.current)).normalize();
        _right.crossVectors(_fwd, _up).normalize();
        camera.position.addScaledVector(_fwd, moveFwd * speed * dt);
        camera.position.addScaledVector(_right, moveRight * speed * dt);
      }

      camera.position.x = THREE.MathUtils.clamp(camera.position.x, bounds.minX, bounds.maxX);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, bounds.minZ, bounds.maxZ);
      const eyeTargetY = bounds.floorHeightAtZ(camera.position.z) + 1.65;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, eyeTargetY, 9, dt);

      _lookEuler.set(fpPitchRef.current, fpYawRef.current, 0, 'YXZ');
      _targetQuat.setFromEuler(_lookEuler);
      camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-12 * dt));
    }
  });

  if (mode !== 'free' || !allowFreeExplore) return null;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!isSoftwareGl}
      dampingFactor={0.07}
      enablePan
      enableZoom
      minDistance={1.5}
      maxDistance={Math.max(14, hall.dimensions.lengthMeters * 0.96)}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.495}
      onStart={() => {
        transitionRef.current.active = false;
      }}
    />
  );
}