import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Box,
  CalendarClock,
  Camera,
  CheckCircle2,
  Cpu,
  Eraser,
  Grid3X3,
  Plus,
  Ruler,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { NEPAL_CITIES, SCREEN_TYPE_FILTERS } from "../../constants/cinema";
import {
  computeHallSeats,
  countSellableSeats,
  formatNpr,
  getHallLayoutMeasurements,
} from "../../utils/hallGeometry";
import { SafeImage } from "../common/SafeImage";
import { CinemaHall3DViewer } from "../three/CinemaHall3DViewer";

const FORMAT_OPTIONS = SCREEN_TYPE_FILTERS.filter((f) => f !== "All");

const SEAT_BRUSHES = [
  { id: "standard", label: "Standard", color: "bg-slate-700" },
  { id: "platinum", label: "Platinum", color: "bg-slate-500" },
  { id: "premium", label: "Premium", color: "bg-violet-600" },
  { id: "recliner", label: "Recliner", color: "bg-rose-700" },
  { id: "accessible", label: "Wheelchair", color: "bg-sky-600" },
  { id: "blocked", label: "Missing / Blocked", color: "bg-zinc-900 border border-white/25" },
  { id: "aisle", label: "Empty Slot", color: "bg-transparent border border-dashed border-amber-400" },
];

const SEAT_CELL_CLASS = {
  standard: "bg-slate-700 border-slate-500/60 text-white",
  platinum: "bg-slate-500 border-slate-300/50 text-white",
  premium: "bg-violet-600 border-violet-300/60 text-white",
  recliner: "bg-rose-700 border-rose-300/60 text-white",
  accessible: "bg-sky-600 border-sky-300/60 text-white",
  blocked: "bg-zinc-950 border-white/20 text-zinc-500 line-through",
  aisle: "bg-transparent border-dashed border-amber-400/70 text-amber-300",
};

const PHOTO_ANGLES = [
  { id: "front", label: "Front-facing view" },
  { id: "rear", label: "Rear-facing view" },
  { id: "left", label: "Left side wall" },
  { id: "right", label: "Right side wall" },
  { id: "ceiling", label: "Ceiling & speakers" },
  { id: "screen", label: "Screen close-up" },
  { id: "entrance", label: "Entrance / Exits" },
  { id: "seating_closeup", label: "Seating close-up" },
  { id: "floor_plan", label: "Floor plan / Drawing" },
];

const TIME_PRESETS = ["08:30 AM", "11:15 AM", "02:30 PM", "05:15 PM", "06:30 PM", "09:15 PM", "10:00 PM"];

function convert24To12Label(value24) {
  if (!value24 || !value24.includes(":")) return "";
  const [hStr, mStr] = value24.split(":");
  let h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const period = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`;
}

function getNextRowLabel(rows) {
  const used = new Set((rows || []).map((r) => String(r.rowLabel || "").toUpperCase()));
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  for (const ch of alphabet) {
    if (!used.has(ch)) return ch;
  }
  return `R${(rows || []).length + 1}`;
}

function computeFiveMinCutoffLabel(timeLabel) {
  const match = String(timeLabel || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return "";
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  const totalMin = (h * 60 + m + 5) % (24 * 60);
  const nh = Math.floor(totalMin / 60);
  const nm = totalMin % 60;
  const np = nh >= 12 ? "PM" : "AM";
  const dispH = nh % 12 || 12;
  return `${String(dispH).padStart(2, "0")}:${String(nm).padStart(2, "0")} ${np}`;
}

function createEmptyNewHallForm() {
  return {
    cinemaName: "",
    hallName: "AUDI 1",
    city: NEPAL_CITIES.find((c) => c !== "All Cities") || "Kathmandu",
    address: "",
    screenArchitecture: "Standard",
    rowCount: 8,
    seatsPerRow: 12,
    supportedFormats: ["2D", "3D"],
  };
}

export function AdminHallStudio({
  authToken,
  halls = [],
  movies = [],
  previewMovie,
  onHallsUpdated,
  onHallsDeleted,
}) {
  const [hiddenHallIds, setHiddenHallIds] = useState([]);

  const availableHalls = useMemo(
    () => (Array.isArray(halls) ? halls.filter((h) => !hiddenHallIds.includes(h.id)) : []),
    [halls, hiddenHallIds]
  );

  const availableMovies = useMemo(() => {
    if (Array.isArray(movies) && movies.length > 0) return movies;
    return previewMovie ? [previewMovie] : [];
  }, [movies, previewMovie]);

  const [selectedId, setSelectedId] = useState(halls[0]?.id ?? "");
  const activeHallOriginal = availableHalls.find((h) => h.id === selectedId) ?? availableHalls[0];
  const [draft, setDraft] = useState(() =>
    activeHallOriginal ? JSON.parse(JSON.stringify(activeHallOriginal)) : null
  );

  useEffect(() => {
    if (!draft && availableHalls[0]) {
      setSelectedId(availableHalls[0].id);
      setDraft(JSON.parse(JSON.stringify(availableHalls[0])));
    }
  }, [availableHalls, draft]);

  const [tab, setTab] = useState("dimensions");
  const [seatTool, setSeatTool] = useState("brush"); // "brush" | "swap" | "aisle"
  const [brush, setBrush] = useState("recliner");
  const [swapSource, setSwapSource] = useState(null);

  const [schedMovieId, setSchedMovieId] = useState(availableMovies[0]?.id || "");
  const [schedAudiLabel, setSchedAudiLabel] = useState(activeHallOriginal?.hallName || "AUDI 1");
  const [schedTimeLabel, setSchedTimeLabel] = useState("10:00 PM");
  const [schedTimeInput24, setSchedTimeInput24] = useState("22:00");
  const [schedFormat, setSchedFormat] = useState("Laser 3D Atmos");
  const [schedPrice, setSchedPrice] = useState(510);
  const [schedDateKey, setSchedDateKey] = useState("");

  const [photoAngle, setPhotoAngle] = useState("front");
  const [photoPosDesc, setPhotoPosDesc] = useState("Center aisle looking forward at 1.6m height");

  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [creatingHall, setCreatingHall] = useState(false);
  const [deletingHall, setDeletingHall] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [newHallForm, setNewHallForm] = useState(createEmptyNewHallForm);
  const [feedback, setFeedback] = useState(null);
  const [selectedPreviewSeat, setSelectedPreviewSeat] = useState(null);

  useEffect(() => {
    if (!schedMovieId && availableMovies[0]?.id) {
      setSchedMovieId(availableMovies[0].id);
    }
  }, [availableMovies, schedMovieId]);

  const switchHall = (hall) => {
    setSelectedId(hall.id);
    setDraft(JSON.parse(JSON.stringify(hall)));
    setSchedAudiLabel(hall.hallName || "AUDI 1");
    setSwapSource(null);
    setFeedback(null);
  };

  const openCreateModal = () => {
    setNewHallForm(createEmptyNewHallForm());
    setShowCreateModal(true);
    setFeedback(null);
  };

  const toggleNewHallFormat = (fmt) => {
    setNewHallForm((prev) => {
      const exists = prev.supportedFormats.includes(fmt);
      if (exists && prev.supportedFormats.length === 1) return prev;
      return {
        ...prev,
        supportedFormats: exists
          ? prev.supportedFormats.filter((f) => f !== fmt)
          : [...prev.supportedFormats, fmt],
      };
    });
  };

  const handleCreateHall = async (e) => {
    e.preventDefault();
    const cinemaName = String(newHallForm.cinemaName || "").trim();
    const hallName = String(newHallForm.hallName || "").trim();
    const city = String(newHallForm.city || "").trim();
    if (!cinemaName || !hallName || !city) {
      setFeedback({ type: "err", text: "Cinema name, Audi/Hall name, and City are required." });
      return;
    }

    const rowCount = Math.max(1, Math.min(26, Number(newHallForm.rowCount) || 8));
    const seatsPerRow = Math.max(1, Math.min(30, Number(newHallForm.seatsPerRow) || 12));
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const rows = Array.from({ length: rowCount }, (_, i) => ({
      rowLabel: alphabet[i] || `R${i + 1}`,
      seatCount: seatsPerRow,
      category: "platinum",
      priceNpr: 510,
      curveDepthMeters: 0.25,
      aisleAfterCols: [], // zero automatic middle aisles; admin places walkways manually
      walkwayBefore: false,
      walkwayAfter: false,
      walkwayGapMeters: 1.2,
      offsetX: 0,
      customCells: {},
    }));

    const firstRowDistanceMeters = 3.8;
    const rowSpacingMeters = 1.05;
    const seatSpacingMeters = 0.62;
    const lastRowDistanceMeters = Number(
      (firstRowDistanceMeters + Math.max(0, rowCount - 1) * rowSpacingMeters).toFixed(1)
    );
    const widthMeters = Number(Math.max(12, seatsPerRow * seatSpacingMeters + 4.0).toFixed(1));
    const lengthMeters = Number(Math.max(15, lastRowDistanceMeters + 3.2).toFixed(1));
    const screenWidthMeters = Number(Math.min(widthMeters - 2.6, Math.max(8, widthMeters * 0.78)).toFixed(1));
    const screenHeightMeters = Number((screenWidthMeters / 2.2).toFixed(1));

    setCreatingHall(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/halls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          cinemaName,
          hallName,
          city,
          address: String(newHallForm.address || "").trim() || `${city}, Nepal`,
          screenArchitecture: newHallForm.screenArchitecture || "Standard",
          declaredCapacity: rowCount * seatsPerRow,
          visualizationState: "BASIC_2D_ONLY",
          enable3D: false,
          enable360: false,
          supportedFormats:
            newHallForm.supportedFormats.length > 0 ? newHallForm.supportedFormats : ["2D", "3D"],
          dimensions: {
            widthMeters,
            lengthMeters,
            ceilingHeightMeters: 7.8,
            screenWidthMeters,
            screenHeightMeters,
            screenElevationMeters: 1.4,
            screenCurvatureDeg: 10,
            firstRowDistanceMeters,
            lastRowDistanceMeters,
            floorInclinationDeg: 11,
            rowSpacingMeters,
            seatSpacingMeters,
            aisleWidthMeters: 1.15,
          },
          rows,
          schedules: [],
          useCustomScheduleOnly: false,
          referencePhotos: [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to create hall.");
      setSelectedId(data.hall.id);
      setDraft(data.hall);
      setSchedAudiLabel(data.hall.hallName || "AUDI 1");
      setSwapSource(null);
      setShowCreateModal(false);
      setTab("dimensions");
      onHallsUpdated?.(data.hall);
      setFeedback({
        type: "ok",
        text: `Created "${data.hall.cinemaName} — ${data.hall.hallName}" (${rowCount * seatsPerRow} solid seats). Adjust measurements, walkways, photos & run verification.`,
      });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Failed to create hall." });
    } finally {
      setCreatingHall(false);
    }
  };

  const handleDeleteHall = async () => {
    if (!draft?.id) return;
    const deletedId = draft.id;
    const deletedLabel = `${draft.cinemaName} — ${draft.hallName}`;
    setDeletingHall(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/halls/${deletedId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to remove hall.");

      setHiddenHallIds((prev) => (prev.includes(deletedId) ? prev : [...prev, deletedId]));
      const nextList = Array.isArray(data.halls)
        ? data.halls
        : availableHalls.filter((h) => h.id !== deletedId);

      setShowDeleteModal(false);
      setSwapSource(null);
      setSelectedPreviewSeat(null);

      if (nextList.length > 0) {
        const nextHall = nextList[0];
        setSelectedId(nextHall.id);
        setDraft(JSON.parse(JSON.stringify(nextHall)));
        setSchedAudiLabel(nextHall.hallName || "AUDI 1");
      } else {
        setSelectedId("");
        setDraft(null);
      }

      onHallsDeleted?.(nextList, deletedId);
      setFeedback({
        type: "ok",
        text: `Removed cinema hall "${deletedLabel}".`,
      });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Failed to remove hall." });
    } finally {
      setDeletingHall(false);
    }
  };

  const computedSeats = useMemo(() => (draft ? computeHallSeats(draft) : []), [draft]);
  const computedSellableCount = useMemo(() => (draft ? countSellableSeats(draft) : 0), [draft]);
  const layoutStats = useMemo(() => (draft ? getHallLayoutMeasurements(draft) : null), [draft]);
  const seatCountMismatch = draft
    ? computedSellableCount !== Number(draft.declaredCapacity)
    : false;

  // Per-row exact depth (Z) & riser elevation (Y) from computed 3D coordinates
  const rowMetrics = useMemo(() => {
    const byRowIdx = new Map();
    computedSeats.forEach((s) => {
      if (!byRowIdx.has(s.rowIndex)) {
        byRowIdx.set(s.rowIndex, { minZ: s.z, maxZ: s.z, y: s.y });
      } else {
        const entry = byRowIdx.get(s.rowIndex);
        entry.minZ = Math.min(entry.minZ, s.z);
        entry.maxZ = Math.max(entry.maxZ, s.z);
      }
    });
    return byRowIdx;
  }, [computedSeats]);

  const createModalMarkup = showCreateModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#131823] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Add New Cinema Hall</h3>
            <p className="text-xs text-slate-400">
              Creates a new hall with solid rows (zero automatic middle aisles).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(false)}
            className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreateHall} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400">Cinema Name *</span>
              <input
                type="text"
                required
                placeholder="e.g. QFX Civil Mall"
                value={newHallForm.cinemaName}
                onChange={(e) => setNewHallForm((p) => ({ ...p, cinemaName: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Hall / Audi Label *</span>
              <input
                type="text"
                required
                placeholder="e.g. AUDI 2"
                value={newHallForm.hallName}
                onChange={(e) => setNewHallForm((p) => ({ ...p, hallName: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">City *</span>
              <select
                value={newHallForm.city}
                onChange={(e) => setNewHallForm((p) => ({ ...p, city: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              >
                {NEPAL_CITIES.filter((c) => c !== "All Cities").map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-400">Address</span>
              <input
                type="text"
                placeholder="e.g. Sundhara, Kathmandu"
                value={newHallForm.address}
                onChange={(e) => setNewHallForm((p) => ({ ...p, address: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Starting Rows</span>
              <input
                type="number"
                min={1}
                max={26}
                value={newHallForm.rowCount}
                onChange={(e) => setNewHallForm((p) => ({ ...p, rowCount: Number(e.target.value) || 1 }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 font-mono-data text-xs text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Seats Per Row</span>
              <input
                type="number"
                min={1}
                max={30}
                value={newHallForm.seatsPerRow}
                onChange={(e) => setNewHallForm((p) => ({ ...p, seatsPerRow: Number(e.target.value) || 1 }))}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 font-mono-data text-xs text-white"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] text-slate-400">Supported Formats</span>
            <div className="flex flex-wrap gap-2">
              {FORMAT_OPTIONS.map((fmt) => {
                const selected = newHallForm.supportedFormats.includes(fmt);
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => toggleNewHallFormat(fmt)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      selected
                        ? "border-violet-400 bg-violet-600/30 text-white"
                        : "border-white/10 bg-[#0C1018] text-slate-400 hover:text-white"
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingHall}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{creatingHall ? "Creating..." : "Create Hall"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  const deleteModalMarkup = showDeleteModal && draft && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#131823] p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-950/40 text-rose-300">
              <Trash2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-white">Remove Cinema Hall?</h3>
              <p className="text-xs text-slate-400">This deletes the hall from the server immediately.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDeleteModal(false)}
            className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0C1018] p-3.5 text-xs space-y-1">
          <p className="font-semibold text-white">
            {draft.cinemaName} — {draft.hallName}
          </p>
          <p className="text-slate-400">
            {draft.city} · {computedSellableCount} sellable seats · {draft.rows?.length || 0} rows
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
          <button
            type="button"
            disabled={deletingHall}
            onClick={() => setShowDeleteModal(false)}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deletingHall}
            onClick={handleDeleteHall}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{deletingHall ? "Removing..." : "Remove Hall"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (!draft) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-10 text-center text-sm text-slate-400 space-y-4">
        <p>No cinema halls found.</p>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add New Hall</span>
        </button>
        {createModalMarkup}
      </div>
    );
  }

  const updateDimension = (key, value) => {
    setDraft((prev) => ({
      ...prev,
      dimensions: { ...prev.dimensions, [key]: value },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/halls/${draft.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save hall.");
      setDraft(data.hall);
      onHallsUpdated?.(data.hall);
      setFeedback({ type: "ok", text: "Cinema hall, measurements, seats & schedules saved live." });
      return data.hall;
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Save failed." });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleRunAnalysis = async () => {
    const saved = await handleSave();
    if (!saved) return;
    setAnalyzing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/halls/${saved.id}/analyze`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analysis failed.");
      setDraft(data.hall);
      onHallsUpdated?.(data.hall);
      setTab("analysis");
      setFeedback({ type: "ok", text: "Hall measurements & placement analysis completed." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Analysis failed." });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApprove = async (mode = "FULL_3D_AVAILABLE") => {
    const saved = await handleSave();
    if (!saved) return;
    setApproving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/halls/${saved.id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Approval failed.");
      setDraft(data.hall);
      onHallsUpdated?.(data.hall);
      setFeedback({
        type: "ok",
        text: `Approved for ${mode === "FULL_3D_AVAILABLE" ? "Full 3D POV" : "360° View"} using your exact seating & walkway measurements.`,
      });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Approval failed." });
    } finally {
      setApproving(false);
    }
  };

  // ---------------- Schedule Controls ----------------
  const handleAddSchedule = () => {
    if (!schedMovieId || !schedTimeLabel.trim()) {
      setFeedback({ type: "err", text: "Select a movie and valid showtime." });
      return;
    }
    const newItem = {
      id: `sch-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      movieId: schedMovieId,
      audiLabel: schedAudiLabel.trim() || draft.hallName || "AUDI 1",
      timeLabel: schedTimeLabel.trim().toUpperCase(),
      screenType: schedFormat,
      basePriceNpr: Math.max(0, Number(schedPrice) || 450),
      dateKey: schedDateKey || "",
      active: true,
    };
    setDraft((prev) => ({
      ...prev,
      schedules: [...(Array.isArray(prev.schedules) ? prev.schedules : []), newItem],
    }));
    setFeedback({
      type: "ok",
      text: `Added ${newItem.timeLabel} (${newItem.audiLabel} · ${newItem.screenType}). Click Save Changes to publish.`,
    });
  };

  const toggleScheduleActive = (id) => {
    setDraft((prev) => ({
      ...prev,
      schedules: (prev.schedules || []).map((s) =>
        s.id === id ? { ...s, active: s.active === false } : s
      ),
    }));
  };

  const deleteSchedule = (id) => {
    setDraft((prev) => ({
      ...prev,
      schedules: (prev.schedules || []).filter((s) => s.id !== id),
    }));
  };

  // ---------------- Admin-Controlled Seating & Walkway Controls ----------------
  const updateRowField = (rowIndex, field, value) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r, idx) => (idx === rowIndex ? { ...r, [field]: value } : r)),
    }));
  };

  const toggleRowAisleAtCol = (rowIndex, colValue) => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r, idx) => {
        if (idx !== rowIndex) return r;
        const current = Array.isArray(r.aisleAfterCols) ? [...r.aisleAfterCols] : [];
        const exists = current.includes(colValue);
        const updated = exists
          ? current.filter((c) => c !== colValue)
          : [...current, colValue].sort((a, b) => a - b);
        return { ...r, aisleAfterCols: updated };
      }),
    }));
  };

  const clearAllWalkways = () => {
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => ({
        ...r,
        aisleAfterCols: [],
        walkwayBefore: false,
        walkwayAfter: false,
      })),
    }));
    setFeedback({
      type: "ok",
      text: "Cleared all automatic walkways. Every row is now a solid seat row — add walkways wherever you want.",
    });
  };

  const moveRow = (rowIndex, direction) => {
    setDraft((prev) => {
      const target = rowIndex + direction;
      if (target < 0 || target >= prev.rows.length) return prev;
      const copy = [...prev.rows];
      const temp = copy[rowIndex];
      copy[rowIndex] = copy[target];
      copy[target] = temp;
      return { ...prev, rows: copy };
    });
    setSwapSource(null);
  };

  // Zero automatic middle walking aisles on newly added rows!
  const addNewRow = () => {
    setDraft((prev) => ({
      ...prev,
      rows: [
        ...prev.rows,
        {
          rowLabel: getNextRowLabel(prev.rows),
          seatCount: 12,
          category: "platinum",
          priceNpr: 510,
          curveDepthMeters: 0.25,
          aisleAfterCols: [], // admin decides every walkway manually
          walkwayBefore: false,
          walkwayAfter: false,
          walkwayGapMeters: 1.2,
          offsetX: 0,
          customCells: {},
        },
      ],
    }));
  };

  const removeRow = (rowIndex) => {
    if (draft.rows.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.filter((_, idx) => idx !== rowIndex),
    }));
    setSwapSource(null);
  };

  const handleSeatCountChange = (rowIndex, nextCount) => {
    const safeCount = Math.max(1, Math.min(30, nextCount));
    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r, idx) => {
        if (idx !== rowIndex) return r;
        const hadRightWalkway = (r.aisleAfterCols || []).includes(r.seatCount);
        const filtered = (r.aisleAfterCols || []).filter((c) => c === 0 || c < safeCount);
        if (hadRightWalkway) filtered.push(safeCount);
        return { ...r, seatCount: safeCount, aisleAfterCols: filtered };
      }),
    }));
  };

  const handleSeatCellClick = (rowIndex, col) => {
    const row = draft.rows[rowIndex];
    if (!row) return;

    if (seatTool === "aisle") {
      toggleRowAisleAtCol(rowIndex, col);
      return;
    }

    if (seatTool === "swap") {
      if (!swapSource) {
        setSwapSource({ rowIndex, col });
        return;
      }
      if (swapSource.rowIndex === rowIndex && swapSource.col === col) {
        setSwapSource(null);
        return;
      }
      setDraft((prev) => {
        const copy = prev.rows.map((r) => ({
          ...r,
          customCells: { ...(r.customCells || {}) },
        }));
        const rowA = copy[swapSource.rowIndex];
        const rowB = copy[rowIndex];
        const catA = rowA.customCells[swapSource.col] || rowA.category;
        const catB = rowB.customCells[col] || rowB.category;
        rowA.customCells[swapSource.col] = catB;
        rowB.customCells[col] = catA;
        return { ...prev, rows: copy };
      });
      setSwapSource(null);
      return;
    }

    setDraft((prev) => ({
      ...prev,
      rows: prev.rows.map((r, idx) => {
        if (idx !== rowIndex) return r;
        const cells = { ...(r.customCells || {}) };
        if (brush === r.category) {
          delete cells[col];
        } else {
          cells[col] = brush;
        }
        return { ...r, customCells: cells };
      }),
    }));
  };

  // ---------------- Reference Photo Upload ----------------
  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const photo = {
        id: `ph-${Date.now()}`,
        angle: photoAngle,
        cameraPositionDesc: photoPosDesc,
        dataUrl: String(reader.result || ""),
        uploadedAt: new Date().toISOString(),
      };
      setDraft((prev) => ({
        ...prev,
        referencePhotos: [...(prev.referencePhotos || []), photo],
      }));
      setFeedback({ type: "ok", text: `Added ${photoAngle} photo. Click Save Changes to persist.` });
    };
    reader.readAsDataURL(file);
  };

  const removePhoto = (id) => {
    setDraft((prev) => ({
      ...prev,
      referencePhotos: (prev.referencePhotos || []).filter((p) => p.id !== id),
    }));
  };

  const movieMap = new Map(availableMovies.map((m) => [m.id, m]));
  const activePreviewMovie = availableMovies[0] || previewMovie || {
    id: "preview-fallback",
    title: draft.cinemaName || "Hall Preview",
    posterUrl: "/assets/hero_cinema_banner_1798540133979.jpg",
    bannerUrl: "/assets/hero_cinema_banner_1798540133979.jpg",
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={draft.id}
            onChange={(e) => {
              const found = availableHalls.find((h) => h.id === e.target.value);
              if (found) switchHall(found);
            }}
            className="rounded-xl border border-white/10 bg-[#0C1018] px-3.5 py-2.5 text-xs font-semibold text-white outline-none focus:border-violet-500 cursor-pointer"
          >
            {availableHalls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.cinemaName} — {h.hallName} ({h.city})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Hall</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            disabled={deletingHall || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/45 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Hall</span>
          </button>

          <span
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
              seatCountMismatch
                ? "border-amber-500/40 bg-amber-950/35 text-amber-200"
                : "border-emerald-500/35 bg-emerald-950/35 text-emerald-200"
            }`}
          >
            Seats: {computedSellableCount} / {draft.declaredCapacity}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRunAnalysis}
            disabled={analyzing || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-600/20 px-4 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/35 cursor-pointer"
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>{analyzing ? "Analyzing..." : "Analyze Hall"}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-500/35 bg-emerald-950/35 text-emerald-200"
              : "border-rose-500/35 bg-rose-950/35 text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}
      {/* Pre-3D Live Measurement & Placement Strip (always visible before generating 3D / 360°) */}
      {layoutStats && (
        <section className="rounded-2xl border border-violet-500/25 bg-[#111625] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-violet-300 flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5" />
              Pre-3D Placement & Measurements Check
            </span>
            <span className="font-mono-data text-[11px] text-slate-400">
              Envelope: {layoutStats.hallWidthM}m W × {layoutStats.hallLengthM}m L ×{" "}
              {draft.dimensions?.ceilingHeightMeters}m H
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[11px]">
            <div className="rounded-lg border border-white/[0.07] bg-[#0C1018] px-3 py-2">
              <span className="text-slate-400">Seat Span Width</span>
              <p className={`font-mono-data font-bold mt-0.5 ${layoutStats.widthOverflow ? "text-rose-400" : "text-emerald-300"}`}>
                {layoutStats.spanWidthM}m / {layoutStats.hallWidthM}m
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0C1018] px-3 py-2">
              <span className="text-slate-400">Back Row Throw</span>
              <p className={`font-mono-data font-bold mt-0.5 ${layoutStats.depthOverflow ? "text-rose-400" : "text-emerald-300"}`}>
                {layoutStats.maxRowZ}m / {layoutStats.hallLengthM}m
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0C1018] px-3 py-2">
              <span className="text-slate-400">Side Walkways</span>
              <p className="font-mono-data font-bold text-white mt-0.5">
                {layoutStats.totalSideWalkways}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0C1018] px-3 py-2">
              <span className="text-slate-400">Column Aisles</span>
              <p className="font-mono-data font-bold text-white mt-0.5">
                {layoutStats.totalColumnWalkways}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0C1018] px-3 py-2">
              <span className="text-slate-400">Row Walkways</span>
              <p className="font-mono-data font-bold text-white mt-0.5">
                {layoutStats.totalRowWalkways}
              </p>
            </div>
          </div>

          {(layoutStats.widthOverflow || layoutStats.depthOverflow) && (
            <p className="flex items-center gap-1.5 text-[11px] text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Seats or walkways exceed hall room dimensions. Reduce seat count/walkway width or increase hall width/length before generating 3D POV.
            </p>
          )}
        </section>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {[
          { id: "dimensions", label: "Measurements & Specs", icon: Ruler },
          { id: "schedule", label: "Movies, Audi & Showtimes", icon: CalendarClock },
          { id: "seating", label: "2D Seating & Walkways", icon: Grid3X3 },
          { id: "photos", label: `Reference Photos (${draft.referencePhotos?.length || 0})`, icon: Camera },
          { id: "analysis", label: "AI Verification", icon: Sparkles },
          { id: "preview", label: "Live 3D Preview", icon: Box },
        ].map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                active
                  ? "border-violet-500 bg-violet-600/25 text-white"
                  : "border-white/10 bg-[#131823] text-slate-300 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MEASUREMENTS */}
      {tab === "dimensions" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">Hall Identity</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Cinema Name</span>
                <input
                  type="text"
                  value={draft.cinemaName}
                  onChange={(e) => setDraft((p) => ({ ...p, cinemaName: e.target.value }))}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Default Audi Label</span>
                <input
                  type="text"
                  value={draft.hallName}
                  onChange={(e) => setDraft((p) => ({ ...p, hallName: e.target.value }))}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">City</span>
                <select
                  value={draft.city}
                  onChange={(e) => setDraft((p) => ({ ...p, city: e.target.value }))}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                >
                  {NEPAL_CITIES.filter((c) => c !== "All Cities").map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Declared Seat Capacity</span>
                <input
                  type="number"
                  value={draft.declaredCapacity}
                  onChange={(e) => setDraft((p) => ({ ...p, declaredCapacity: Number(e.target.value) || 0 }))}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-slate-400">Address</span>
                <input
                  type="text"
                  value={draft.address || ""}
                  onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">Room, Walkway & Screen Measurements (m)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {[
                ["widthMeters", "Hall Width"],
                ["lengthMeters", "Hall Length"],
                ["ceilingHeightMeters", "Ceiling Height"],
                ["screenWidthMeters", "Screen Width"],
                ["screenHeightMeters", "Screen Height"],
                ["screenElevationMeters", "Screen Elevation"],
                ["screenCurvatureDeg", "Screen Curve (°)"],
                ["firstRowDistanceMeters", "First Row Dist"],
                ["lastRowDistanceMeters", "Last Row Dist"],
                ["floorInclinationDeg", "Floor Slope (°)"],
                ["rowSpacingMeters", "Row Spacing"],
                ["seatSpacingMeters", "Seat Spacing"],
                ["aisleWidthMeters", "Walkway Width"],
              ].map(([key, label]) => (
                <label key={key} className="space-y-1">
                  <span className="text-[11px] text-slate-400">{label}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={draft.dimensions?.[key] ?? 0}
                    onChange={(e) => updateDimension(key, Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 font-mono-data text-xs text-white"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MOVIES, AUDI & SHOWTIMES */}
      {tab === "schedule" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Assign Movie, Audi, Time & Screen Type to {draft.cinemaName}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Booking automatically closes 5 minutes after start time (e.g. 10:00 PM closes at 10:05 PM NPT).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.useCustomScheduleOnly)}
                  onChange={(e) => setDraft((p) => ({ ...p, useCustomScheduleOnly: e.target.checked }))}
                  className="accent-violet-500 h-4 w-4"
                />
                <span>Show ONLY assigned schedules for this hall</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-white/[0.08]">
              <label className="space-y-1 lg:col-span-2">
                <span className="text-[11px] text-slate-400">Listed Movie</span>
                <select
                  value={schedMovieId}
                  onChange={(e) => setSchedMovieId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                >
                  {availableMovies.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.language})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Audi / Hall</span>
                <input
                  type="text"
                  value={schedAudiLabel}
                  onChange={(e) => setSchedAudiLabel(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Screen Type</span>
                <select
                  value={schedFormat}
                  onChange={(e) => setSchedFormat(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                >
                  {FORMAT_OPTIONS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Showtime (NPT)</span>
                <input
                  type="time"
                  value={schedTimeInput24}
                  onChange={(e) => {
                    setSchedTimeInput24(e.target.value);
                    const lbl = convert24To12Label(e.target.value);
                    if (lbl) setSchedTimeLabel(lbl);
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white [color-scheme:dark]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Base Price (NPR)</span>
                <input
                  type="number"
                  min={0}
                  value={schedPrice}
                  onChange={(e) => setSchedPrice(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {TIME_PRESETS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSchedTimeLabel(t)}
                    className={`rounded-lg border px-2.5 py-1 font-mono-data text-[11px] cursor-pointer ${
                      schedTimeLabel === t
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-[#0C1018] text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="date"
                  value={schedDateKey}
                  onChange={(e) => setSchedDateKey(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#0C1018] px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
                />
                <button
                  type="button"
                  onClick={handleAddSchedule}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Showtime</span>
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] overflow-hidden">
            {(!draft.schedules || draft.schedules.length === 0) ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No custom showtimes assigned yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#0F141E] text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3">Movie</th>
                      <th className="px-4 py-3">Audi</th>
                      <th className="px-4 py-3">Showtime</th>
                      <th className="px-4 py-3">Cutoff (+5m)</th>
                      <th className="px-4 py-3">Screen Type</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {draft.schedules.map((sch) => {
                      const mv = movieMap.get(sch.movieId);
                      return (
                        <tr key={sch.id} className={sch.active === false ? "opacity-50" : ""}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {mv?.posterUrl && (
                                <SafeImage src={mv.posterUrl} alt={mv.title} className="h-10 w-7 rounded object-cover" />
                              )}
                              <span className="font-semibold text-white">{mv?.title || sch.movieId}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-200">{sch.audiLabel}</td>
                          <td className="px-4 py-3 font-mono-data font-bold text-emerald-300">{sch.timeLabel}</td>
                          <td className="px-4 py-3 font-mono-data text-amber-300">{computeFiveMinCutoffLabel(sch.timeLabel)}</td>
                          <td className="px-4 py-3 text-slate-300">{sch.screenType}</td>
                          <td className="px-4 py-3 font-mono-data text-white">{formatNpr(Number(sch.basePriceNpr || 0))}</td>
                          <td className="px-4 py-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => toggleScheduleActive(sch.id)}
                              className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                            >
                              {sch.active === false ? "Enable" : "Disable"}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSchedule(sch.id)}
                              className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-rose-200 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ADMIN-CONTROLLED 2D SEATING & WALKWAYS EDITOR */}
      {tab === "seating" && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  2D Seating & Walkways Editor (100% Admin Controlled)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  No automatic middle aisles are added. Place walking areas manually on Left side, Right side, after any column, or before/after any row.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={clearAllWalkways}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 cursor-pointer"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>Clear All Walkways (Solid Rows)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, declaredCapacity: computedSellableCount }))}
                  className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-200 cursor-pointer"
                >
                  Sync Capacity ({computedSellableCount})
                </button>
                <button
                  type="button"
                  onClick={addNewRow}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Solid Row</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
              {[
                { id: "brush", label: "Paint Seat Type" },
                { id: "swap", label: "Swap Two Seats", icon: ArrowLeftRight },
                { id: "aisle", label: "Toggle Column Walkway After Seat" },
              ].map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setSeatTool(tool.id);
                    setSwapSource(null);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    seatTool === tool.id
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-[#0C1018] text-slate-300"
                  }`}
                >
                  {tool.label}
                </button>
              ))}
              {seatTool === "aisle" && (
                <span className="text-[11px] text-amber-300 ml-2">
                  Click any seat number to add/remove a {draft.dimensions?.aisleWidthMeters || 1.15}m walkway right after it.
                </span>
              )}
              {seatTool === "swap" && swapSource && (
                <span className="text-[11px] text-amber-300 ml-2">
                  Selected {draft.rows[swapSource.rowIndex]?.rowLabel}
                  {swapSource.col} — click another seat to swap.
                </span>
              )}
            </div>

            {seatTool === "brush" && (
              <div className="flex flex-wrap items-center gap-2">
                {SEAT_BRUSHES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBrush(b.id)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                      brush === b.id
                        ? "border-white bg-white/15 text-white"
                        : "border-white/10 bg-[#0C1018] text-slate-400 hover:text-white"
                    }`}
                  >
                    <span className={`h-3 w-3 rounded-sm ${b.color}`} />
                    {b.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Blueprint Rows Canvas */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C1018] p-5 overflow-x-auto space-y-3">
            <div className="mx-auto max-w-lg rounded-full border border-violet-500/40 bg-violet-600/10 py-1.5 text-center text-[11px] font-bold tracking-[0.22em] text-violet-300">
              SCREEN ({draft.dimensions?.screenWidthMeters}m × {draft.dimensions?.screenHeightMeters}m · {draft.dimensions?.screenElevationMeters}m elevation)
            </div>

            <div className="space-y-2 min-w-[920px]">
              {draft.rows.map((row, rIdx) => {
                const aisles = Array.isArray(row.aisleAfterCols) ? row.aisleAfterCols : [];
                const hasLeftWalkway = aisles.includes(0);
                const hasRightWalkway = aisles.includes(row.seatCount);
                const metric = rowMetrics.get(rIdx);
                const gapMeters = Number(row.walkwayGapMeters) || 1.2;

                return (
                  <div key={`${row.rowLabel}-${rIdx}`} className="space-y-1.5">
                    {/* Optional Horizontal Walkway BEFORE Row */}
                    {row.walkwayBefore && (
                      <div className="rounded-lg border border-dashed border-amber-400/50 bg-amber-500/10 py-1 text-center font-mono-data text-[10px] font-semibold text-amber-300">
                        WALKWAY BEFORE ROW {row.rowLabel} ({gapMeters.toFixed(1)}m wide)
                      </div>
                    )}

                    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-[#131823] p-2.5">
                      {/* Row Move + Label + Exact Z/Y Measurement */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={rIdx === 0}
                          onClick={() => moveRow(rIdx, -1)}
                          className="rounded border border-white/10 p-1 text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          title="Move row closer to screen"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={rIdx === draft.rows.length - 1}
                          onClick={() => moveRow(rIdx, 1)}
                          className="rounded border border-white/10 p-1 text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          title="Move row further from screen"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <input
                          type="text"
                          value={row.rowLabel}
                          maxLength={3}
                          onChange={(e) =>
                            updateRowField(rIdx, "rowLabel", e.target.value.toUpperCase())
                          }
                          className="w-10 rounded border border-white/15 bg-[#0C1018] px-1 py-1 text-center font-mono-data text-xs font-bold text-white"
                        />
                        <span className="font-mono-data text-[10px] text-slate-400 w-16 text-center">
                          {metric ? `${metric.minZ.toFixed(1)}m` : "—"}
                        </span>
                      </div>

                      {/* Left Side Walkway Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleRowAisleAtCol(rIdx, 0)}
                        className={`shrink-0 rounded-md border px-2 py-1 text-[9px] font-semibold cursor-pointer ${
                          hasLeftWalkway
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-white/10 bg-[#0C1018] text-slate-500 hover:text-slate-200"
                        }`}
                        title="Toggle left side walking area before seat 1"
                      >
                        L-Walk
                      </button>

                      {/* Seats (Solid by default unless admin adds column walkway) */}
                      <div className="flex flex-1 items-center justify-center gap-1 overflow-x-auto py-1">
                        {hasLeftWalkway && (
                          <span className="mr-2 h-6 w-5 rounded border border-dashed border-amber-400/70 bg-amber-500/10 flex items-center justify-center text-[8px] font-bold text-amber-300">
                            W
                          </span>
                        )}

                        {Array.from({ length: row.seatCount }, (_, i) => {
                          const col = i + 1;
                          const cat = row.customCells?.[col] || row.category || "platinum";
                          const hasAisleAfter = aisles.includes(col) && col < row.seatCount;
                          const isSwapOrigin =
                            swapSource && swapSource.rowIndex === rIdx && swapSource.col === col;

                          return (
                            <div key={col} className="flex items-center">
                              <button
                                type="button"
                                onClick={() => handleSeatCellClick(rIdx, col)}
                                className={`h-7 w-7 rounded-md border font-mono-data text-[10px] font-bold transition cursor-pointer ${
                                  SEAT_CELL_CLASS[cat] || SEAT_CELL_CLASS.platinum
                                } ${isSwapOrigin ? "ring-2 ring-amber-400 scale-110" : ""}`}
                                title={`${row.rowLabel}${col} (${cat})`}
                              >
                                {col}
                              </button>
                              {hasAisleAfter && (
                                <button
                                  type="button"
                                  onClick={() => toggleRowAisleAtCol(rIdx, col)}
                                  className="mx-1.5 h-6 w-4 rounded border border-dashed border-amber-400/70 bg-amber-500/15 text-[8px] font-bold text-amber-300 cursor-pointer"
                                  title="Click to remove this walkway"
                                >
                                  W
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {hasRightWalkway && (
                          <span className="ml-2 h-6 w-5 rounded border border-dashed border-amber-400/70 bg-amber-500/10 flex items-center justify-center text-[8px] font-bold text-amber-300">
                            W
                          </span>
                        )}
                      </div>

                      {/* Right Side Walkway Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleRowAisleAtCol(rIdx, row.seatCount)}
                        className={`shrink-0 rounded-md border px-2 py-1 text-[9px] font-semibold cursor-pointer ${
                          hasRightWalkway
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-white/10 bg-[#0C1018] text-slate-500 hover:text-slate-200"
                        }`}
                        title="Toggle right side walking area after last seat"
                      >
                        R-Walk
                      </button>

                      {/* Horizontal Row Walkway Before / After Toggles */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateRowField(rIdx, "walkwayBefore", !row.walkwayBefore)}
                          className={`rounded border px-1.5 py-1 text-[9px] font-semibold cursor-pointer ${
                            row.walkwayBefore
                              ? "border-amber-400 bg-amber-500/20 text-amber-200"
                              : "border-white/10 bg-[#0C1018] text-slate-500 hover:text-slate-200"
                          }`}
                          title="Add walking corridor BEFORE this row"
                        >
                          ↑Gap
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRowField(rIdx, "walkwayAfter", !row.walkwayAfter)}
                          className={`rounded border px-1.5 py-1 text-[9px] font-semibold cursor-pointer ${
                            row.walkwayAfter
                              ? "border-amber-400 bg-amber-500/20 text-amber-200"
                              : "border-white/10 bg-[#0C1018] text-slate-500 hover:text-slate-200"
                          }`}
                          title="Add walking corridor AFTER this row"
                        >
                          ↓Gap
                        </button>
                      </div>

                      {/* Seat Count / Horizontal Offset / Delete */}
                      <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                        <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0C1018] px-1">
                          <button
                            type="button"
                            onClick={() => handleSeatCountChange(rIdx, row.seatCount - 1)}
                            className="px-1 text-slate-300 hover:text-white cursor-pointer"
                          >
                            −
                          </button>
                          <span className="font-mono-data text-white w-5 text-center">{row.seatCount}</span>
                          <button
                            type="button"
                            onClick={() => handleSeatCountChange(rIdx, row.seatCount + 1)}
                            className="px-1 text-slate-300 hover:text-white cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <input
                          type="number"
                          step="0.2"
                          value={row.offsetX ?? 0}
                          onChange={(e) => updateRowField(rIdx, "offsetX", Number(e.target.value) || 0)}
                          title="Horizontal row shift (meters)"
                          className="w-12 rounded border border-white/10 bg-[#0C1018] px-1 py-1 text-center font-mono-data text-[10px] text-slate-200"
                        />

                        <button
                          type="button"
                          onClick={() => removeRow(rIdx)}
                          className="rounded border border-rose-500/25 p-1 text-rose-300 hover:bg-rose-900/40 cursor-pointer"
                          title="Delete row"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Optional Horizontal Walkway AFTER Row */}
                    {row.walkwayAfter && (
                      <div className="flex items-center justify-center gap-3 rounded-lg border border-dashed border-amber-400/50 bg-amber-500/10 py-1 font-mono-data text-[10px] font-semibold text-amber-300">
                        <span>WALKWAY AFTER ROW {row.rowLabel}</span>
                        <label className="inline-flex items-center gap-1">
                          <span>Width:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.5"
                            max="5"
                            value={row.walkwayGapMeters ?? 1.2}
                            onChange={(e) =>
                              updateRowField(rIdx, "walkwayGapMeters", Number(e.target.value) || 1.2)
                            }
                            className="w-12 rounded border border-amber-400/40 bg-[#0C1018] px-1 py-0.5 text-center text-white"
                          />
                          <span>m</span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REFERENCE PHOTOS */}
      {tab === "photos" && (
        <div className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">Camera Angle</span>
              <select
                value={photoAngle}
                onChange={(e) => setPhotoAngle(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
              >
                {PHOTO_ANGLES.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 flex-1 min-w-[220px]">
              <span className="text-[11px] text-slate-400">Camera Position Description</span>
              <input
                type="text"
                value={photoPosDesc}
                onChange={(e) => setPhotoPosDesc(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer">
              <Upload className="h-4 w-4" />
              <span>Upload Photo</span>
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(draft.referencePhotos || []).map((p) => (
              <div key={p.id} className="overflow-hidden rounded-xl border border-white/10 bg-[#0C1018]">
                <img src={p.dataUrl} alt={p.angle} className="h-40 w-full object-cover" />
                <div className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <p className="font-semibold text-white capitalize">{p.angle.replace("_", " ")}</p>
                    <p className="text-[10px] text-slate-400 line-clamp-1">{p.cameraPositionDesc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removePhoto(p.id)}
                    className="rounded p-1.5 text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: AI VERIFICATION & PRE-3D APPROVAL */}
      {tab === "analysis" && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
          {!draft.analysis ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-slate-300">
                Review the live placement check above, then run verification before enabling 3D / 360° POV.
              </p>
              <button
                type="button"
                onClick={handleRunAnalysis}
                className="rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
              >
                Run Measurement & AI Check
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                <div>
                  <p className="text-xs text-slate-400">Confidence Score</p>
                  <p className="font-mono-data text-3xl font-bold text-emerald-400">
                    {draft.analysis.confidencePercent}%
                  </p>
                  <p className="text-xs text-slate-300 mt-1">{draft.analysis.summary}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => handleApprove("VIEW_360_AVAILABLE")}
                    className="rounded-xl border border-sky-500/40 bg-sky-950/35 px-4 py-2 text-xs font-semibold text-sky-200 cursor-pointer"
                  >
                    Approve 360° Only
                  </button>
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => handleApprove("FULL_3D_AVAILABLE")}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    Approve Full 3D POV
                  </button>
                </div>
              </div>

              {draft.analysis.inconsistencies?.length > 0 && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-4 space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                    <AlertTriangle className="h-4 w-4" /> Issues to review
                  </p>
                  {draft.analysis.inconsistencies.map((item, i) => (
                    <p key={i} className="text-xs text-amber-100/90">• {item}</p>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-4 space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" /> Verified Measurements
                </p>
                {(draft.analysis.verifiedDimensions || []).map((v, i) => (
                  <p key={i} className="text-xs text-emerald-100/90">• {v}</p>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 6: LIVE 3D / 360° PREVIEW */}
      {tab === "preview" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              Rendering exact admin layout: <strong>{computedSellableCount} seats</strong> across{" "}
              <strong>{draft.rows.length} rows</strong> ·{" "}
              {layoutStats?.totalSideWalkways || 0} side walkways ·{" "}
              {layoutStats?.totalColumnWalkways || 0} column aisles ·{" "}
              {layoutStats?.totalRowWalkways || 0} row walkways
            </span>
            <button
              type="button"
              onClick={() => setTab("seating")}
              className="underline hover:text-white cursor-pointer"
            >
              Adjust layout
            </button>
          </div>

          <div className="relative rounded-2xl border border-white/[0.08] bg-[#0b0b10] overflow-hidden h-[560px]">
            <CinemaHall3DViewer
              hall={draft}
              seats={computedSeats}
              movie={activePreviewMovie}
              selectedSeatIds={selectedPreviewSeat ? [selectedPreviewSeat] : []}
              activeSeatId={selectedPreviewSeat}
              initialMode="free"
              allowFreeExplore={true}
              onSelectSeat={(seatId) => setSelectedPreviewSeat(seatId)}
              onSetActiveSeat={(seatId) => setSelectedPreviewSeat(seatId)}
              compact
            />
          </div>
        </div>
      )}

      {createModalMarkup}
      {deleteModalMarkup}
    </div>
  );
}