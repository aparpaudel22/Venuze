import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, Noise, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatNpr, getScreenAngleLabel } from '../../utils/hallGeometry';
import {
  createCinemaTextures,
  disposeCinemaTextures,
  resolveVisualProfile,
} from './cinemaTextures';
import { CinemaLighting } from './CinemaLighting';
import { CinemaScreen } from './CinemaScreen';
import { CinemaArchitecture } from './CinemaArchitecture';
import { CinemaWalkwaysAndDoors } from './CinemaWalkwaysAndDoors';
import { CinemaSeats } from './CinemaSeats';
import { CinemaCameraRig } from './CinemaCameraRig';

function detectSoftwareGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function normalizeHallDimensions(hall) {
  if (!hall || !hall.dimensions) return null;
  const d = hall.dimensions;
  const num = (v, fb) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fb);
  return {
    ...hall,
    dimensions: {
      ...d,
      widthMeters: num(d.widthMeters, 14),
      lengthMeters: num(d.lengthMeters, 18),
      heightMeters: num(d.heightMeters ?? d.ceilingHeightMeters, 7.5),
      screenWidthMeters: num(d.screenWidthMeters, 10),
      screenHeightMeters: num(d.screenHeightMeters, 4.5),
      screenElevationMeters: Number.isFinite(Number(d.screenElevationMeters))
        ? Math.max(0.4, Number(d.screenElevationMeters))
        : 1.4,
      firstRowDistanceMeters: num(d.firstRowDistanceMeters, 4),
      lastRowDistanceMeters: num(d.lastRowDistanceMeters, 15),
      rowSpacingMeters: num(d.rowSpacingMeters, 1.05),
      seatSpacingMeters: num(d.seatSpacingMeters, 0.62),
      aisleWidthMeters: num(d.aisleWidthMeters, 1.1),
      floorInclinationDeg: Number.isFinite(Number(d.floorInclinationDeg))
        ? Math.max(0, Number(d.floorInclinationDeg))
        : 12,
    },
    rows: Array.isArray(hall.rows) ? hall.rows : [],
  };
}

class CanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#09090d] p-6 text-center text-slate-300">
          <div className="max-w-md space-y-2 rounded-xl border border-white/10 bg-[#121218] p-5">
            <p className="text-sm font-semibold text-white">3D Viewer unavailable</p>
            <p className="text-xs text-slate-400">
              WebGL could not initialize in this browser context. Please reload or use the 2D seating chart.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CinemaPostFX({ profile }) {
  return (
    <EffectComposer multisampling={0} resolutionScale={1}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.25}
        luminanceSmoothing={0.35}
        intensity={Math.min(0.32, profile.bloomStrength)}
      />
      <Vignette eskil={false} offset={0.28} darkness={Math.min(0.34, profile.vignetteStrength)} />
      <Noise opacity={Math.min(0.022, profile.grainIntensity)} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

function CinemaSceneContent({
  hall,
  seats,
  movie,
  selectedSeatIds,
  activeSeat,
  mode,
  allowFreeExplore,
  resetNonce,
  moveCommandRef,
  isSoftwareGl,
  hoveredSeatId,
  onHoverSeat,
  onSelectSeat,
  onSetActiveSeat,
  onJumpToPov,
  screenMuted,
  screenVolume,
  onScreenVideoAvailable,
}) {
  const profile = useMemo(() => resolveVisualProfile(hall), [hall]);
  const [screenGlowHex, setScreenGlowHex] = useState('#b3ccf0');
  const textures = useMemo(() => createCinemaTextures(isSoftwareGl ? 4 : 8), [isSoftwareGl]);

  useEffect(() => {
    return () => disposeCinemaTextures(textures);
  }, [textures]);

  const handleGlow = useCallback((hex) => {
    if (typeof hex === 'string' && hex.startsWith('#')) {
      setScreenGlowHex(hex);
    }
  }, []);

  const hiddenSeatId = mode === 'seat-pov' && activeSeat ? activeSeat.id : null;

  return (
    <>
      <CinemaLighting
        hall={hall}
        profile={profile}
        screenGlowHex={screenGlowHex}
        isSoftwareGl={isSoftwareGl}
      />
      <CinemaArchitecture
        hall={hall}
        textures={textures}
        profile={profile}
        screenGlowHex={screenGlowHex}
        isSoftwareGl={isSoftwareGl}
      />
      <CinemaScreen
        hall={hall}
        movie={movie}
        textures={textures}
        profile={profile}
        isSoftwareGl={isSoftwareGl}
        onGlowColorChange={handleGlow}
        screenMuted={screenMuted}
        screenVolume={screenVolume}
        onScreenVideoAvailable={onScreenVideoAvailable}
      />
      <CinemaWalkwaysAndDoors
        hall={hall}
        seats={seats}
        textures={textures}
        profile={profile}
        isSoftwareGl={isSoftwareGl}
      />
      <CinemaSeats
        hall={hall}
        seats={seats}
        textures={textures}
        profile={profile}
        selectedSeatIds={selectedSeatIds}
        hoveredSeatId={hoveredSeatId}
        hiddenSeatId={hiddenSeatId}
        onSelectSeat={onSelectSeat}
        onSetActiveSeat={onSetActiveSeat}
        onJumpToPov={onJumpToPov}
        onHoverSeat={onHoverSeat}
        isSoftwareGl={isSoftwareGl}
      />
      <CinemaCameraRig
        hall={hall}
        mode={mode}
        activeSeat={activeSeat}
        allowFreeExplore={allowFreeExplore}
        resetNonce={resetNonce}
        moveCommandRef={moveCommandRef}
        isSoftwareGl={isSoftwareGl}
      />
      {!isSoftwareGl && <CinemaPostFX profile={profile} />}
    </>
  );
}

export function CinemaHall3DViewer({
  hall,
  seats = [],
  movie,
  selectedSeatIds = [],
  activeSeatId = null,
  initialMode = 'free',
  allowFreeExplore = false,
  onSelectSeat,
  onSetActiveSeat,
  onClose,
  compact = false,
}) {
  const safeHall = useMemo(() => normalizeHallDimensions(hall), [hall]);
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const profile = useMemo(() => resolveVisualProfile(safeHall), [safeHall]);

  const resolvedInitialMode =
    !allowFreeExplore && initialMode === 'free' ? 'seat-pov' : initialMode;

  const [mode, setMode] = useState(resolvedInitialMode);
  const [hudExpanded, setHudExpanded] = useState(true);
  const [hoveredSeat, setHoveredSeat] = useState(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [screenMuted, setScreenMuted] = useState(true);
  const [screenVolume, setScreenVolume] = useState(0.7);
  const [hasScreenVideo, setHasScreenVideo] = useState(false);

  const moveCommandRef = useRef({ fwd: 0, right: 0 });

  useEffect(() => {
    if (!allowFreeExplore && mode === 'free') {
      setMode('seat-pov');
    }
  }, [allowFreeExplore, mode]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key.toLowerCase() === 'h') setHudExpanded((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selectableSeats = useMemo(
    () => seats.filter((s) => s.category !== 'blocked' && s.category !== 'aisle'),
    [seats]
  );

  const activeSeat = useMemo(() => {
    if (activeSeatId) {
      const f = seats.find((s) => s.id === activeSeatId);
      if (f) return f;
    }
    if (selectedSeatIds.length > 0) {
      const f = seats.find((s) => s.id === selectedSeatIds[selectedSeatIds.length - 1]);
      if (f) return f;
    }
    return (
      selectableSeats.find((s) => s.id === 'F8') ||
      selectableSeats.find((s) => s.id === 'I5') ||
      selectableSeats[Math.floor(selectableSeats.length * 0.55)] ||
      null
    );
  }, [activeSeatId, selectedSeatIds, seats, selectableSeats]);

  const stepActiveSeat = useCallback(
    (delta) => {
      if (!selectableSeats.length) return;
      const idx = activeSeat ? selectableSeats.findIndex((s) => s.id === activeSeat.id) : 0;
      const next = (idx + delta + selectableSeats.length) % selectableSeats.length;
      if (onSetActiveSeat) onSetActiveSeat(selectableSeats[next].id);
    },
    [selectableSeats, activeSeat, onSetActiveSeat]
  );

  const handleJumpToPov = useCallback(
    (seatId) => {
      if (onSetActiveSeat) onSetActiveSeat(seatId);
      setMode('seat-pov');
    },
    [onSetActiveSeat]
  );

  const cameraModes = useMemo(() => {
    const items = [];
    if (allowFreeExplore) items.push({ id: 'free', label: 'Free', icon: Camera });
    items.push({ id: 'seat-pov', label: 'Seat POV', icon: Eye });
    items.push({ id: 'view-360', label: '360°', icon: Compass });
    items.push({ id: 'first-person', label: 'Walk', icon: Footprints });
    return items;
  }, [allowFreeExplore]);

  const bindMoveBtn = (fwd, right) => ({
    onPointerDown: () => {
      moveCommandRef.current = { fwd, right };
    },
    onPointerUp: () => {
      moveCommandRef.current = { fwd: 0, right: 0 };
    },
    onPointerCancel: () => {
      moveCommandRef.current = { fwd: 0, right: 0 };
    },
    onPointerLeave: () => {
      moveCommandRef.current = { fwd: 0, right: 0 };
    },
  });

  if (!safeHall) {
    return (
      <div className="flex h-full min-h-[360px] w-full items-center justify-center bg-[#0b0b10] text-xs text-slate-400">
        Hall geometry not configured yet.
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#0b0b10] select-none touch-none overscroll-none ${
        compact ? 'h-full min-h-[460px] rounded-2xl border border-white/10' : 'h-full min-h-[540px]'
      }`}
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
    >
      <CanvasErrorBoundary>
        {contextLost ? (
          <div className="flex h-full w-full items-center justify-center bg-[#0b0b10] text-center text-slate-300">
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#121218] p-5">
              <p className="text-sm font-semibold text-white">Graphics context paused</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
              >
                Reload Viewer
              </button>
            </div>
          </div>
        ) : (
          <Canvas
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              display: 'block',
              touchAction: 'none',
            }}
            resize={{ scroll: false, debounce: 0 }}
            shadows={isSoftwareGl ? false : 'percentage'}
            dpr={isSoftwareGl ? 1 : [1, 2]}
            camera={{
              fov: 58,
              near: 0.1,
              far: 120,
              position: [
                Math.min(safeHall.dimensions.widthMeters * 0.28, 3.8),
                Math.min(safeHall.dimensions.heightMeters - 1.1, 4.9),
                safeHall.dimensions.lengthMeters * 0.8,
              ],
            }}
            gl={{
              antialias: !isSoftwareGl,
              powerPreference: 'high-performance',
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: Math.max(1.2, profile.exposure),
              outputColorSpace: THREE.SRGBColorSpace,
            }}
            onCreated={({ gl }) => {
              gl.domElement.style.touchAction = 'none';
              gl.domElement.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                setContextLost(true);
              });
            }}
          >
            <CinemaSceneContent
              hall={safeHall}
              seats={seats}
              movie={movie}
              selectedSeatIds={selectedSeatIds}
              activeSeat={activeSeat}
              mode={mode}
              allowFreeExplore={allowFreeExplore}
              resetNonce={resetNonce}
              moveCommandRef={moveCommandRef}
              isSoftwareGl={isSoftwareGl}
              hoveredSeatId={hoveredSeat ? hoveredSeat.id : null}
              onHoverSeat={setHoveredSeat}
              onSelectSeat={onSelectSeat}
              onSetActiveSeat={onSetActiveSeat}
              onJumpToPov={handleJumpToPov}
              screenMuted={screenMuted}
              screenVolume={screenVolume}
              onScreenVideoAvailable={setHasScreenVideo}
            />
          </Canvas>
        )}
      </CanvasErrorBoundary>

      {/* Minimal Top Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3.5">
        <div
          className="pointer-events-auto rounded-lg border border-white/10 px-3 py-2 text-left"
          style={{ backgroundColor: 'rgba(9, 9, 13, 0.82)' }}
        >
          <p className="text-[11px] font-semibold tracking-wide text-amber-200/90 uppercase">
            {safeHall.name}
          </p>
          <p className="text-[11px] text-slate-300">
            {movie ? movie.title : 'Auditorium Preview'}
            {activeSeat && mode === 'seat-pov' ? `  •  Seat ${activeSeat.id}` : ''}
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {hasScreenVideo && (
            <button
              type="button"
              onClick={() => {
                setScreenMuted((m) => {
                  const next = !m;
                  if (!next && screenVolume === 0) setScreenVolume(0.7);
                  return next;
                });
              }}
              title={screenMuted ? 'Turn trailer sound on' : 'Mute trailer sound'}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
                screenMuted
                  ? 'border-white/10 text-slate-200 hover:bg-white/10'
                  : 'border-amber-300/40 text-amber-200 hover:bg-amber-400/20'
              }`}
              style={{ backgroundColor: 'rgba(9, 9, 13, 0.82)' }}
            >
              {screenMuted || screenVolume === 0 ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sound Off</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sound On</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setResetNonce((n) => n + 1)}
            title="Reset camera"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/10 cursor-pointer"
            style={{ backgroundColor: 'rgba(9, 9, 13, 0.82)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close 3D view"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/10 cursor-pointer"
              style={{ backgroundColor: 'rgba(9, 9, 13, 0.82)' }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Hover Seat Tooltip */}
      {hoveredSeat && (
        <div
          className="pointer-events-none absolute top-16 left-3.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-slate-100"
          style={{ backgroundColor: 'rgba(10, 10, 15, 0.9)' }}
        >
          <span className="font-semibold text-amber-200">Seat {hoveredSeat.id}</span>
          <span className="mx-1.5 text-slate-500">|</span>
          <span className="capitalize text-slate-300">{hoveredSeat.category}</span>
          <span className="mx-1.5 text-slate-500">|</span>
          <span className="text-emerald-300">{formatNpr(hoveredSeat.priceNpr)}</span>
          <span className="ml-2 text-slate-400">({getScreenAngleLabel(hoveredSeat.horizontalAngleDeg)})</span>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setHudExpanded((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-[10px] font-medium tracking-wider text-slate-300 uppercase hover:text-white cursor-pointer"
          style={{ backgroundColor: 'rgba(9, 9, 13, 0.82)' }}
        >
          {hudExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          <span>{hudExpanded ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {hudExpanded && (
          <div
            className="pointer-events-auto flex max-w-[min(920px,94vw)] flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2"
            style={{ backgroundColor: 'rgba(9, 9, 13, 0.88)' }}
          >
            <div className="flex items-center gap-1">
              {cameraModes.map(({ id, label, icon: Icon }) => {
                const active = mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400/20 text-amber-200 border border-amber-300/35'
                        : 'border border-transparent text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {activeSeat && (mode === 'seat-pov' || mode === 'view-360') && (
              <>
                <span className="h-5 w-px bg-white/10" aria-hidden="true" />
                <div className="flex items-center gap-1.5 text-[11px] text-slate-200">
                  <button
                    type="button"
                    onClick={() => stepActiveSeat(-1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer"
                    title="Previous seat"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <div className="px-2 text-center leading-tight">
                    <div className="font-semibold text-white">Seat {activeSeat.id}</div>
                    <div className="text-[10px] text-slate-400">
                      {activeSeat.distanceToScreenM}m • {activeSeat.screenVisibilityPct}% view
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => stepActiveSeat(1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer"
                    title="Next seat"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}

            {hasScreenVideo && (
              <>
                <span className="h-5 w-px bg-white/10" aria-hidden="true" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setScreenMuted((m) => {
                        const next = !m;
                        if (!next && screenVolume === 0) setScreenVolume(0.7);
                        return next;
                      });
                    }}
                    title={screenMuted ? 'Unmute screen trailer' : 'Mute screen trailer'}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    {screenMuted || screenVolume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-amber-200" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={screenMuted ? 0 : screenVolume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setScreenVolume(val);
                      if (val > 0 && screenMuted) setScreenMuted(false);
                      if (val === 0 && !screenMuted) setScreenMuted(true);
                    }}
                    aria-label="Cinema screen trailer volume"
                    className="venuze-range w-16 sm:w-20 cursor-pointer"
                  />
                </div>
              </>
            )}

            {mode === 'first-person' && (
              <>
                <span className="h-5 w-px bg-white/10" aria-hidden="true" />
                <div className="flex items-center gap-1 text-[10px] text-slate-300">
                  <button
                    type="button"
                    {...bindMoveBtn(1, 0)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer touch-none"
                    title="Walk forward (W)"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    {...bindMoveBtn(-1, 0)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer touch-none"
                    title="Walk backward (S)"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    {...bindMoveBtn(0, -1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer touch-none"
                    title="Strafe left (A)"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    {...bindMoveBtn(0, 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 hover:bg-white/10 cursor-pointer touch-none"
                    title="Strafe right (D)"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <span className="ml-1 hidden text-slate-400 sm:inline">WASD + drag to look</span>
                </div>
              </>
            )}

            {mode !== 'first-person' && (
              <span className="hidden text-[10px] text-slate-400 md:inline">
                Drag to look • Click seat to select • Double-click for POV
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}