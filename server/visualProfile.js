import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function safeHex(val, fallback) {
  const s = typeof val === "string" ? val.trim() : "";
  return HEX_RE.test(s) ? s.toLowerCase() : fallback;
}

export function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function getDefaultVisualProfile(hall) {
  const arch = String(hall?.screenArchitecture || "").toLowerCase();
  const isPremium =
    arch.includes("imax") ||
    arch.includes("atmos") ||
    arch.includes("laser") ||
    arch.includes("gold");

  return {
    source: "calibrated_default",
    styleMood: isPremium ? "Modern Obsidian & Brass Flagship" : "Warm Acoustic Cinema",
    materialNotes: isPremium
      ? "Quilted dark-violet velvet upholstery, ribbed walnut acoustic slats, brushed brass pilasters, reflective obsidian stage apron."
      : "Charcoal woven carpet, matte dark acoustic wall panels, plush fabric recliners, subtle warm wall-sconce wash.",
    wallPaletteHex: isPremium ? "#1a1724" : "#1d1b22",
    carpetPaletteHex: isPremium ? "#191326" : "#1c1820",
    seatPaletteHex: isPremium ? "#2b1d3d" : "#3a1f28",
    accentLightHex: isPremium ? "#a78bfa" : "#e2a76f",
    bgHex: "#06040b",
    warmth: isPremium ? 0.52 : 0.72,
    contrast: isPremium ? 1.09 : 1.06,
    exposure: isPremium ? 1.12 : 1.1,
    bloomStrength: isPremium ? 0.28 : 0.24,
    grainIntensity: 0.018,
    fogDensity: 0.014,
    vignetteStrength: 0.34,
    clearcoatLevel: isPremium ? 0.42 : 0.25,
    roughnessBias: isPremium ? -0.04 : 0.02,
    screenCurvatureDeg: clampNum(hall?.dimensions?.screenCurvatureDeg, 0, 30, 10),
    hasBrassTrim: isPremium,
    hasPlanarStage: isPremium,
  };
}

export function normalizeVisualProfile(raw, hall, forcedSource) {
  const base = getDefaultVisualProfile(hall);
  const src = raw && typeof raw === "object" ? raw : {};

  return {
    source: forcedSource || (typeof src.source === "string" ? src.source : base.source),
    styleMood:
      typeof src.styleMood === "string" && src.styleMood.trim()
        ? src.styleMood.trim().slice(0, 80)
        : base.styleMood,
    materialNotes:
      typeof src.materialNotes === "string" && src.materialNotes.trim()
        ? src.materialNotes.trim().slice(0, 300)
        : base.materialNotes,
    wallPaletteHex: safeHex(src.wallPaletteHex, base.wallPaletteHex),
    carpetPaletteHex: safeHex(src.carpetPaletteHex, base.carpetPaletteHex),
    seatPaletteHex: safeHex(src.seatPaletteHex, base.seatPaletteHex),
    accentLightHex: safeHex(src.accentLightHex, base.accentLightHex),
    bgHex: safeHex(src.bgHex, base.bgHex),
    warmth: clampNum(src.warmth, 0, 1, base.warmth),
    contrast: clampNum(src.contrast, 0.95, 1.25, base.contrast),
    exposure: clampNum(src.exposure, 0.95, 1.35, base.exposure),
    bloomStrength: clampNum(src.bloomStrength, 0.15, 0.55, base.bloomStrength),
    grainIntensity: clampNum(src.grainIntensity, 0, 0.04, base.grainIntensity),
    fogDensity: clampNum(src.fogDensity, 0.008, 0.026, base.fogDensity),
    vignetteStrength: clampNum(src.vignetteStrength, 0.15, 0.55, base.vignetteStrength),
    clearcoatLevel: clampNum(src.clearcoatLevel, 0, 1, base.clearcoatLevel),
    roughnessBias: clampNum(src.roughnessBias, -0.25, 0.25, base.roughnessBias),
    screenCurvatureDeg: clampNum(
      src.screenCurvatureDeg,
      0,
      30,
      clampNum(hall?.dimensions?.screenCurvatureDeg, 0, 30, 10)
    ),
    hasBrassTrim: typeof src.hasBrassTrim === "boolean" ? src.hasBrassTrim : base.hasBrassTrim,
    hasPlanarStage:
      typeof src.hasPlanarStage === "boolean" ? src.hasPlanarStage : base.hasPlanarStage,
  };
}

export function serializeHallForClient(hall) {
  if (!hall) return hall;
  return {
    ...hall,
    visualProfile: normalizeVisualProfile(hall.visualProfile, hall),
    updatedAt: hall.updatedAt || new Date().toISOString(),
  };
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

// Supports both data URLs (data:image/...) and local disk uploads (/uploads/...)
export function readPhotoAsImageBlock(photo) {
  const rawUrl = String(photo?.dataUrl || photo?.url || "").trim();
  if (!rawUrl) return null;

  const dataMatch = rawUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataMatch) {
    return {
      type: "image",
      mime_type: dataMatch[1],
      data: dataMatch[2],
    };
  }

  if (rawUrl.startsWith("/uploads/")) {
    try {
      const uploadsRoot = path.resolve(process.cwd(), "uploads");
      const safeName = path.basename(rawUrl);
      const diskPath = path.join(uploadsRoot, safeName);
      if (!diskPath.startsWith(uploadsRoot) || !fs.existsSync(diskPath)) return null;
      const ext = path.extname(safeName).toLowerCase();
      const mimeMap = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
      };
      const mimeType = mimeMap[ext];
      if (!mimeType) return null;
      return {
        type: "image",
        mime_type: mimeType,
        data: fs.readFileSync(diskPath).toString("base64"),
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function analyzeHallWithVisualProfile(hall, computeHallSeats) {
  const computedSeats = typeof computeHallSeats === "function" ? computeHallSeats(hall) : [];
  const sellableSeats = computedSeats.filter(
    (s) => s.category !== "blocked" && s.category !== "aisle"
  ).length;
  const seatMatch = sellableSeats === Number(hall.declaredCapacity);
  const dims = hall.dimensions || {};

  const missingInfo = [];
  const inconsistencies = [];
  const verifiedDimensions = [];

  if (
    Number(dims.widthMeters) <= 0 ||
    Number(dims.lengthMeters) <= 0 ||
    Number(dims.ceilingHeightMeters) <= 0
  ) {
    missingInfo.push("Core hall dimensions (width, length, or ceiling height) must be positive meters.");
  } else {
    verifiedDimensions.push(
      `Hall envelope: ${dims.widthMeters} m × ${dims.lengthMeters} m × ${dims.ceilingHeightMeters} m`
    );
  }

  if (Number(dims.screenWidthMeters) >= Number(dims.widthMeters)) {
    inconsistencies.push(
      `Screen width (${dims.screenWidthMeters} m) meets or exceeds hall width (${dims.widthMeters} m).`
    );
  } else {
    verifiedDimensions.push(
      `Screen: ${dims.screenWidthMeters} m × ${dims.screenHeightMeters} m at ${dims.screenElevationMeters} m elevation (${dims.screenCurvatureDeg}° curve)`
    );
  }

  if (Number(dims.lastRowDistanceMeters) >= Number(dims.lengthMeters)) {
    inconsistencies.push(
      `Last-row distance (${dims.lastRowDistanceMeters} m) exceeds hall length (${dims.lengthMeters} m).`
    );
  } else if (Number(dims.lastRowDistanceMeters) <= Number(dims.firstRowDistanceMeters)) {
    inconsistencies.push("Last-row distance must be greater than first-row distance from the screen.");
  } else {
    verifiedDimensions.push(
      `Seating throw: ${dims.firstRowDistanceMeters} m to ${dims.lastRowDistanceMeters} m (${dims.floorInclinationDeg}° rake)`
    );
  }

  if (!seatMatch) {
    inconsistencies.push(
      `Declared capacity (${hall.declaredCapacity}) differs from computed seating editor count (${sellableSeats}).`
    );
  }

  const expectedAngles = ["front", "rear", "left", "right", "ceiling", "screen", "seating_closeup"];
  const photos = Array.isArray(hall.referencePhotos) ? hall.referencePhotos : [];
  const presentAngles = new Set(photos.map((p) => p.angle));
  const missingAngles = expectedAngles.filter((a) => !presentAngles.has(a));

  if (photos.length === 0) {
    missingInfo.push(
      "No architectural reference photographs uploaded yet. Upload front/rear/seating images to extract exact photorealistic palettes and materials."
    );
  } else if (missingAngles.length > 0) {
    missingInfo.push(`Optional photo angles not uploaded yet: ${missingAngles.join(", ")}.`);
  }

  const ai = getGeminiClient();

  if (ai) {
    const promptText = `You are a senior architectural look-dev & 3D reconstruction analyst for Venuze, a realistic cinema ticketing platform in Nepal.
Analyze this cinema hall specification AND any attached reference photographs.
Extract BOTH:
1. A factual architectural validation report (never silently invent missing dimensions; flag inconsistencies).
2. A cinematic PBR "visualProfile" matching the exact materials, wall/carpet/upholstery colors, lighting warmth, brass trim, reflective marble stage apron, and filmic color grading visible in the photos (keep dark theaters cinematic and legible).

Hall: ${hall.cinemaName} — ${hall.hallName} (${hall.city})
Screen Architecture: ${hall.screenArchitecture}
Declared Capacity: ${hall.declaredCapacity}
Computed Sellable Seats: ${sellableSeats}
Dimensions (m): ${JSON.stringify(dims)}
Rows Count: ${(hall.rows || []).length}
Uploaded Photo Angles: ${photos.map((p) => `${p.angle} (${p.cameraPositionDesc || ""})`).join(", ") || "None"}
Deterministic Warnings: ${JSON.stringify({ missingInfo, inconsistencies })}`;

    const inputBlocks = [{ type: "text", text: promptText }];
    let attachedPhotoCount = 0;
    for (const photo of photos.slice(0, 6)) {
      const block = readPhotoAsImageBlock(photo);
      if (block) {
        inputBlocks.push(block);
        attachedPhotoCount += 1;
      }
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: inputBlocks,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            confidencePercent: { type: "integer" },
            readinessStatus: {
              type: "string",
              enum: ["ready_for_approval", "needs_review", "incomplete"],
            },
            estimatedDimensions: { type: "array", items: { type: "string" } },
            missingInformation: { type: "array", items: { type: "string" } },
            inconsistencies: { type: "array", items: { type: "string" } },
            reconstructionPlan: { type: "array", items: { type: "string" } },
            visualProfile: {
              type: "object",
              properties: {
                styleMood: { type: "string" },
                materialNotes: { type: "string" },
                wallPaletteHex: { type: "string" },
                carpetPaletteHex: { type: "string" },
                seatPaletteHex: { type: "string" },
                accentLightHex: { type: "string" },
                bgHex: { type: "string" },
                warmth: { type: "number" },
                contrast: { type: "number" },
                exposure: { type: "number" },
                bloomStrength: { type: "number" },
                grainIntensity: { type: "number" },
                fogDensity: { type: "number" },
                vignetteStrength: { type: "number" },
                clearcoatLevel: { type: "number" },
                roughnessBias: { type: "number" },
                screenCurvatureDeg: { type: "number" },
                hasBrassTrim: { type: "boolean" },
                hasPlanarStage: { type: "boolean" },
              },
              required: [
                "styleMood",
                "materialNotes",
                "wallPaletteHex",
                "carpetPaletteHex",
                "seatPaletteHex",
                "accentLightHex",
                "bgHex",
                "warmth",
                "contrast",
                "exposure",
                "bloomStrength",
                "grainIntensity",
                "fogDensity",
                "vignetteStrength",
                "clearcoatLevel",
                "roughnessBias",
                "screenCurvatureDeg",
                "hasBrassTrim",
                "hasPlanarStage",
              ],
            },
          },
          required: [
            "summary",
            "confidencePercent",
            "readinessStatus",
            "estimatedDimensions",
            "missingInformation",
            "inconsistencies",
            "reconstructionPlan",
            "visualProfile",
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
    const visualProfile = normalizeVisualProfile(
      parsed.visualProfile,
      hall,
      attachedPhotoCount > 0 ? "gemini_vision" : "gemini_spec"
    );

    const analysis = {
      analyzedAt: new Date().toISOString(),
      source: "gemini",
      analyzedPhotos: attachedPhotoCount,
      readinessStatus:
        parsed.readinessStatus ||
        (inconsistencies.length > 0 ? "needs_review" : "ready_for_approval"),
      confidencePercent: Math.max(25, Math.min(99, Number(parsed.confidencePercent) || 82)),
      summary: parsed.summary || "AI architectural & look-dev analysis completed.",
      verifiedDimensions,
      estimatedDimensions: Array.isArray(parsed.estimatedDimensions)
        ? parsed.estimatedDimensions
        : [],
      missingInformation: Array.from(
        new Set([
          ...missingInfo,
          ...(Array.isArray(parsed.missingInformation) ? parsed.missingInformation : []),
        ])
      ),
      inconsistencies: Array.from(
        new Set([
          ...inconsistencies,
          ...(Array.isArray(parsed.inconsistencies) ? parsed.inconsistencies : []),
        ])
      ),
      imageCoverage: expectedAngles.map((angle) => ({
        angle,
        covered: presentAngles.has(angle),
        notes: presentAngles.has(angle) ? "Reference photo analyzed" : "Not provided yet",
      })),
      seatingValidation: {
        declaredSeats: hall.declaredCapacity,
        computedSeats: sellableSeats,
        matches: seatMatch,
        notes: seatMatch
          ? `Exact seat match (${sellableSeats} sellable seats across ${(hall.rows || []).length} rows).`
          : `Mismatch detected: declared ${hall.declaredCapacity} vs computed ${sellableSeats}. Review seating editor.`,
      },
      reconstructionPlan:
        Array.isArray(parsed.reconstructionPlan) && parsed.reconstructionPlan.length > 0
          ? parsed.reconstructionPlan
          : [
              `Build ${dims.widthMeters}m × ${dims.lengthMeters}m × ${dims.ceilingHeightMeters}m acoustic hall shell with displacement wall slats`,
              `Apply extracted PBR look-dev (${visualProfile.styleMood}) with ${visualProfile.hasBrassTrim ? "brushed brass pilasters" : "matte anodized pilasters"}`,
              `Place ${sellableSeats} beveled composite cinema seats with quilted upholstery & subsurface sheen`,
              `Enable volumetric projection beam, soft shadows, particles, and filmic ACES color grading`,
            ],
    };

    return { analysis, visualProfile };
  }

  // Honest deterministic fallback when GEMINI_API_KEY is not configured in .env
  const visualProfile = getDefaultVisualProfile(hall);
  const hasCriticalIssues = inconsistencies.length > 0;
  const analysis = {
    analyzedAt: new Date().toISOString(),
    source: "validation_only",
    analyzedPhotos: 0,
    readinessStatus: hasCriticalIssues
      ? "needs_review"
      : missingInfo.length > 1
        ? "incomplete"
        : "ready_for_approval",
    confidencePercent: Math.max(
      40,
      Math.min(92, 90 - missingInfo.length * 6 - inconsistencies.length * 14)
    ),
    summary:
      "Deterministic spatial validation and calibrated PBR baseline generated. Configure GEMINI_API_KEY in .env to extract exact colors, materials, and lighting directly from uploaded reference photos.",
    verifiedDimensions,
    estimatedDimensions: [
      "Wall, carpet, and seat palettes calibrated from hall architecture preset",
      "Lighting warmth, bloom, clearcoat, and stage reflections set to dark-cinema baseline",
    ],
    missingInformation: missingInfo,
    inconsistencies,
    imageCoverage: expectedAngles.map((angle) => ({
      angle,
      covered: presentAngles.has(angle),
      notes: presentAngles.has(angle) ? "Reference uploaded (awaiting AI key)" : "Missing angle",
    })),
    seatingValidation: {
      declaredSeats: hall.declaredCapacity,
      computedSeats: sellableSeats,
      matches: seatMatch,
      notes: seatMatch
        ? `Exact seat match: ${sellableSeats} sellable seats across ${(hall.rows || []).length} rows.`
        : `Mismatch: declared ${hall.declaredCapacity} vs computed ${sellableSeats} seats.`,
    },
    reconstructionPlan: [
      `Build ${dims.widthMeters}m × ${dims.lengthMeters}m × ${dims.ceilingHeightMeters}m hall envelope with displacement acoustic slats`,
      `Construct ${dims.screenWidthMeters}m × ${dims.screenHeightMeters}m curved screen (${visualProfile.screenCurvatureDeg}° arc)`,
      `Generate ${(hall.rows || []).length} tiered rows sloping ${dims.floorInclinationDeg}° with LED aisle steps`,
      `Render ${sellableSeats} beveled composite cinema seats with quilted PBR leather/velvet`,
      "Apply volumetric projector beam, ambient dust motes, planar marble stage reflection, and ACES color grading",
    ],
  };

  return { analysis, visualProfile };
}