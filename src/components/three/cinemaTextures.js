import * as THREE from 'three';

export const DEFAULT_VISUAL_PROFILE = {
  wallPaletteHex: '#332b28',
  carpetPaletteHex: '#252834',
  seatPaletteHex: '#5e2c42',
  accentLightHex: '#f2c98a',
  bgHex: '#0b0b10',
  warmth: 0.65,
  contrast: 1.04,
  exposure: 1.24,
  bloomStrength: 0.2,
  grainIntensity: 0.014,
  fogDensity: 0.01,
  vignetteStrength: 0.26,
  clearcoatLevel: 0.45,
  roughnessBias: -0.04,
  screenCurvatureDeg: 10,
  hasBrassTrim: true,
  hasPlanarStage: true,
};

export function resolveVisualProfile(hall) {
  const raw = hall && hall.visualProfile ? hall.visualProfile : {};
  const clamp = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  const safeHex = (v, fallback) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fallback;

  return {
    wallPaletteHex: safeHex(raw.wallPaletteHex, DEFAULT_VISUAL_PROFILE.wallPaletteHex),
    carpetPaletteHex: safeHex(raw.carpetPaletteHex, DEFAULT_VISUAL_PROFILE.carpetPaletteHex),
    seatPaletteHex: safeHex(raw.seatPaletteHex, DEFAULT_VISUAL_PROFILE.seatPaletteHex),
    accentLightHex: safeHex(raw.accentLightHex, DEFAULT_VISUAL_PROFILE.accentLightHex),
    bgHex: safeHex(raw.bgHex, DEFAULT_VISUAL_PROFILE.bgHex),
    warmth: clamp(raw.warmth, 0, 1, DEFAULT_VISUAL_PROFILE.warmth),
    contrast: clamp(raw.contrast, 0.95, 1.25, DEFAULT_VISUAL_PROFILE.contrast),
    exposure: clamp(raw.exposure, 0.9, 1.35, DEFAULT_VISUAL_PROFILE.exposure),
    bloomStrength: clamp(raw.bloomStrength, 0.08, 0.55, DEFAULT_VISUAL_PROFILE.bloomStrength),
    grainIntensity: clamp(raw.grainIntensity, 0, 0.04, DEFAULT_VISUAL_PROFILE.grainIntensity),
    fogDensity: clamp(raw.fogDensity, 0.005, 0.028, DEFAULT_VISUAL_PROFILE.fogDensity),
    vignetteStrength: clamp(raw.vignetteStrength, 0.12, 0.55, DEFAULT_VISUAL_PROFILE.vignetteStrength),
    clearcoatLevel: clamp(raw.clearcoatLevel, 0, 1, DEFAULT_VISUAL_PROFILE.clearcoatLevel),
    roughnessBias: clamp(raw.roughnessBias, -0.25, 0.25, DEFAULT_VISUAL_PROFILE.roughnessBias),
    screenCurvatureDeg: clamp(raw.screenCurvatureDeg, 0, 28, DEFAULT_VISUAL_PROFILE.screenCurvatureDeg),
    hasBrassTrim: typeof raw.hasBrassTrim === 'boolean' ? raw.hasBrassTrim : DEFAULT_VISUAL_PROFILE.hasBrassTrim,
    hasPlanarStage:
      typeof raw.hasPlanarStage === 'boolean' ? raw.hasPlanarStage : DEFAULT_VISUAL_PROFILE.hasPlanarStage,
  };
}

export function attachSecondaryUv(geometry) {
  if (!geometry || !geometry.attributes || !geometry.attributes.uv) return geometry;
  const uv = geometry.attributes.uv;
  if (!geometry.attributes.uv1) {
    geometry.setAttribute('uv1', uv.clone());
  }
  if (!geometry.attributes.uv2) {
    geometry.setAttribute('uv2', uv.clone());
  }
  return geometry;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2D(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y, periodX, periodY, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % periodX) + periodX) % periodX;
  const y0 = ((yi % periodY) + periodY) % periodY;
  const x1 = (x0 + 1) % periodX;
  const y1 = (y0 + 1) % periodY;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbmTileable(u, v, baseFreq, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise2D(u * freq, v * freq, freq, freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function heightBufferToNormalTexture(heightData, size, strength, maxAnisotropy) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const t = sample(x, y - 1);
      const b = sample(x, y + 1);
      const dx = (l - r) * strength;
      const dy = (t - b) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, { isColor: false, maxAnisotropy });
}

function scalarBufferToTexture(buffer, size, maxAnisotropy) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(buffer[i] * 255)));
    const idx = i * 4;
    d[idx] = v;
    d[idx + 1] = v;
    d[idx + 2] = v;
    d[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, { isColor: false, maxAnisotropy });
}

function configureTexture(canvas, options = {}) {
  const {
    isColor = false,
    repeatX = 1,
    repeatY = 1,
    wrap = THREE.RepeatWrapping,
    maxAnisotropy = 8,
  } = options;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, maxAnisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCarpetPBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  const rng = makeRng(1013);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      const macro = fbmTileable(u, v, 6, 4, 17);
      const pile = rng() * 0.25 + fbmTileable(u, v, 48, 2, 71) * 0.75;
      // Subtle commercial herringbone / woven rib
      const diag = Math.sin((x + (Math.floor(y / 16) % 2 === 0 ? y : -y)) * 0.45);
      const motif =
        0.5 +
        0.25 * Math.sin(u * Math.PI * 8) * Math.cos(v * Math.PI * 8) +
        0.15 * diag;

      const h = Math.max(0, Math.min(1, pile * 0.65 + motif * 0.2 + macro * 0.15));
      height[idx] = h;
      rough[idx] = 0.86 + (1 - h) * 0.11;
      ao[idx] = 0.68 + h * 0.32;

      const base = 175 + macro * 35 + pile * 22 + motif * 14;
      img.data[p] = Math.min(255, base * 0.98);
      img.data[p + 1] = Math.min(255, base * 0.96);
      img.data[p + 2] = Math.min(255, base * 1.04);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    normalMap: heightBufferToNormalTexture(height, size, 3.2, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
    aoMap: scalarBufferToTexture(ao, size, maxAnisotropy),
  };
}

function createWalnutSlatPBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  const slats = 12;
  const slatW = size / slats;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      const slatIdx = Math.floor(x / slatW);
      const local = (x % slatW) / slatW;
      const isFelt = local < 0.24 || local > 0.96;

      if (isFelt) {
        const feltNoise = fbmTileable(u, v, 32, 3, 211);
        height[idx] = 0.08 + feltNoise * 0.06;
        rough[idx] = 0.96;
        ao[idx] = 0.28 + feltNoise * 0.14;
        const c = 18 + feltNoise * 14;
        img.data[p] = c;
        img.data[p + 1] = c * 0.96;
        img.data[p + 2] = c * 0.98;
        img.data[p + 3] = 255;
      } else {
        const inner = (local - 0.24) / 0.72;
        const bevel = Math.min(1, Math.min(inner, 1 - inner) / 0.08);
        const slatSeed = hash2D(slatIdx, 3, 97);
        const warp = fbmTileable(u + slatSeed * 0.7, v * 0.4, 8, 4, 307);
        const grain = 0.5 + 0.5 * Math.sin((inner * 14 + warp * 5.2 + slatSeed * 9) * Math.PI);
        const pores = fbmTileable(u * 2, v * 0.5, 24, 2, 419);
        const tone = 0.78 + slatSeed * 0.34;

        height[idx] = 0.35 + bevel * 0.58 + (grain - 0.5) * 0.05;
        rough[idx] = 0.4 + grain * 0.16 + pores * 0.08;
        ao[idx] = 0.6 + bevel * 0.4;

        const r = (92 + grain * 36 + pores * 12) * tone;
        const g = (60 + grain * 24 + pores * 8) * tone;
        const b = (40 + grain * 15 + pores * 6) * tone;
        img.data[p] = Math.max(0, Math.min(255, r));
        img.data[p + 1] = Math.max(0, Math.min(255, g));
        img.data[p + 2] = Math.max(0, Math.min(255, b));
        img.data[p + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    normalMap: heightBufferToNormalTexture(height, size, 6.8, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
    aoMap: scalarBufferToTexture(ao, size, maxAnisotropy),
  };
}

function createVelvetPBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  const rng = makeRng(2029);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      // Subtle diamond upholstery weave & vertical channel stitching
      const weave = 0.5 + 0.5 * Math.sin(x * 1.1) * Math.sin(y * 1.1);
      const micro = fbmTileable(u, v, 32, 3, 503);
      const nap = rng() * 0.14;
      const stitchX = Math.abs((u * 4) % 1 - 0.5);
      const seam = stitchX < 0.018 ? 0.45 : 1;
      const cushionPuff = 0.85 + 0.15 * Math.sin(stitchX * Math.PI * 2);

      const h = (micro * 0.42 + weave * 0.32 + nap) * seam * cushionPuff;
      height[idx] = Math.max(0, Math.min(1, h));
      rough[idx] = 0.78 + (1 - micro) * 0.14;
      ao[idx] = (0.72 + micro * 0.28) * (seam < 1 ? 0.62 : 1);

      const val = (205 + micro * 38 + weave * 12) * (seam < 1 ? 0.65 : 1);
      img.data[p] = Math.min(255, val);
      img.data[p + 1] = Math.min(255, val);
      img.data[p + 2] = Math.min(255, val);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    normalMap: heightBufferToNormalTexture(height, size, 2.8, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
    aoMap: scalarBufferToTexture(ao, size, maxAnisotropy),
  };
}

function createLeatherPBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      const grain = fbmTileable(u, v, 42, 3, 617);
      const crease = fbmTileable(u, v * 0.5, 8, 3, 709);
      const pebble = Math.pow(grain, 1.35);
      const stitchX = Math.abs((u * 2) % 1 - 0.5);
      const stitchY = Math.abs((v * 2) % 1 - 0.5);
      const seam = stitchX < 0.014 || stitchY < 0.014 ? 0.55 : 1;

      const h = (pebble * 0.6 + crease * 0.4) * seam;
      height[idx] = h;
      rough[idx] = 0.28 + (1 - pebble) * 0.2 + (seam < 1 ? 0.25 : 0);

      const val = (205 + crease * 32 + pebble * 18) * (seam < 1 ? 0.68 : 1);
      img.data[p] = Math.min(255, val);
      img.data[p + 1] = Math.min(255, val);
      img.data[p + 2] = Math.min(255, val);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    normalMap: heightBufferToNormalTexture(height, size, 3.0, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
  };
}

function createBrushedMetalPBR(maxAnisotropy) {
  const size = 256;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const rng = makeRng(4441);

  for (let y = 0; y < size; y += 1) {
    const streak = rng() * 0.5 + 0.5;
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x;
      const n = fbmTileable(x / size, y / size, 6, 2, 811);
      const val = streak * 0.72 + n * 0.28;
      height[idx] = val;
      rough[idx] = 0.2 + (1 - val) * 0.2;
    }
  }
  return {
    normalMap: heightBufferToNormalTexture(height, size, 1.4, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
  };
}

function createMarblePBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      const warp = fbmTileable(u, v, 5, 5, 911);
      const veinRaw = Math.sin((u * 3 + v * 1.8 + warp * 2.6) * Math.PI * 2);
      const vein = Math.pow(Math.max(0, 1 - Math.abs(veinRaw)), 14);
      const haze = fbmTileable(u, v, 10, 3, 947);

      const base = 18 + haze * 16;
      img.data[p] = Math.min(255, base + vein * 95);
      img.data[p + 1] = Math.min(255, base + vein * 88);
      img.data[p + 2] = Math.min(255, base + 4 + vein * 82);
      img.data[p + 3] = 255;

      rough[idx] = 0.14 + haze * 0.1 + vein * 0.12;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
  };
}

function createConcretePBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      const macro = fbmTileable(u, v, 6, 4, 1201);
      const fine = fbmTileable(u, v, 28, 2, 1259);
      const joint = Math.abs((u * 2) % 1) < 0.008 || Math.abs((v * 2) % 1) < 0.008 ? 0.55 : 1;

      const h = (macro * 0.65 + fine * 0.35) * joint;
      height[idx] = h;
      rough[idx] = 0.72 + (1 - h) * 0.22;

      const c = (28 + macro * 26 + fine * 10) * joint;
      img.data[p] = c;
      img.data[p + 1] = c * 0.99;
      img.data[p + 2] = c * 1.02;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
    normalMap: heightBufferToNormalTexture(height, size, 2.2, maxAnisotropy),
    roughnessMap: scalarBufferToTexture(rough, size, maxAnisotropy),
  };
}

function createCeilingTilePBR(maxAnisotropy) {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const ctx = albedo.getContext('2d');
  ctx.fillStyle = '#181a20';
  ctx.fillRect(0, 0, size, size);

  // Micro-perforated dark acoustic grid (4x4 tiles)
  const cells = 4;
  const step = size / cells;
  ctx.fillStyle = '#121318';
  for (let gy = 0; gy < cells; gy += 1) {
    for (let gx = 0; gx < cells; gx += 1) {
      ctx.fillRect(gx * step + 4, gy * step + 4, step - 8, step - 8);
    }
  }
  ctx.strokeStyle = '#090a0d';
  ctx.lineWidth = 6;
  for (let i = 0; i <= cells; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }
  // Fine acoustic pinholes
  ctx.fillStyle = '#08090c';
  for (let y = 12; y < size; y += 16) {
    for (let x = 12; x < size; x += 16) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  return {
    map: configureTexture(albedo, { isColor: true, maxAnisotropy }),
  };
}

function createSpeakerGrilleTexture(maxAnisotropy) {
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1a1c22';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#090a0d';
  const step = 12;
  for (let y = 0; y < size; y += step) {
    const offset = (Math.floor(y / step) % 2) * (step / 2);
    for (let x = 0; x < size; x += step) {
      ctx.beginPath();
      ctx.arc(x + offset, y + step / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTexture(c, { isColor: true, repeatX: 2, repeatY: 2, maxAnisotropy });
}

function createExitSignTexture(maxAnisotropy) {
  const w = 512;
  const h = 192;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#073b22';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Subtle top-down backlit diffusion gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(110,231,183,0.22)');
  grad.addColorStop(0.5, 'rgba(16,185,129,0.08)');
  grad.addColorStop(1, 'rgba(5,46,22,0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(16, 16, w - 32, h - 32);

  // Crisp EXIT text
  ctx.fillStyle = '#ecfdf5';
  ctx.font = '800 108px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', w / 2 - 20, h / 2 + 4);

  // Directional arrow
  ctx.beginPath();
  ctx.moveTo(w - 110, h / 2 - 36);
  ctx.lineTo(w - 58, h / 2);
  ctx.lineTo(w - 110, h / 2 + 36);
  ctx.closePath();
  ctx.fill();

  return configureTexture(c, {
    isColor: true,
    wrap: THREE.ClampToEdgeWrapping,
    maxAnisotropy,
  });
}

export function createCinemaTextures(maxAnisotropy = 8) {
  const carpet = createCarpetPBR(maxAnisotropy);
  const walnut = createWalnutSlatPBR(maxAnisotropy);
  const velvet = createVelvetPBR(maxAnisotropy);
  const leather = createLeatherPBR(maxAnisotropy);
  const metal = createBrushedMetalPBR(maxAnisotropy);
  const marble = createMarblePBR(maxAnisotropy);
  const concrete = createConcretePBR(maxAnisotropy);
  const ceiling = createCeilingTilePBR(maxAnisotropy);
  const speakerGrille = createSpeakerGrilleTexture(maxAnisotropy);
  const exitSign = createExitSignTexture(maxAnisotropy);

  return {
    carpet,
    walnut,
    velvet,
    leather,
    metal,
    marble,
    concrete,
    ceiling,
    speakerGrille,
    exitSign,
    plaqueCache: new Map(),
  };
}

export function getSeatPlaqueTexture(bundle, label, useBrass = true) {
  const key = `${label}|${useBrass ? 'b' : 'd'}`;
  if (bundle && bundle.plaqueCache && bundle.plaqueCache.has(key)) {
    return bundle.plaqueCache.get(key);
  }
  const w = 160;
  const h = 88;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  if (useBrass) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#c89b54');
    grad.addColorStop(0.5, '#f0cc82');
    grad.addColorStop(1, '#9d7438');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#4e391b';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#1b1409';
  } else {
    ctx.fillStyle = '#242730';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#f3f4f6';
  }

  ctx.font = '800 44px Inter, ui-monospace, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label || ''), w / 2, h / 2 + 2);

  const tex = configureTexture(c, {
    isColor: true,
    wrap: THREE.ClampToEdgeWrapping,
    maxAnisotropy: 4,
  });
  if (bundle && bundle.plaqueCache) {
    bundle.plaqueCache.set(key, tex);
  }
  return tex;
}

export function createScreenTexture(movie, onGlowColor, maxAnisotropy = 8) {
  const w = 1024;
  const h = 576;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const drawFallback = () => {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#2a354a');
    bg.addColorStop(0.55, '#121824');
    bg.addColorStop(1, '#07090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle cinema framing lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, w - 72, h - 72);

    ctx.fillStyle = 'rgba(230,184,122,0.85)';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NOW SHOWING IN VENUZE 3D', w / 2, h / 2 - 42);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 52px Inter, Arial, sans-serif';
    const title = String((movie && movie.title) || 'FEATURE PRESENTATION').toUpperCase();
    ctx.fillText(title.slice(0, 32), w / 2, h / 2 + 12);

    ctx.fillStyle = 'rgba(203,213,225,0.72)';
    ctx.font = '500 20px Inter, Arial, sans-serif';
    const meta = [movie && movie.genre, movie && movie.durationMinutes ? `${movie.durationMinutes} min` : '']
      .filter(Boolean)
      .join('  •  ');
    if (meta) ctx.fillText(meta, w / 2, h / 2 + 56);
  };

  drawFallback();
  const texture = configureTexture(canvas, {
    isColor: true,
    wrap: THREE.ClampToEdgeWrapping,
    maxAnisotropy,
  });

  if (onGlowColor) onGlowColor('#8fb2db');

  let disposed = false;
  const posterUrl = movie && (movie.backdropUrl || movie.posterUrl);
  if (posterUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      ctx.fillStyle = '#07090d';
      ctx.fillRect(0, 0, w, h);

      // Ambient blurred letterbox fill so portrait posters fill wide screens cleanly
      const scaleCover = Math.max(w / img.width, h / img.height);
      const cw = img.width * scaleCover;
      const ch = img.height * scaleCover;
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.filter = 'blur(26px) saturate(1.1)';
      ctx.drawImage(img, (w - cw) / 2, (h - ch) / 2, cw, ch);
      ctx.restore();

      const scaleFit = Math.min(w / img.width, h / img.height);
      const fw = img.width * scaleFit;
      const fh = img.height * scaleFit;
      ctx.drawImage(img, (w - fw) / 2, (h - fh) / 2, fw, fh);

      // Soft cinema vignette on screen edges
      const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.65);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      texture.needsUpdate = true;

      // Sample average color for dynamic screen-bounce lighting
      if (onGlowColor) {
        try {
          const probe = makeCanvas(24, 16);
          const pctx = probe.getContext('2d');
          pctx.drawImage(canvas, 0, 0, 24, 16);
          const px = pctx.getImageData(0, 0, 24, 16).data;
          let rr = 0;
          let gg = 0;
          let bb = 0;
          const count = 24 * 16;
          for (let i = 0; i < px.length; i += 4) {
            rr += px[i];
            gg += px[i + 1];
            bb += px[i + 2];
          }
          // Lift slightly toward neutral white for natural cinematic bounce light
          const r = Math.min(255, Math.round((rr / count) * 0.8 + 52));
          const g = Math.min(255, Math.round((gg / count) * 0.8 + 52));
          const b = Math.min(255, Math.round((bb / count) * 0.8 + 56));
          const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
          onGlowColor(hex);
        } catch {
          // CORS-tainted canvas fallback — keep default cool screen bounce
        }
      }
    };
    img.src = posterUrl;
  }

  return {
    texture,
    dispose: () => {
      disposed = true;
      texture.dispose();
    },
  };
}

export function disposeCinemaTextures(bundle) {
  if (!bundle) return;
  const disposeGroup = (grp) => {
    if (!grp) return;
    if (grp.isTexture) {
      grp.dispose();
      return;
    }
    Object.values(grp).forEach((v) => {
      if (v && v.isTexture) v.dispose();
    });
  };
  disposeGroup(bundle.carpet);
  disposeGroup(bundle.walnut);
  disposeGroup(bundle.velvet);
  disposeGroup(bundle.leather);
  disposeGroup(bundle.metal);
  disposeGroup(bundle.marble);
  disposeGroup(bundle.concrete);
  disposeGroup(bundle.ceiling);
  disposeGroup(bundle.speakerGrille);
  disposeGroup(bundle.exitSign);
  if (bundle.plaqueCache) {
    bundle.plaqueCache.forEach((tex) => tex && tex.dispose && tex.dispose());
    bundle.plaqueCache.clear();
  }
}