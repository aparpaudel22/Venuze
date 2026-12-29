import React from "react";

export function VisualProfileCard({ visualProfile }) {
  if (!visualProfile) return null;

  const isAi = String(visualProfile.source || "").startsWith("gemini");
  const badgeLabel =
    visualProfile.source === "gemini_vision"
      ? "AI Photo-Matched"
      : visualProfile.source === "gemini_spec"
        ? "AI Spec-Matched"
        : "Calibrated Default";

  const swatches = [
    ["Walls", visualProfile.wallPaletteHex],
    ["Carpet", visualProfile.carpetPaletteHex],
    ["Seats", visualProfile.seatPaletteHex],
    ["Accent", visualProfile.accentLightHex],
    ["Backdrop", visualProfile.bgHex],
  ];

  return (
    <div className="rounded-2xl border border-violet-500/25 bg-[#0e0a1a] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-white">
            Cinematic 3D Look-Dev Profile
          </h4>
          <p className="text-xs text-slate-400">
            {visualProfile.styleMood || "Dark Cinema Calibration"}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
            isAi
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
          }`}
        >
          {badgeLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {swatches.map(([label, hex]) => (
          <div
            key={label}
            className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2"
          >
            <span
              className="h-5 w-5 rounded border border-white/20 shrink-0"
              style={{ backgroundColor: hex }}
            />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">{label}</div>
              <div className="text-[11px] font-mono text-white truncate">
                {hex}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300">
        <span>
          Warmth: {Math.round(Number(visualProfile.warmth ?? 0.5) * 100)}%
        </span>
        <span>
          Exposure: {Number(visualProfile.exposure ?? 1.1).toFixed(2)}
        </span>
        <span>
          Bloom: {Number(visualProfile.bloomStrength ?? 0.25).toFixed(2)}
        </span>
        <span>
          Clearcoat: {Number(visualProfile.clearcoatLevel ?? 0.3).toFixed(2)}
        </span>
        <span>
          Roughness Bias: {Number(visualProfile.roughnessBias ?? 0).toFixed(2)}
        </span>
        <span>Curve: {visualProfile.screenCurvatureDeg ?? 0}°</span>
        <span>Brass Trim: {visualProfile.hasBrassTrim ? "Yes" : "No"}</span>
        <span>
          Reflective Stage: {visualProfile.hasPlanarStage ? "Yes" : "No"}
        </span>
      </div>

      {visualProfile.materialNotes && (
        <p className="text-xs text-slate-400 leading-relaxed">
          {visualProfile.materialNotes}
        </p>
      )}
    </div>
  );
}