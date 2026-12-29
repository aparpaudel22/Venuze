import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { SafeImage } from "../common/SafeImage";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.readAsDataURL(file);
  });
}

export function AdminHeroManager({ authToken, onSlidesUpdated }) {
  const [slides, setSlides] = useState([]);
  // Instant local previews keyed by slide id so uploaded/replaced pics appear immediately
  const [localPreviews, setLocalPreviews] = useState({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/admin/hero-slides", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setSlides(Array.isArray(data?.slides) ? data.slides : []);
      })
      .catch(() => {
        if (active) setFeedback({ type: "err", text: "Failed to load hero carousel slides." });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  const uploadSingleFile = async (file) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error(`${file.name}: Only JPG, PNG, or WebP images are allowed.`);
    }
    if (file.size > 6 * 1024 * 1024) {
      throw new Error(`${file.name}: Image must be under 6 MB.`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    const res = await fetch("/api/admin/upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ folder: "hero", dataUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to upload ${file.name}.`);
    return { url: data.url, dataUrl };
  };

  const handleMultipleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    setFeedback(null);
    try {
      const added = [];
      const previews = {};
      for (const file of files) {
        const { url, dataUrl } = await uploadSingleFile(file);
        const createRes = await fetch("/api/admin/hero-slides", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            image: url,
            kicker: "Tickets · Experiences · Nepal",
            titleLine1: "Your Next",
            titleLine2: "Experience",
            titleAccent: "Awaits",
            subtitle: "Book movie tickets across Nepal's premier multiplexes on Venuze.",
            cta: "Explore Movies",
            active: true,
          }),
        });
        const created = await createRes.json();
        if (!createRes.ok) throw new Error(created?.error || "Could not save hero slide.");
        added.push(created.slide);
        previews[created.slide.id] = dataUrl;
      }

      const nextSlides = [...slides, ...added];
      setLocalPreviews((prev) => ({ ...prev, ...previews }));
      setSlides(nextSlides);
      onSlidesUpdated?.(nextSlides.filter((s) => s.active !== false));
      setFeedback({
        type: "ok",
        text: `Uploaded ${added.length} hero banner${added.length > 1 ? "s" : ""} live.`,
      });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Upload failed." });
    } finally {
      setUploading(false);
    }
  };

  const updateSlideField = (id, field, value) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const moveSlide = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/hero-slides", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ slides }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not save hero carousel.");
      setSlides(data.slides);
      onSlidesUpdated?.(data.slides.filter((s) => s.active !== false));
      setFeedback({ type: "ok", text: "Landing hero carousel saved and synced live." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Save failed." });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/hero-slides/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not delete slide.");
      setSlides(data.slides);
      onSlidesUpdated?.(data.slides.filter((s) => s.active !== false));
      setFeedback({ type: "ok", text: "Hero slide removed." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Delete failed." });
    }
  };

  const handleReplaceImage = async (slideId, e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const { url, dataUrl } = await uploadSingleFile(file);
      setLocalPreviews((prev) => ({ ...prev, [slideId]: dataUrl }));
      updateSlideField(slideId, "image", url);
      setFeedback({ type: "ok", text: "Slide picture replaced. Click Save Carousel to publish." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Image replace failed." });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            Full-Width Cinematic Hero Carousel
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Upload multiple banner pictures directly from your computer. Live preview shows instantly above Replace Picture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 rounded-xl border border-violet-500/40 bg-violet-600/20 px-4 py-2.5 text-xs font-semibold text-violet-200 hover:bg-violet-600/35 cursor-pointer">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            <span>{uploading ? "Uploading..." : "Upload Multiple Pictures"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading}
              onChange={handleMultipleUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || slides.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : "Save Carousel"}</span>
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

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-12 text-center text-sm text-slate-400">
          Loading hero slides...
        </div>
      ) : slides.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#131823] p-14 text-center space-y-2">
          <Upload className="mx-auto h-9 w-9 text-violet-400/70" />
          <p className="font-display text-lg font-bold text-white">No hero banners uploaded yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {slides.map((slide, idx) => {
            const previewSrc = localPreviews[slide.id] || slide.image;
            return (
              <div
                key={slide.id}
                className={`grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-2xl border p-4 transition ${
                  slide.active === false
                    ? "border-white/[0.06] bg-[#0F131D]/60 opacity-65"
                    : "border-white/10 bg-[#131823]"
                }`}
              >
                {/* Live Visible Picture Above Replace Picture */}
                <div className="lg:col-span-4 space-y-2">
                  <div className="relative h-44 w-full overflow-hidden rounded-xl border border-white/15 bg-black">
                    <SafeImage
                      src={previewSrc}
                      alt={slide.titleAccent || `Slide ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 font-mono-data text-[10px] font-bold text-white">
                      #{idx + 1} · {slide.active === false ? "Hidden" : "Live"}
                    </span>
                  </div>
                  <label className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-[11px] font-medium text-slate-200 hover:bg-white/10 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Replace Picture</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => handleReplaceImage(slide.id, e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Copy Fields */}
                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-slate-400">Kicker</span>
                    <input
                      type="text"
                      value={slide.kicker || ""}
                      onChange={(e) => updateSlideField(slide.id, "kicker", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Title Line 1</span>
                    <input
                      type="text"
                      value={slide.titleLine1 || ""}
                      onChange={(e) => updateSlideField(slide.id, "titleLine1", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Title Line 2</span>
                    <input
                      type="text"
                      value={slide.titleLine2 || ""}
                      onChange={(e) => updateSlideField(slide.id, "titleLine2", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Violet Accent Word</span>
                    <input
                      type="text"
                      value={slide.titleAccent || ""}
                      onChange={(e) => updateSlideField(slide.id, "titleAccent", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">CTA Button Text</span>
                    <input
                      type="text"
                      value={slide.cta || ""}
                      onChange={(e) => updateSlideField(slide.id, "cta", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-slate-400">Subtitle</span>
                    <textarea
                      rows={2}
                      value={slide.subtitle || ""}
                      onChange={(e) => updateSlideField(slide.id, "subtitle", e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white"
                    />
                  </label>
                </div>

                {/* Controls */}
                <div className="lg:col-span-2 flex lg:flex-col items-center justify-end lg:justify-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlide(idx, -1)}
                      className="rounded-lg border border-white/10 bg-[#0C1018] p-2 text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => moveSlide(idx, 1)}
                      className="rounded-lg border border-white/10 bg-[#0C1018] p-2 text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateSlideField(slide.id, "active", slide.active === false)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-semibold cursor-pointer ${
                      slide.active === false
                        ? "border-amber-500/35 bg-amber-950/35 text-amber-200"
                        : "border-emerald-500/35 bg-emerald-950/35 text-emerald-200"
                    }`}
                  >
                    {slide.active === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{slide.active === false ? "Hidden" : "Visible"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(slide.id)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}