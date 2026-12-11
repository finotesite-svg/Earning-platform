import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import TaskSubmitModal from "../../components/TaskSubmitModal";
import API from "../../services/api";
import { ArrowLeft, Award, CheckSquare, Clock } from "lucide-react";

const taskStatuses = ["All", "In Progress", "Pending", "Appealed", "Approved", "Rejected", "Cancelled"];

export default function MyTasks() {
  const [submissions, setSubmissions] = useState([]);
  const [status, setStatus] = useState("All");
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState("");
  const [selectedExecution, setSelectedExecution] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/tasks/submissions/mine")
      .then(({ data }) => { if (active) setSubmissions(data); })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.message || "Unable to load your task history."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visible = submissions.filter((submission) => status === "All" || submission.status === status);
  const cancelExecution = async (submission) => {
    if (!window.confirm("Cancel this task execution and release its reserved slot?")) return;
    setError("");
    setCancellingId(submission._id);
    try {
      const { data } = await API.post(`/tasks/submissions/${submission._id}/cancel`);
      setSubmissions((current) => current.map((item) => item._id === submission._id ? data.submission : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to cancel this task.");
    } finally {
      setCancellingId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <Link to="/tasks" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><ArrowLeft className="h-4 w-4" /> Task Center</Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-emerald-800">Task Center</p>
              <h1 className="mt-1 text-3xl font-extrabold text-slate-900">My Tasks</h1>
              <p className="mt-2 text-sm text-slate-600">Your task terms are saved when you start. Review status and feedback here.</p>
            </div>
            <Link to="/tasks" className="rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white">Find Tasks</Link>
          </div>
          <div className="mt-6 flex gap-2 overflow-x-auto pb-2">
            {taskStatuses.map((item) => <button key={item} type="button" onClick={() => setStatus(item)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${status === item ? "bg-emerald-800 text-white" : "bg-white text-slate-600"}`}>{item}</button>)}
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {loading ? <p className="mt-6 text-sm text-slate-500">Loading task submissions…</p> : visible.length ? (
            <section className="mt-4 space-y-3">
              {visible.map((submission) => {
                const task = submission.taskSnapshot || {};
                return (
                  <article key={submission._id} className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase text-emerald-800">{task.category || "general"}</p>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">{task.title || "Task"}</h2>
                        <p className="mt-1 text-xs text-slate-500">{task.difficulty || "Medium"} difficulty</p>
                        <p className="mt-1 text-xs text-slate-500">Started {new Date(submission.startedAt || submission.createdAt).toLocaleString()}</p>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">{submission.status}</span>
                    </div>
                    <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
                      <div>
                        <p className="whitespace-pre-line text-sm text-slate-600">{task.instructions || task.description}</p>
                        {task.link && <a href={task.link} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm font-semibold text-emerald-800 underline">Open task instructions</a>}
                        {task.startsAt && <p className="mt-2 text-xs text-slate-500">Opens: {new Date(task.startsAt).toLocaleString()}</p>}
                        {task.deadline && <p className="mt-2 flex items-center gap-1 text-xs text-amber-800"><Clock className="h-3.5 w-3.5" /> Deadline: {new Date(task.deadline).toLocaleString()}</p>}
                        {task.checklist?.length > 0 && (
                          <details className="mt-3 text-sm">
                            <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700"><CheckSquare className="h-4 w-4 text-emerald-700" /> Completion checklist</summary>
                            <ul className="mt-2 list-inside list-disc space-y-1 text-slate-600">
                              {task.checklist.map((item) => <li key={item}>{item}</li>)}
                            </ul>
                          </details>
                        )}
                        {submission.rejectionReason && <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"><strong>Review feedback:</strong> {submission.rejectionReason}</p>}
                        {submission.appealText && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><strong>Your appeal:</strong> {submission.appealText}</p>}
                        {submission.reviewHistory?.length > 0 && (
                          <details className="mt-3 text-xs text-slate-500">
                            <summary className="cursor-pointer font-semibold">Review history</summary>
                            <ul className="mt-2 space-y-1">
                              {submission.reviewHistory.map((entry, index) => <li key={`${entry.status}-${entry.createdAt}-${index}`}>{entry.status} · {new Date(entry.createdAt).toLocaleString()}{entry.reason ? ` — ${entry.reason}` : ""}</li>)}
                            </ul>
                          </details>
                        )}
                      </div>
                      <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-900 md:self-start">
                        <Award className="h-5 w-5" />
                        <span>
                          <span className="block text-xs text-emerald-700">Task reward</span>
                          <strong>{Number(submission.rewardSnapshot ?? task.reward ?? 0).toFixed(2)} ETB</strong>
                          {submission.status === "Approved" && submission.planEarningReason && Number.isFinite(submission.creditedRewardMinor) && (
                            <span className="mt-1 block text-xs font-semibold">
                              Credited: {(Number(submission.creditedRewardMinor) / 100).toFixed(2)} ETB
                              {submission.planEarningReason && submission.planEarningReason !== "paid" &&
                                ` · ${submission.planEarningReason.replace(/_/g, " ")}`}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                    {submission.status === "In Progress" && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={() => setSelectedExecution({
                          ...task,
                          _id: String(submission.taskId?._id || submission.taskId),
                          submissionId: submission._id,
                        })} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white">
                          Continue task
                        </button>
                        <button type="button" disabled={cancellingId === submission._id} onClick={() => cancelExecution(submission)} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">
                          {cancellingId === submission._id ? "Cancelling…" : "Cancel execution"}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="mt-6 rounded-2xl bg-white p-10 text-center shadow-sm">
              <CheckSquare className="mx-auto h-10 w-10 text-emerald-700" />
              <h2 className="mt-3 font-bold text-slate-900">No matching tasks</h2>
              <p className="mt-1 text-sm text-slate-500">Started and submitted tasks will be recorded here.</p>
            </section>
          )}
        </div>
      </main>
      {selectedExecution && (
        <TaskSubmitModal
          task={selectedExecution}
          onClose={() => setSelectedExecution(null)}
          onSubmitSuccess={(_taskId, updated) => setSubmissions((current) =>
            current.map((item) => item._id === updated._id ? updated : item),
          )}
        />
      )}
    </>
  );
}
