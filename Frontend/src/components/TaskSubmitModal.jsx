import { useState } from "react";
import API from "../services/api";
import { X, AlertCircle, Loader2, Trash2 } from "lucide-react";

export default function TaskSubmitModal({ task, onClose, onSubmitSuccess }) {
  const [evidence, setEvidence] = useState("");
  const [evidenceImages, setEvidenceImages] = useState([]);
  const [checkedChecklist, setCheckedChecklist] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const evidenceItems = [evidence.trim(), ...evidenceImages.map((item) => item.data)]
      .filter(Boolean);
    if (!evidenceItems.length || evidenceItems.length > 5) {
      setError("Provide one to five proof items.");
      return;
    }
    if ((task.checklist || []).some((item) => !checkedChecklist.includes(item))) {
      setError("Confirm each checklist item before submitting.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await API.post("/tasks/submit", {
        taskId: task._id || task.id,
        submissionId: task.submissionId,
        evidence: evidenceItems[0],
        evidenceItems,
        checkedChecklist,
      });
      onSubmitSuccess(task._id || task.id, data.submission);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to submit task proof.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="relative max-h-[90vh] w-full max-w-md space-y-6 overflow-y-auto rounded-2xl border border-slate-700/60 bg-[#1C2541] p-5 shadow-2xl sm:p-6">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white">Submit Task Proof</h2>
          <p className="text-sm text-slate-400 truncate">{task.title}</p>
        </div>

        {task.checklist?.length > 0 && (
          <fieldset className="space-y-2 rounded-xl border border-slate-700 bg-[#0B132B] p-4">
            <legend className="px-1 text-sm font-semibold text-slate-200">Completion checklist</legend>
            {task.checklist.map((item) => (
              <label key={item} className="flex items-start gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={checkedChecklist.includes(item)}
                  onChange={(event) => setCheckedChecklist((current) =>
                    event.target.checked
                      ? [...current, item]
                      : current.filter((entry) => entry !== item),
                  )}
                  className="mt-1 accent-emerald-500"
                />
                {item}
              </label>
            ))}
          </fieldset>
        )}

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl text-sm flex items-center">
            <AlertCircle className="w-4 h-4 mr-2 shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Proof link or details
            </label>
            <textarea
              rows="3"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              maxLength={2000}
              placeholder="Paste a public proof link or describe your completed work..."
              className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
            />
          </div>
          <label className="block text-sm font-medium text-slate-300">
            Add screenshots (PNG, JPEG, or WebP; max 2 MB each, 6 MB combined, up to five evidence items total)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="mt-2 block w-full text-sm text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white"
              onChange={async (event) => {
                const files = Array.from(event.target.files || []);
                event.target.value = "";
                if (!files.length) return;
                if (files.some((file) =>
                  !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                  file.size > 2 * 1024 * 1024
                )) {
                  setError("Choose only PNG, JPEG, or WebP screenshots no larger than 2 MB each.");
                  return;
                }
                if (evidenceImages.length + files.length + (evidence.trim() ? 1 : 0) > 5) {
                  setError("A submission can contain up to five evidence items.");
                  return;
                }
                try {
                  const loaded = await Promise.all(files.map((file) => new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve({ name: file.name, data: String(reader.result || "") });
                    reader.onerror = () => reject(new Error("Unable to read one of the selected screenshots."));
                    reader.readAsDataURL(file);
                  })));
                  setEvidenceImages((current) => [...current, ...loaded]);
                  setError("");
                } catch (readError) {
                  setError(readError.message);
                }
              }}
            />
            {evidenceImages.map((image, index) => (
              <div key={`${image.name}-${index}`} className="mt-3 flex items-center gap-3 rounded-lg bg-[#0B132B] p-2">
                <img src={image.data} alt={`Proof preview ${index + 1}`} className="h-14 w-16 rounded object-cover" />
                <span className="min-w-0 flex-1 truncate text-xs text-slate-300">{image.name}</span>
                <button type="button" onClick={() => setEvidenceImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove ${image.name}`} className="rounded p-2 text-red-300"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </label>

          <div className="flex space-x-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold py-3 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="w-1/2 bg-[#00A86B] hover:bg-[#00915c] text-white font-bold py-3 rounded-xl transition flex items-center justify-center shadow-lg shadow-[#00A86B]/20 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="animate-spin h-5 w-5" />
              ) : (
                "Submit for Review"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
