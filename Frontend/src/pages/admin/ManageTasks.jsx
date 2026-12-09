import { useEffect, useState } from "react";
import API from "../../services/api";
import Navbar from "../../components/Navbar";
import {
  CheckSquare,
  Plus,
  Award,
  Link as LinkIcon,
  AlertCircle,
  Pencil,
  Power,
  Search,
  CalendarClock,
  ListChecks,
  Users,
} from "lucide-react";

export default function ManageTasks() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [reward, setReward] = useState("");
  const [link, setLink] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState("general");
  const [difficulty, setDifficulty] = useState("Medium");
  const [checklist, setChecklist] = useState("");
  const [capacity, setCapacity] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [deadline, setDeadline] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const loadTasks = async () => {
      try {
        const response = await API.get("/admin/tasks");
        setTasks(response.data);
      } catch (err) {
        setError(err.response?.data?.message || "Unable to load tasks.");
      } finally {
        setLoading(false);
      }
    };

    loadTasks();
  }, []);

  const handleAddTask = async (e) => {
    e.preventDefault();
    setError("");
    if (!title.trim() || !description.trim() || !instructions.trim() || !reward) {
      setError("Title, description, instructions, and reward are required.");
      return;
    }

    setSaving(true);
    try {
      const taskData = {
        title,
        description,
        instructions,
        reward: Number(reward),
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        link,
        imageUrl,
        category,
        difficulty,
        checklist: checklist.split("\n").map((item) => item.trim()).filter(Boolean),
        capacity: capacity ? Number(capacity) : null,
        deadline: deadline ? new Date(deadline).toISOString() : null,
      };
      const response = editingId
        ? await API.put(`/admin/tasks/${editingId}`, taskData)
        : await API.post("/admin/tasks", taskData);
      const newTask = response.data.task || response.data;
      setTasks((currentTasks) => editingId
        ? currentTasks.map((task) => (task._id || task.id) === editingId ? newTask : task)
        : [newTask, ...currentTasks]);
      resetForm();
    } catch (err) {
      setError(err.response?.data?.message || "Unable to save task.");
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setInstructions("");
    setReward("");
    setLink("");
    setImageUrl("");
    setCategory("general");
    setDifficulty("Medium");
    setChecklist("");
    setCapacity("");
    setStartsAt("");
    setDeadline("");
  };

  const editTask = (task) => {
    setEditingId(task._id || task.id);
    setTitle(task.title || "");
    setDescription(task.description || "");
    setInstructions(task.instructions || "");
    setReward(String(task.reward || ""));
    setLink(task.link || "");
    setImageUrl(task.imageUrl || "");
    setCategory(task.category || "general");
    setDifficulty(task.difficulty || "Medium");
    setChecklist((task.checklist || []).join("\n"));
    setCapacity(task.capacity == null ? "" : String(task.capacity));
    setStartsAt(task.startsAt
      ? new Date(new Date(task.startsAt).getTime() - new Date(task.startsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : "");
    setDeadline(task.deadline
      ? new Date(new Date(task.deadline).getTime() - new Date(task.deadline).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : "");
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      setImageUrl("");
      return;
    }
    if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024) {
      setError("Choose an image file smaller than 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageUrl(String(reader.result));
    reader.onerror = () => setError("Unable to read the selected image.");
    reader.readAsDataURL(file);
  };

  const handleToggleTask = async (task) => {
    const id = task._id || task.id;
    try {
      const { data } = await API.put(`/admin/tasks/${id}`, {
        isActive: !task.isActive,
      });
      setTasks((currentTasks) => currentTasks.map((item) =>
        (item._id || item.id) === id ? data.task : item,
      ));
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update task status.");
    }
  };

  const visibleTasks = tasks.filter((task) =>
    `${task.title} ${task.category || ""} ${task.difficulty || ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const totalRewardsPaid = tasks.reduce((sum, task) => sum + Number(task.totalRewardsPaid || 0), 0);
  const activeTasks = tasks.filter((task) => task.isActive);
  const uncappedActiveTasks = activeTasks.filter((task) => task.capacity == null).length;
  const estimatedRemainingRewardCapacity = activeTasks.reduce((sum, task) => {
    if (task.capacity == null) return sum;
    const remainingSlots = Math.max(0, Number(task.capacity) - Number(task.completedCount || 0));
    return sum + remainingSlots * Number(task.reward || 0);
  }, 0);

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#f3f5f1] p-4 text-[#18271f] sm:p-6 md:p-8">
        <header className="flex flex-col gap-4 rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Admin / Tasks</p>
            <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
              <CheckSquare className="h-6 w-6 text-emerald-700" />
              Manage tasks
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Create and maintain tasks, set rewards and capacity, and manage availability.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full bg-emerald-50 px-3 py-2 text-emerald-800">{activeTasks.length} active</span>
            <span className="rounded-full bg-slate-100 px-3 py-2 text-slate-700">{tasks.length} total</span>
            <span className="rounded-full bg-amber-50 px-3 py-2 text-amber-800">{totalRewardsPaid.toFixed(2)} ETB paid</span>
            <span className="rounded-full bg-sky-50 px-3 py-2 text-sky-800">
              {estimatedRemainingRewardCapacity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB estimated remaining rewards
            </span>
            {uncappedActiveTasks > 0 && (
              <span className="rounded-full bg-rose-50 px-3 py-2 text-rose-800">
                {uncappedActiveTasks} active task{uncappedActiveTasks === 1 ? "" : "s"} uncapped (not included)
              </span>
            )}
          </div>
        </header>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(340px,0.85fr)_minmax(0,1.45fr)]">
          <section className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Plus className="h-5 w-5 text-emerald-700" />
              {editingId ? "Edit task" : "Add a task"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">Required fields are marked in the form.</p>

            <form onSubmit={handleAddTask} className="mt-5 space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Task title
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. Follow our social page"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Reward (ETB)
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={reward}
                    onChange={(event) => setReward(event.target.value)}
                    placeholder="50"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Category
                  <input
                    value={category}
                    maxLength={60}
                    onChange={(event) => setCategory(event.target.value)}
                    placeholder="General"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
              </div>
              <label className="block text-sm font-medium text-slate-700">
                Difficulty
                <select
                  value={difficulty}
                  onChange={(event) => setDifficulty(event.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Description
                <textarea
                  required
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  placeholder="Describe what the task is about."
                  className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Completion instructions
                <textarea
                  required
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  rows={3}
                  placeholder="Explain the steps users need to complete."
                  className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm font-medium text-slate-700">
                  Capacity <span className="font-normal text-slate-500">(blank = unlimited)</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={capacity}
                    onChange={(event) => setCapacity(event.target.value)}
                    placeholder="Unlimited"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Starts at <span className="font-normal text-slate-500">(optional)</span>
                  <input
                    type="datetime-local"
                    value={startsAt}
                    onChange={(event) => setStartsAt(event.target.value)}
                    className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Deadline / expiration <span className="font-normal text-slate-500">(optional)</span>
                  <input
                    type="datetime-local"
                    value={deadline}
                    onChange={(event) => setDeadline(event.target.value)}
                    className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
              </div>

              <label className="block text-sm font-medium text-slate-700">
                Checklist <span className="font-normal text-slate-500">(one item per line)</span>
                <textarea
                  value={checklist}
                  onChange={(event) => setChecklist(event.target.value)}
                  rows={3}
                  placeholder={"Read the instructions\nComplete the required action"}
                  className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Target link <span className="font-normal text-slate-500">(optional)</span>
                <input
                  type="url"
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  placeholder="https://..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Task image <span className="font-normal text-slate-500">(optional, max 2 MB)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleImageChange}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-3 file:py-2 file:font-semibold file:text-white"
                />
                {imageUrl && <img src={imageUrl} alt="Selected task preview" className="mt-3 h-32 w-full rounded-xl border border-slate-100 object-cover" />}
              </label>

              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60"
                >
                  {saving ? "Saving…" : editingId ? "Save changes" : "Create task"}
                </button>
                {editingId && (
                  <button type="button" onClick={resetForm} className="rounded-xl border border-slate-200 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50">
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="min-w-0 rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-lg font-bold">All tasks</h2>
                <p className="mt-1 text-sm text-slate-500">Search and manage task availability.</p>
              </div>
              <span className="text-sm font-semibold text-slate-500">{visibleTasks.length} shown</span>
            </div>

            <label className="relative mt-4 block">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by title, category, or difficulty"
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
              />
            </label>

            {loading ? (
              <div className="mt-5 space-y-3" aria-label="Loading tasks">
                {[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl bg-slate-100" />)}
              </div>
            ) : visibleTasks.length ? (
              <div className="mt-5 space-y-3">
                {visibleTasks.map((task) => {
                  const taskId = task._id || task.id;
                  return (
                    <article key={taskId} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-start">
                      {task.imageUrl && <img src={task.imageUrl} alt="" className="h-24 w-full shrink-0 rounded-lg bg-emerald-50 object-cover sm:h-20 sm:w-28" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-slate-900">{task.title}</h3>
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${task.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                            {task.isActive ? "Active" : "Paused"}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">{task.description}</p>
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800"><Award className="h-3.5 w-3.5" />{Number(task.reward || 0).toFixed(2)} ETB</span>
                          <span>{task.category || "general"}</span>
                          <span>{task.difficulty || "Medium"} difficulty</span>
                          <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{task.completedCount || 0}{task.capacity != null ? ` / ${task.capacity}` : " completed"}</span>
                          {task.startsAt && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />Starts {new Date(task.startsAt).toLocaleDateString()}</span>}
                          {task.deadline && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />Due {new Date(task.deadline).toLocaleDateString()}</span>}
                          <span className="font-semibold text-emerald-800">{Number(task.totalRewardsPaid || 0).toFixed(2)} ETB paid · {task.paidSubmissionCount || 0} rewards</span>
                          {task.checklist?.length > 0 && <span className="inline-flex items-center gap-1"><ListChecks className="h-3.5 w-3.5" />{task.checklist.length} checklist items</span>}
                          {task.link && <a href={task.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-800 underline"><LinkIcon className="h-3.5 w-3.5" />Target link</a>}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-2 self-end sm:self-start">
                        <button type="button" onClick={() => editTask(task)} className="rounded-lg border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900" title="Edit task" aria-label={`Edit ${task.title}`}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => handleToggleTask(task)}
                          className={`rounded-lg border p-2.5 transition ${task.isActive ? "border-amber-200 text-amber-700 hover:bg-amber-50" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}
                          title={task.isActive ? "Pause task" : "Activate task"} aria-label={task.isActive ? `Pause ${task.title}` : `Activate ${task.title}`}>
                          <Power className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 py-12 text-center">
                <CheckSquare className="mx-auto h-10 w-10 text-emerald-700" />
                <h3 className="mt-3 font-bold text-slate-900">{search ? "No matching tasks" : "No tasks yet"}</h3>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                  {search ? "Try another title or category." : "Create a task with the form to make it available for members."}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
