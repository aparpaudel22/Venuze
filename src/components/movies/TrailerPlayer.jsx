import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

export function TrailerPlayer({ movie }) {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.6);
  const [videoError, setVideoError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const elapsedRef = useRef(0);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const audioCtxRef = useRef(null);
  const gainRef = useRef(null);

  const hasVideo = Boolean(movie?.trailerUrl) && !videoError;

  useEffect(() => {
    setPlaying(false);
    setVideoError(false);
    setCurrentTime(0);
    setDuration(0);
    elapsedRef.current = 0;

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }

    const img = new Image();
    img.src = movie.bannerUrl || movie.posterUrl;
    img.onload = () => {
      imgRef.current = img;
    };
  }, [movie.id, movie.bannerUrl, movie.posterUrl, movie.trailerUrl]);

  // Sync HTML5 video element when real uploaded trailer is active
  useEffect(() => {
    if (!hasVideo || !videoRef.current) return;
    const vid = videoRef.current;
    vid.muted = muted;
    vid.volume = volume;
  }, [hasVideo, muted, volume]);

  const togglePlay = () => {
    if (hasVideo && videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
      return;
    }
    setPlaying((p) => !p);
  };

  // Fallback ambient synth audio (only when no real uploaded trailer video exists)
  useEffect(() => {
    if (hasVideo) {
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.05);
      }
      return;
    }
    if (!playing) {
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.08);
      }
      return;
    }

    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc1.frequency.value = 55;
        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.value = 82.4;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 180;

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(master);
        osc1.start();
        osc2.start();

        audioCtxRef.current = ctx;
        gainRef.current = master;
      }

      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (gainRef.current) {
        gainRef.current.gain.setTargetAtTime(muted ? 0 : volume * 0.08, audioCtxRef.current.currentTime, 0.12);
      }
    } catch {
      // ignore autoplay blocks
    }
  }, [hasVideo, playing, muted, volume]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (hasVideo) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = (t) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#07040F';
      ctx.fillRect(0, 0, w, h);

      const scenes =
        Array.isArray(movie.trailerScenes) && movie.trailerScenes.length > 0
          ? movie.trailerScenes
          : [{ title: 'NOW SHOWING', subtitle: movie.title, accent: '#7c3aed' }];
      const sceneDuration = 4.5;
      const loopT = t % (scenes.length * sceneDuration);
      const scene = scenes[Math.floor(loopT / sceneDuration)];
      const localProgress = (loopT % sceneDuration) / sceneDuration;

      const img = imgRef.current;
      if (img) {
        const scale = 1.06 + localProgress * 0.12;
        const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        let dw = w * scale;
        let dh = dw / imgAspect;
        if (dh < h * scale) {
          dh = h * scale;
          dw = dh * imgAspect;
        }
        const panX = Math.sin(t * 0.4) * 28;
        ctx.save();
        ctx.globalAlpha = playing ? 0.68 : 0.55;
        ctx.drawImage(img, (w - dw) / 2 + panX, (h - dh) / 2, dw, dh);
        ctx.restore();
      }

      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, w * 0.65);
      grad.addColorStop(0, `${scene.accent}22`);
      grad.addColorStop(1, 'rgba(7, 4, 15, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#04020a';
      ctx.fillRect(0, 0, w, h * 0.08);
      ctx.fillRect(0, h * 0.92, w, h * 0.08);

      if (playing) {
        const fade = Math.sin(localProgress * Math.PI);
        ctx.save();
        ctx.globalAlpha = Math.min(1, fade * 1.4);
        ctx.textAlign = 'center';
        ctx.fillStyle = scene.accent;
        ctx.font = '600 18px Outfit, sans-serif';
        ctx.fillText(scene.title, w / 2, h * 0.48);
        ctx.fillStyle = '#ffffff';
        ctx.font = '500 22px Plus Jakarta Sans, sans-serif';
        ctx.fillText(scene.subtitle, w / 2, h * 0.57);
        ctx.restore();
      }
    };

    if (!playing) {
      renderFrame(elapsedRef.current);
      return;
    }

    lastTsRef.current = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.1, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;
      elapsedRef.current += dt;
      renderFrame(elapsedRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [hasVideo, playing, movie]);

  return (
    <div className="relative aspect-[16/9] max-h-[380px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-black shadow-2xl">
      {hasVideo ? (
        <video
          ref={videoRef}
          src={movie.trailerUrl}
          poster={movie.bannerUrl || movie.posterUrl}
          playsInline
          preload="metadata"
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onError={() => setVideoError(true)}
          className="h-full w-full object-cover cursor-pointer"
        />
      ) : (
        <canvas ref={canvasRef} width={1280} height={720} className="h-full w-full object-cover" />
      )}

      {!playing && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={`Play trailer for ${movie.title}`}
          className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 cursor-pointer"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/80 bg-black/55 text-white">
            <Play className="h-7 w-7 ml-1 fill-white" />
          </span>
        </button>
      )}

      <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between gap-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 py-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause trailer' : 'Play trailer'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
        </button>

        {hasVideo && duration > 0 && (
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={currentTime}
            onChange={(e) => {
              const next = parseFloat(e.target.value);
              setCurrentTime(next);
              if (videoRef.current) videoRef.current.currentTime = next;
            }}
            aria-label="Seek trailer"
            className="venuze-range flex-1 cursor-pointer"
          />
        )}

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute trailer' : 'Mute trailer'}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setVolume(val);
              if (val > 0 && muted) setMuted(false);
            }}
            aria-label="Trailer volume"
            className="venuze-range w-24 sm:w-28 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}