import { useEffect, useRef, useState } from "react";
import {
  Film,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { SCREEN_TYPE_FILTERS } from "../../constants/cinema";
import { SafeImage } from "../common/SafeImage";

const FORMAT_OPTIONS = SCREEN_TYPE_FILTERS.filter((f) => f !== "All");

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
];
const ALLOWED_VIDEO_EXTS = ["mp4", "webm", "mov", "m4v"];
const MAX_TRAILER_BYTES = 150 * 1024 * 1024;

const EMPTY_FORM = {
  title: "",
  rating: "PG",
  language: "Nepali",
  durationMinutes: 130,
  genre: "Action / Drama",
  releaseDate: "",
  director: "",
  cast: "",
  synopsis: "",
  announcement: "",
  posterUrl: "",
  bannerUrl: "",
  trailerUrl: "",
  formats: ["2D", "3D"],
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}

export function AdminMoviesManager({ authToken, movies = [], onMoviesUpdated }) {
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [posterPreview, setPosterPreview] = useState("");
  const [bannerPreview, setBannerPreview] = useState("");
  const [trailerPreview, setTrailerPreview] = useState("");
  const trailerObjectUrlRef = useRef("");

  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingTrailer, setUploadingTrailer] = useState(false);
  const [trailerProgress, setTrailerProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const revokeTrailerPreview = () => {
    if (trailerObjectUrlRef.current) {
      URL.revokeObjectURL(trailerObjectUrlRef.current);
      trailerObjectUrlRef.current = "";
    }
    setTrailerPreview("");
  };

  useEffect(() => {
    return () => {
      if (trailerObjectUrlRef.current) {
        URL.revokeObjectURL(trailerObjectUrlRef.current);
      }
    };
  }, []);

  const uploadMovieImage = async (file, folder = "posters") => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Only JPG, PNG, or WebP images are supported.");
    }
    if (file.size > 6 * 1024 * 1024) {
      throw new Error("Image must be under 6 MB.");
    }
    const dataUrl = await readFileAsDataUrl(file);
    const res = await fetch("/api/admin/upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ folder, dataUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Image upload failed.");
    return { url: data.url, dataUrl };
  };

  const uploadTrailerVideo = (file, onProgress) => {
    const ext = String(file.name || "").split(".").pop()?.toLowerCase() || "";
    const validMime = ALLOWED_VIDEO_TYPES.includes(file.type);
    const validExt = ALLOWED_VIDEO_EXTS.includes(ext);
    if (!validMime && !validExt) {
      return Promise.reject(
        new Error("Only MP4, WebM, MOV, or M4V trailer videos are supported.")
      );
    }
    if (file.size > MAX_TRAILER_BYTES) {
      return Promise.reject(new Error("Trailer video must be under 150 MB."));
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/admin/upload-trailer", true);
      xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
      xhr.setRequestHeader("Content-Type", validMime ? file.type : "video/mp4");
      if (validExt) xhr.setRequestHeader("X-Video-Ext", ext);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onerror = () => reject(new Error("Network error while uploading trailer."));
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && data.url) {
            resolve(data.url);
          } else {
            reject(new Error(data?.error || "Trailer upload failed."));
          }
        } catch {
          reject(new Error("Invalid server response while uploading trailer."));
        }
      };
      xhr.send(file);
    });
  };

  const handlePosterFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingPoster(true);
    setFeedback(null);
    try {
      const { url, dataUrl } = await uploadMovieImage(file, "posters");
      setPosterPreview(dataUrl);
      setForm((prev) => ({
        ...prev,
        posterUrl: url,
        bannerUrl: prev.bannerUrl || url,
      }));
      if (!bannerPreview) setBannerPreview(dataUrl);
      setFeedback({ type: "ok", text: "Poster uploaded and ready." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Poster upload failed." });
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleBannerFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingBanner(true);
    setFeedback(null);
    try {
      const { url, dataUrl } = await uploadMovieImage(file, "posters");
      setBannerPreview(dataUrl);
      setForm((prev) => ({ ...prev, bannerUrl: url }));
      setFeedback({ type: "ok", text: "Wide banner uploaded and ready." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Banner upload failed." });
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleTrailerFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingTrailer(true);
    setTrailerProgress(0);
    setFeedback(null);
    try {
      const url = await uploadTrailerVideo(file, (pct) => setTrailerProgress(pct));
      revokeTrailerPreview();
      const objUrl = URL.createObjectURL(file);
      trailerObjectUrlRef.current = objUrl;
      setTrailerPreview(objUrl);
      setForm((prev) => ({ ...prev, trailerUrl: url }));
      setFeedback({ type: "ok", text: "Trailer video uploaded. Save to publish live." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Trailer upload failed." });
    } finally {
      setUploadingTrailer(false);
      setTrailerProgress(0);
    }
  };

  const handleRemoveTrailer = () => {
    revokeTrailerPreview();
    setForm((prev) => ({ ...prev, trailerUrl: "" }));
    setFeedback({
      type: "ok",
      text: "Trailer video removed. Save changes to revert to animated banner preview.",
    });
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setPosterPreview("");
    setBannerPreview("");
    revokeTrailerPreview();
    setShowForm(true);
    setFeedback(null);
  };

  const openEdit = (movie) => {
    setEditingId(movie.id);
    setPosterPreview("");
    setBannerPreview("");
    revokeTrailerPreview();
    setForm({
      title: movie.title || "",
      rating: movie.rating || "PG",
      language: movie.language || "Nepali",
      durationMinutes: Number(movie.durationMinutes) || 120,
      genre: movie.genre || "",
      releaseDate: movie.releaseDate || "",
      director: movie.director || "",
      cast: Array.isArray(movie.cast) ? movie.cast.join(", ") : movie.cast || "",
      synopsis: movie.synopsis || "",
      announcement: movie.announcement || "",
      posterUrl: movie.posterUrl || "",
      bannerUrl: movie.bannerUrl || movie.posterUrl || "",
      trailerUrl: movie.trailerUrl || "",
      formats: Array.isArray(movie.formats) && movie.formats.length > 0 ? movie.formats : ["2D"],
    });
    setShowForm(true);
    setFeedback(null);
  };

  const toggleFormat = (fmt) => {
    setForm((prev) => {
      const exists = prev.formats.includes(fmt);
      const next = exists ? prev.formats.filter((f) => f !== fmt) : [...prev.formats, fmt];
      return { ...prev, formats: next.length > 0 ? next : ["2D"] };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFeedback({ type: "err", text: "Movie title is required." });
      return;
    }
    if (!form.posterUrl) {
      setFeedback({ type: "err", text: "Please upload a movie poster image before saving." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const endpoint = editingId ? `/api/admin/movies/${editingId}` : "/api/admin/movies";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...form,
          durationMinutes: Number(form.durationMinutes) || 120,
          cast: form.cast.split(",").map((c) => c.trim()).filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not save movie.");

      onMoviesUpdated?.(data.movies);
      setShowForm(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM });
      setPosterPreview("");
      setBannerPreview("");
      revokeTrailerPreview();
      setFeedback({
        type: "ok",
        text: editingId ? "Movie updated and synced live." : "Movie added and synced live.",
      });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Save failed." });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (movieId) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/movies/${movieId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not delete movie.");
      onMoviesUpdated?.(data.movies);
      setFeedback({ type: "ok", text: "Movie removed from catalog." });
    } catch (err) {
      setFeedback({ type: "err", text: err?.message || "Delete failed." });
    }
  };

  const livePosterSrc = posterPreview || form.posterUrl;
  const liveBannerSrc = bannerPreview || form.bannerUrl || form.posterUrl;
  const liveTrailerSrc = trailerPreview || form.trailerUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Movies Catalog Manager</h2>
          <p className="text-xs text-slate-400 mt-1">
            Live poster, wide banner, and trailer video previews appear directly inside the Add / Edit form.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add New Movie</span>
        </button>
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

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-violet-500/30 bg-[#131823] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <h3 className="font-display text-lg font-bold text-white">
              {editingId ? "Edit Movie" : "Add New Movie"}
            </h3>
            <button
              type="button"
              onClick={() => {
                revokeTrailerPreview();
                setShowForm(false);
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Live Poster, Wide Banner & Trailer Video Previews */}
            <div className="lg:col-span-4 space-y-4">
              {/* Poster Preview + Replace */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-200">Movie Poster (Live Preview) *</span>
                <div className="relative h-64 w-full overflow-hidden rounded-xl border border-white/15 bg-[#0C1018]">
                  {livePosterSrc ? (
                    <SafeImage
                      src={livePosterSrc}
                      alt={form.title || "Poster preview"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                      {uploadingPoster ? (
                        <Loader2 className="h-7 w-7 animate-spin text-violet-400" />
                      ) : (
                        <ImagePlus className="h-8 w-8 text-violet-400/70" />
                      )}
                      <p className="mt-2 text-xs text-slate-400">No poster uploaded yet</p>
                    </div>
                  )}
                </div>
                <label className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-600/20 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/35 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingPoster ? "Uploading..." : livePosterSrc ? "Replace Poster" : "Upload Poster"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingPoster}
                    onChange={handlePosterFile}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Wide Banner Preview + Replace */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-200">Wide Banner (Live Preview)</span>
                <div className="relative h-32 w-full overflow-hidden rounded-xl border border-white/15 bg-[#0C1018]">
                  {liveBannerSrc ? (
                    <SafeImage
                      src={liveBannerSrc}
                      alt={form.title || "Banner preview"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-3 text-center">
                      {uploadingBanner ? (
                        <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
                      ) : (
                        <ImagePlus className="h-6 w-6 text-violet-400/70" />
                      )}
                      <p className="mt-1 text-[11px] text-slate-400">Defaults to poster if skipped</p>
                    </div>
                  )}
                </div>
                <label className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0C1018] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingBanner ? "Uploading..." : liveBannerSrc ? "Replace Banner Image" : "Upload Wide Banner"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingBanner}
                    onChange={handleBannerFile}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Trailer Video Upload + Live Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Trailer Video (MP4 / WebM)</span>
                  {liveTrailerSrc && (
                    <button
                      type="button"
                      onClick={handleRemoveTrailer}
                      className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="relative h-36 w-full overflow-hidden rounded-xl border border-white/15 bg-[#0C1018]">
                  {liveTrailerSrc ? (
                    <video
                      key={liveTrailerSrc}
                      src={liveTrailerSrc}
                      poster={liveBannerSrc || livePosterSrc || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover bg-black"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-3 text-center">
                      {uploadingTrailer ? (
                        <>
                          <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                          <p className="mt-1.5 font-mono-data text-[11px] text-emerald-300">
                            Uploading {trailerProgress}%
                          </p>
                        </>
                      ) : (
                        <>
                          <Video className="h-6 w-6 text-violet-400/70" />
                          <p className="mt-1 text-[11px] text-slate-400">
                            Optional — up to 150 MB
                          </p>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {uploadingTrailer && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-150"
                      style={{ width: `${trailerProgress}%` }}
                    />
                  </div>
                )}
                <label className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/40 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {uploadingTrailer
                      ? `Uploading (${trailerProgress}%)...`
                      : liveTrailerSrc
                      ? "Replace Trailer Video"
                      : "Upload Trailer Video"}
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                    disabled={uploadingTrailer}
                    onChange={handleTrailerFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Metadata Fields */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-slate-400">Movie Title *</span>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Genre</span>
                <input
                  type="text"
                  value={form.genre}
                  onChange={(e) => setForm((p) => ({ ...p, genre: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Language</span>
                <input
                  type="text"
                  value={form.language}
                  onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Rating</span>
                <select
                  value={form.rating}
                  onChange={(e) => setForm((p) => ({ ...p, rating: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                >
                  <option value="G">G (Universal)</option>
                  <option value="PG">PG</option>
                  <option value="PG-13">PG-13</option>
                  <option value="Adult">Adult (18+)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Duration (minutes)</span>
                <input
                  type="number"
                  min={30}
                  max={360}
                  value={form.durationMinutes}
                  onChange={(e) => setForm((p) => ({ ...p, durationMinutes: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Release Date</span>
                <input
                  type="date"
                  value={form.releaseDate}
                  onChange={(e) => setForm((p) => ({ ...p, releaseDate: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white [color-scheme:dark]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Director</span>
                <input
                  type="text"
                  value={form.director}
                  onChange={(e) => setForm((p) => ({ ...p, director: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-slate-400">Cast (comma separated)</span>
                <input
                  type="text"
                  value={form.cast}
                  onChange={(e) => setForm((p) => ({ ...p, cast: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-slate-400">Synopsis</span>
                <textarea
                  rows={3}
                  value={form.synopsis}
                  onChange={(e) => setForm((p) => ({ ...p, synopsis: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-slate-400">Announcement Bar (optional)</span>
                <input
                  type="text"
                  value={form.announcement}
                  onChange={(e) => setForm((p) => ({ ...p, announcement: e.target.value }))}
                  className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2.5 text-xs text-white"
                />
              </label>
              <div className="sm:col-span-2 space-y-2">
                <span className="text-[11px] text-slate-400">Supported Formats</span>
                <div className="flex flex-wrap gap-2">
                  {FORMAT_OPTIONS.map((fmt) => {
                    const active = form.formats.includes(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => toggleFormat(fmt)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                          active
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-[#0C1018] text-slate-400 hover:text-white"
                        }`}
                      >
                        {fmt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => {
                revokeTrailerPreview();
                setShowForm(false);
              }}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingPoster || uploadingBanner || uploadingTrailer}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? "Saving..." : editingId ? "Save Changes" : "Publish Movie"}</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {movies.map((movie) => (
          <article
            key={movie.id}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131823] flex flex-col"
          >
            <div className="relative h-64 w-full bg-black">
              <SafeImage src={movie.posterUrl} alt={movie.title} className="h-full w-full object-cover" />
              <span className="absolute right-2.5 top-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                {movie.rating}
              </span>
              {movie.trailerUrl && (
                <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                  <Video className="h-3 w-3" />
                  Trailer
                </span>
              )}
            </div>
            <div className="flex-1 p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white line-clamp-1">{movie.title}</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {movie.language} · {movie.durationLabel}
                </p>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => openEdit(movie)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0C1018] py-2 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(movie.id)}
                  className="inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
        {movies.length === 0 && (
          <div className="sm:col-span-2 lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-12 text-center">
            <Film className="mx-auto h-9 w-9 text-violet-400/60 mb-2" />
            <p className="text-sm text-white font-semibold">No movies in catalog yet</p>
          </div>
        )}
      </div>
    </div>
  );
}