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

export default function ManageTasks({ embedded = false } = {}) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reward, setReward] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState("general");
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
    if (!title.trim() || !description.trim() || !reward) {
      setError("Title, description, and reward are required.");
      return;
    }

    setSaving(true);
    try {
      const taskData = {
        title,
        description,
        reward: Number(reward),
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        imageUrl,
        category,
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
    setReward("");
    setImageUrl("");
    setCategory("general");
    setStartsAt("");
    setDeadline("");
  };

  const editTask = (task) => {
    setEditingId(task._id || task.id);
    setTitle(task.title || "");
    setDescription(task.description || "");
    setReward(String(task.reward || ""));
    setImageUrl(task.imageUrl || "");
    setCategory(task.category || "general");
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
    `${task.title} ${task.category || ""}`.toLowerCase().includes(search.toLowerCase()),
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
      {!embedded && <Navbar />}
      <main className={embedded
        ? "space-y-5 rounded-2xl bg-[#f3f5f1] p-4 text-[#18271f] md:p-6"
        : "min-h-screen space-y-5 bg-[#f3f5f1] p-4 text-[#18271f] sm:p-6 md:p-8"}>
        <header className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              {/* <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800"> Tasks</p> */}
              <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50">
                  <CheckSquare className="h-5 w-5 text-emerald-700" />
                </span>
                Task management
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-500">
                Create and maintain tasks, set rewards, and manage availability.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:min-w-[620px]">
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Active</p>
                <p className="mt-1 text-lg font-bold text-emerald-950">{activeTasks.length}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">All tasks</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{tasks.length}</p>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">Rewards paid</p>
                <p className="mt-1 text-lg font-bold text-amber-950">{totalRewardsPaid.toFixed(2)} <span className="text-xs font-semibold">ETB</span></p>
              </div>
              <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">Estimated remaining</p>
                <p className="mt-1 text-lg font-bold text-sky-950">
                  {estimatedRemainingRewardCapacity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-xs font-semibold">ETB</span>
                </p>
              </div>
            </div>
          </div>
          {uncappedActiveTasks > 0 && (
            <p className="mt-3 inline-flex rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
              {uncappedActiveTasks} active task{uncappedActiveTasks === 1 ? "" : "s"} uncapped (not included)
            </p>
          )}
        </header>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(340px,0.82fr)_minmax(0,1.6fr)]">
          <section className="overflow-hidden rounded-2xl border border-[#dfe5df] bg-white shadow-sm">
            <div className="border-b border-slate-100 bg-slate-50/70 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100">
                  <Plus className="h-5 w-5 text-emerald-800" />
                </span>
                {editingId ? "Edit task" : "Create a task"}
              </h2>
              <p className="mt-2 text-sm text-slate-500">Add the details members need to complete this task.</p>
            </div>

            <form onSubmit={handleAddTask} className="space-y-4 p-5 sm:p-6">
              <label className="block text-sm font-medium text-slate-700">
                title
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
                    aria-describedby="task-category-help"
                    value={category}
                    maxLength={60}
                    onChange={(event) => setCategory(event.target.value)}
                    placeholder="e.g. Social media"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                  {/* <span id="task-category-help" className="mt-1.5 block text-xs font-normal leading-5 text-slate-500">
                    Members use categories to filter tasks. Use a clear, consistent label; leave blank to use “general.”
                  </span> */}
                </label>
              </div>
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

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm font-medium text-slate-700">
                  Starts <span className="font-normal text-slate-500"></span>
                  <input
                    type="datetime-local"
                    value={startsAt}
                    onChange={(event) => setStartsAt(event.target.value)}
                    className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                   expiration <span className="font-normal text-slate-500"></span>
                  <input
                    type="datetime-local"
                    value={deadline}
                    onChange={(event) => setDeadline(event.target.value)}
                    className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
              </div>

              <label className="block text-sm font-medium text-slate-700">
                Task image <span className="font-normal text-slate-500"></span>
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

          <section className="min-w-0 overflow-hidden rounded-2xl border border-[#dfe5df] bg-white shadow-sm">
            <div className="p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold">Task list</h2>
                  <p className="mt-1 text-sm text-slate-500">Review rewards, progress, and availability.</p>
                </div>
                <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{visibleTasks.length} shown</span>
              </div>

              <label className="relative mt-4 block">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by title or category"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
            </div>

            {loading ? (
              <div className="space-y-3 px-5 pb-5 sm:px-6 sm:pb-6" aria-label="Loading tasks">
                {[0, 1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}
              </div>
            ) : visibleTasks.length ? (
              <div className="overflow-x-auto border-t border-slate-100">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Task details</th>
                      <th className="px-4 py-3 font-semibold">Reward per task</th>
                      <th className="px-4 py-3 font-semibold">Completions</th>
                      <th className="px-4 py-3 font-semibold">Start and due dates</th>
                      <th className="px-4 py-3 font-semibold">Rewards paid</th>
                      <th className="px-5 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleTasks.map((task) => {
                      const taskId = task._id || task.id;
                      const completedCount = Number(task.completedCount || 0);
                      const capacity = task.capacity == null ? null : Number(task.capacity);
                      const completionPercent = capacity > 0
                        ? Math.min(100, (completedCount / capacity) * 100)
                        : 0;
                      return (
                        <tr key={taskId} className="align-top transition hover:bg-slate-50/70">
                          <td className="max-w-[360px] px-5 py-4">
                            <div className="flex items-start gap-3">
                              {task.imageUrl ? (
                                <img src={task.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-slate-100 bg-slate-50 object-cover" />
                              ) : (
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                                  <CheckSquare className="h-5 w-5" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-bold text-slate-900">{task.title}</h3>
                                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${task.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                                    {task.isActive ? "Active" : "Paused"}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{task.description}</p>
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                  <span>{task.category || "general"}</span>
                                  {task.checklist?.length > 0 && <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5"><ListChecks className="h-3 w-3" />{task.checklist.length}</span>}
                                  {task.link && <a href={task.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-800 underline"><LinkIcon className="h-3 w-3" />Target link</a>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4">
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800"><Award className="h-4 w-4" />{Number(task.reward || 0).toFixed(2)} ETB</span>
                          </td>
                          <td className="min-w-[150px] px-4 py-4">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                              <Users className="h-3.5 w-3.5 text-slate-400" />
                              {completedCount}{capacity != null ? ` / ${capacity}` : " completed"}
                            </div>
                            {capacity > 0 && (
                              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${completionPercent}%` }} />
                              </div>
                            )}
                          </td>
                          <td className="min-w-[145px] px-4 py-4 text-xs text-slate-600">
                            {task.startsAt && <p className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-slate-400" />{new Date(task.startsAt).toLocaleDateString()}</p>}
                            {task.deadline && <p className="mt-1 inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-slate-400" />Due {new Date(task.deadline).toLocaleDateString()}</p>}
                            {!task.startsAt && !task.deadline && <span className="text-slate-400">No dates set</span>}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4">
                            <p className="font-semibold text-slate-800">{Number(task.totalRewardsPaid || 0).toFixed(2)} ETB</p>
                            <p className="mt-1 text-xs text-slate-500">{task.paidSubmissionCount || 0} rewards</p>
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex justify-end gap-2">
                              <button type="button" onClick={() => editTask(task)} className="rounded-lg border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900" title="Edit task" aria-label={`Edit ${task.title}`}>
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => handleToggleTask(task)}
                                className={`rounded-lg border p-2.5 transition ${task.isActive ? "border-amber-200 text-amber-700 hover:bg-amber-50" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}
                                title={task.isActive ? "Pause task" : "Activate task"} aria-label={task.isActive ? `Pause ${task.title}` : `Activate ${task.title}`}>
                                <Power className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="m-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 py-12 text-center sm:m-6">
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
