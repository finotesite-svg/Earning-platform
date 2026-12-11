import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import TaskSubmitModal from "../../components/TaskSubmitModal";
import API from "../../services/api";
import {
  Award,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Gift,
  Search,
  Sparkles,
} from "lucide-react";

const monthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const moneyMinor = (value) => `${(Number(value || 0) / 100).toFixed(2)} ETB`;

const shiftMonth = (month, amount) => {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthKey(new Date(year, monthNumber - 1 + amount, 1));
};

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [balance, setBalance] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lastClaimAt, setLastClaimAt] = useState(null);
  const [selectedTask, setSelectedTask] = useState(null);
  const [currentTime, setCurrentTime] = useState(null);
  const [taskSearch, setTaskSearch] = useState("");
  const [taskCategory, setTaskCategory] = useState("all");
  const [rewardMonth, setRewardMonth] = useState(() => monthKey(new Date()));
  const [currentRewardMonth] = useState(() => monthKey(new Date()));
  const [rewardHistory, setRewardHistory] = useState({ days: [], totalAmount: 0, totalClaims: 0 });
  const [appealSubmission, setAppealSubmission] = useState(null);
  const [appealText, setAppealText] = useState("");
  const [appealSaving, setAppealSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [claimLoading, setClaimLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRewardHistory = useCallback(async (month) => {
    const { data } = await API.get("/users/daily-rewards/history", {
      params: { month },
    });
    return data;
  }, []);

  const loadTasks = useCallback(async () => {
    try {
      const [tasksResponse, submissionsResponse, profileResponse, plansResponse] =
        await Promise.all([
          API.get("/tasks"),
          API.get("/tasks/submissions/mine"),
          API.get("/users/me"),
          API.get("/products/user/my-plans"),
        ]);
      const profile = profileResponse.data.user || profileResponse.data;
      setTasks(tasksResponse.data);
      setSubmissions(submissionsResponse.data);
      setActivePlan(plansResponse.data.activePlan || null);
      setBalance(Number(profile.balance || 0));
      setStreak(Number(profile.dailyStreak || 0));
      setLastClaimAt(profile.lastDailyClaimAt || null);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    loadRewardHistory(rewardMonth)
      .then((data) => {
        if (active) setRewardHistory(data);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || "Unable to load daily reward history.");
        }
      });
    return () => { active = false; };
  }, [rewardMonth, loadRewardHistory]);

  const remainingTime = lastClaimAt && currentTime
    ? new Date(lastClaimAt).getTime() + 24 * 60 * 60 * 1000 - currentTime
    : 0;
  const timeLeft =
    remainingTime > 0
      ? `${Math.floor(remainingTime / 3_600_000)
          .toString()
          .padStart(2, "0")}:${Math.floor((remainingTime % 3_600_000) / 60_000)
          .toString()
          .padStart(2, "0")}:${Math.floor((remainingTime % 60_000) / 1000)
          .toString()
          .padStart(2, "0")}`
      : "";

  const handleDailyClaim = async () => {
    setError("");
    setNotice("");
    setClaimLoading(true);
    try {
      const { data } = await API.post("/users/daily-claim");
      setBalance(Number(data.user.balance));
      setStreak(Number(data.user.dailyStreak));
      setLastClaimAt(data.user.lastDailyClaimAt);
      setNotice(data.message);
      try {
        setRewardMonth(currentRewardMonth);
        setRewardHistory(await loadRewardHistory(currentRewardMonth));
      } catch (historyError) {
        setError(
          historyError.response?.data?.message ||
            "Daily bonus claimed, but the calendar could not be refreshed.",
        );
      }
    } catch (err) {
      setError(err.response?.data?.message || "Unable to claim daily bonus.");
    } finally {
      setClaimLoading(false);
    }
  };

  const handleSubmitSuccess = (taskId, submission) => {
    setSubmissions((current) => {
      if (submission?._id && current.some((item) => item._id === submission._id)) {
        return current.map((item) => item._id === submission._id ? submission : item);
      }
      return [
        submission || { taskId, status: "Pending", _id: `${taskId}-${Date.now()}` },
        ...current,
      ];
    });
  };

  const handleStartTask = async (task) => {
    const taskId = String(task._id || task.id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.post(`/tasks/${taskId}/start`);
      const submission = data.submission;
      setSubmissions((current) => [
        submission,
        ...current.filter((item) => item._id !== submission._id),
      ]);
      if (submission.status === "In Progress") {
        setSelectedTask({
          ...task,
          ...(submission.taskSnapshot || {}),
          _id: taskId,
          submissionId: submission._id,
        });
      } else {
        setNotice(data.message);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Unable to start this task.");
    }
  };

  const handleAppeal = async (event) => {
    event.preventDefault();
    if (!appealSubmission) return;
    setAppealSaving(true);
    setError("");
    try {
      const { data } = await API.post(
        `/tasks/submissions/${appealSubmission._id}/appeal`,
        { appealText },
      );
      setSubmissions((current) => current.map((item) =>
        item._id === appealSubmission._id ? data.submission : item,
      ));
      setAppealSubmission(null);
      setAppealText("");
      setNotice(data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to submit the appeal.");
    } finally {
      setAppealSaving(false);
    }
  };

  const categories = [...new Set(tasks.map((task) => task.category || "general"))].sort();
  const visibleTasks = tasks.filter((task) => {
    const search = taskSearch.trim().toLowerCase();
    const matchesSearch = !search ||
      [task.title, task.description, task.instructions].some((value) =>
        String(value || "").toLowerCase().includes(search),
      );
    return matchesSearch &&
      (taskCategory === "all" || (task.category || "general") === taskCategory);
  });
  const [rewardYear, rewardMonthNumber] = rewardMonth.split("-").map(Number);
  const monthDayCount = new Date(rewardYear, rewardMonthNumber, 0).getDate();
  const monthOffset = new Date(rewardYear, rewardMonthNumber - 1, 1).getDay();
  const claimedDays = new Map(rewardHistory.days.map((day) => [day._id, day]));
  const nextClaimAt = lastClaimAt
    ? new Date(new Date(lastClaimAt).getTime() + 24 * 60 * 60 * 1000)
    : null;

  return (
    <div className="min-h-screen bg-[#f2f8f4] text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 pb-24 sm:px-6 md:pb-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-emerald-900/10 bg-gradient-to-r from-white to-[#e9f4ec] p-6 shadow-sm md:flex-row md:items-center md:p-8">
          <div className="space-y-2">
            <div className="inline-flex items-center space-x-2 bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-full text-amber-400 text-xs font-semibold">
              <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
              <span>{streak} Day Streak</span>
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 md:text-3xl">
              Earning Tasks
            </h1>
            <p className="text-sm text-slate-600">
              Complete tasks for admin-approved earnings within your active plan's limits.
            </p>
            <p className="text-xs font-semibold text-emerald-800">{tasks.length} active tasks · {categories.length} categories</p>
          </div>
          <div className="rounded-2xl border border-emerald-900/10 bg-white px-6 py-4">
            <p className="text-xs text-slate-500">Current Balance</p>
            <p className="text-xl font-bold text-slate-900">{balance.toFixed(2)} ETB</p>
          </div>
        </div>

        {(error || notice) && (
          <div
            className={`p-4 rounded-xl text-sm ${
              error
                ? "bg-rose-50 text-rose-800"
                : "bg-emerald-50 text-emerald-900"
            }`}
          >
            {error || notice}
          </div>
        )}

        {activePlan ? (
          <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Active task plan</p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{activePlan.productName}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Task reward claims are approved manually. The cap is not credited automatically.
                </p>
              </div>
              <Link to="/my-plans" className="text-sm font-semibold text-emerald-800 underline">Plan details</Link>
            </div>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <p className="rounded-lg bg-emerald-50 p-3 text-slate-600">Earned today<strong className="mt-1 block text-slate-900">{moneyMinor(activePlan.todayEarnedMinor)}</strong></p>
              <p className="rounded-lg bg-emerald-50 p-3 text-slate-600">Daily remaining<strong className="mt-1 block text-slate-900">{moneyMinor(activePlan.todayRemainingMinor)}</strong></p>
              <p className="rounded-lg bg-emerald-50 p-3 text-slate-600">Earned total<strong className="mt-1 block text-slate-900">{moneyMinor(activePlan.totalEarnedMinor)} / {moneyMinor(activePlan.totalCapMinor)}</strong></p>
              <p className="rounded-lg bg-emerald-50 p-3 text-slate-600">Plan ends<strong className="mt-1 block text-slate-900">{new Date(activePlan.endDate).toLocaleDateString()}</strong></p>
            </div>
            {activePlan.maxTasksPerDay && (
              <p className="mt-3 text-xs text-slate-500">
                {activePlan.todayTaskCount} of {activePlan.maxTasksPerDay} daily approved tasks used.
              </p>
            )}
          </section>
        ) : (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div>
              <h2 className="font-bold text-amber-950">An active plan is required to start a task</h2>
              <p className="mt-1 text-sm text-amber-900">Your task earnings are capped by the plan you purchase.</p>
            </div>
            <Link to="/investment-products" className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white">
              Browse task plans
            </Link>
          </section>
        )}

        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm md:flex-row md:p-8">
          <div>
            <span className="text-xs font-bold text-[#00A86B] uppercase tracking-wider">
              Daily Reward
            </span>
            <h2 className="mt-2 flex items-center text-xl font-bold text-slate-900">
              <Sparkles className="w-5 h-5 text-amber-400 mr-2" />
              Claim your daily bonus
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              This separate daily bonus is independent of task-plan earnings.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              {nextClaimAt && currentTime && currentTime < nextClaimAt.getTime()
                ? `Next claim available ${nextClaimAt.toLocaleString()}`
                : "Your next claim is available now."}
            </p>
          </div>
          <button
            onClick={handleDailyClaim}
            disabled={claimLoading || currentTime === null || Boolean(timeLeft)}
            className="w-full md:w-auto bg-[#00A86B] disabled:bg-slate-700 disabled:text-slate-400 text-white font-bold px-8 py-4 rounded-2xl transition flex items-center justify-center"
          >
            {claimLoading ? (
              "Claiming..."
            ) : currentTime === null ? (
              "Checking daily reward..."
            ) : timeLeft ? (
              <>
                <Clock className="w-5 h-5 mr-2" /> Next claim in {timeLeft}
              </>
            ) : (
              <>
                <Gift className="w-5 h-5 mr-2" /> Claim Daily Bonus
              </>
            )}
          </button>
        </div>

        <section className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-bold text-white">
                <CalendarDays className="h-5 w-5 text-emerald-700" />
                <span className="text-slate-900">Daily reward calendar</span>
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {rewardHistory.totalClaims} claims · {Number(rewardHistory.totalAmount).toFixed(2)} ETB this month
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setRewardMonth((month) => shiftMonth(month, -1))}
                className="rounded-lg border border-slate-200 p-2 text-slate-600"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-28 text-center text-sm font-semibold text-slate-900">
                {new Date(rewardYear, rewardMonthNumber - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
              </span>
              <button
                type="button"
                aria-label="Next month"
                disabled={rewardMonth >= currentRewardMonth}
                onClick={() => setRewardMonth((month) => shiftMonth(month, 1))}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-7 gap-2 text-center text-xs">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <span key={day} className="py-2 text-slate-500">{day}</span>
            ))}
            {Array.from({ length: monthOffset }, (_, index) => (
              <span key={`empty-${index}`} />
            ))}
            {Array.from({ length: monthDayCount }, (_, index) => {
              const dayNumber = index + 1;
              const key = `${rewardMonth}-${String(dayNumber).padStart(2, "0")}`;
              const reward = claimedDays.get(key);
              return (
                <div
                  key={key}
                  title={reward ? `${Number(reward.amount).toFixed(2)} ETB · ${reward.claims} claim(s)` : "No reward claimed"}
                  className={`rounded-lg py-2 ${reward ? "bg-emerald-100 text-emerald-900" : "bg-slate-50 text-slate-500"}`}
                >
                  {dayNumber}
                  {reward && <span className="block text-[9px]">{Number(reward.amount).toFixed(0)} ETB</span>}
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white flex items-center">
              <CheckSquare className="mr-2 h-5 w-5 text-emerald-700" />
              <span className="text-slate-900">Available Tasks</span>
            </h2>
            <Link to="/my-tasks" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">My Tasks &amp; History</Link>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <label className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  value={taskSearch}
                  onChange={(event) => setTaskSearch(event.target.value)}
                  placeholder="Search tasks"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 sm:w-56"
                />
              </label>
              <select
                value={taskCategory}
                onChange={(event) => setTaskCategory(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="all">All categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </div>
          </div>
          {loading ? (
            <p className="py-8 text-center text-slate-500">Loading tasks...</p>
          ) : visibleTasks.length ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {visibleTasks.map((task) => {
                const taskId = String(task._id || task.id);
                const submission = submissions.find(
                  (item) => String(item.taskId?._id || item.taskId) === taskId,
                );
                const status = submission?.status;
                const reviewHistory = submission && Array.isArray(submission.reviewHistory)
                  ? submission.reviewHistory
                  : [];
                const taskForUser = status === "In Progress"
                  ? {
                    ...task,
                    ...(submission.taskSnapshot || {}),
                    _id: taskId,
                    submissionId: submission._id,
                  }
                  : task;
                return (
                  <article
                    key={taskId}
                    className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm transition hover:-translate-y-1 hover:shadow-md sm:p-6"
                  >
                    <div className="space-y-3">
                      {taskForUser.imageUrl && (
                        <img
                          src={taskForUser.imageUrl}
                          alt=""
                          className="h-40 w-full rounded-xl object-cover"
                        />
                      )}
                      <span className="bg-emerald-500/10 text-[#00A86B] border border-emerald-500/20 text-xs font-bold px-3 py-1 rounded-full inline-flex items-center">
                        <Award className="w-3.5 h-3.5 mr-1" />
                        {Number(taskForUser.reward).toFixed(2)} ETB
                      </span>
                      <span                       className="ml-2 inline-flex rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600">
                        {taskForUser.category || "general"}
                      </span>
                      <span className="ml-2 inline-flex rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600">
                        {taskForUser.difficulty || "Medium"}
                      </span>
                      <h3 className="font-bold text-slate-900">{taskForUser.title}</h3>
                      <p className="text-sm text-slate-600">
                        {taskForUser.instructions || taskForUser.description}
                      </p>
                      {taskForUser.deadline && (
                        <p className="text-xs text-amber-300">
                          Deadline: {new Date(taskForUser.deadline).toLocaleString()}
                        </p>
                      )}
                      {taskForUser.startsAt && (
                        <p className="text-xs text-slate-500">
                          Opens: {new Date(taskForUser.startsAt).toLocaleString()}
                        </p>
                      )}
                      {task.capacity != null && (
                        <p                         className="text-xs text-slate-600">
                          {task.availableSlots} slots remaining
                        </p>
                      )}
                      {taskForUser.checklist?.length > 0 && (
                        <p                         className="text-xs text-slate-600">
                          {taskForUser.checklist.length} checklist items required
                        </p>
                      )}
                      {taskForUser.link && (
                        <a
                          href={taskForUser.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all text-sm text-emerald-800 underline"
                        >
                          Open task
                        </a>
                      )}
                    </div>
                    {status === "Approved" ? (
                      <button disabled className="rounded-xl bg-slate-100 py-3 text-slate-500">
                        Approved
                      </button>
                    ) : status === "Pending" ? (
                      <button disabled className="rounded-xl bg-slate-100 py-3 text-slate-500">
                        Pending review
                      </button>
                    ) : status === "Appealed" ? (
                      <button disabled className="rounded-xl bg-slate-100 py-3 text-slate-500">
                        Appeal under review
                      </button>
                    ) : status === "In Progress" ? (
                      <button
                        type="button"
                        onClick={() => setSelectedTask(taskForUser)}
                        className="w-full rounded-xl bg-[#00A86B] py-3 font-bold text-white"
                      >
                        Continue task
                      </button>
                    ) : (
                      <div className="space-y-2">
                        {status === "Rejected" && submission?.rejectionReason && (
                          <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
                            Rejection: {submission.rejectionReason}
                          </p>
                        )}
                        {reviewHistory.length > 0 && (
                          <details className="text-xs text-slate-500">
                            <summary className="cursor-pointer">Review history</summary>
                            <ul className="mt-2 space-y-1">
                              {reviewHistory.map((review, index) => (
                                <li key={`${review.createdAt}-${index}`}>
                                  {review.status} · {new Date(review.createdAt).toLocaleString()}
                                  {review.reason && ` — ${review.reason}`}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {status === "Rejected" && (submission?.appealCount || 0) < 1 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppealSubmission(submission);
                              setAppealText("");
                            }}
                            className="w-full rounded-xl border border-amber-500/30 py-3 text-sm font-semibold text-amber-300"
                          >
                            Appeal rejection
                          </button>
                        ) : (
                          <button
                            onClick={() => handleStartTask(task)}
                            disabled={!activePlan || task.availableSlots === 0 || task.canStart === false}
                            className="w-full rounded-xl bg-[#00A86B] py-3 font-bold text-white disabled:bg-slate-700 disabled:text-slate-400"
                          >
                            {!activePlan
                              ? "Buy a task plan to start"
                              : task.canStart === false
                              ? `Opens ${new Date(task.startsAt).toLocaleDateString()}`
                              : status === "Rejected" ? "Start a new attempt" : "Start task"}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="text-center py-8 text-slate-400">
              {tasks.length ? "No tasks match the selected search or category." : "No active tasks right now."}
            </p>
          )}
        </section>
      </main>
      {selectedTask && (
        <TaskSubmitModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onSubmitSuccess={handleSubmitSuccess}
        />
      )}
      {appealSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleAppeal} className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#1C2541] p-6">
            <h2 className="text-xl font-bold text-white">Appeal task rejection</h2>
            <p className="text-sm text-slate-400">
              Explain why the review should be reconsidered. Appeals are limited to one per submission.
            </p>
            <textarea
              required
              minLength={10}
              maxLength={1000}
              rows={5}
              value={appealText}
              onChange={(event) => setAppealText(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0B132B] p-3 text-white"
              placeholder="Explain what was misunderstood or provide relevant context..."
            />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setAppealSubmission(null)} className="rounded-xl border border-slate-600 px-4 py-2 text-slate-300">
                Cancel
              </button>
              <button type="submit" disabled={appealSaving} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white disabled:opacity-60">
                {appealSaving ? "Submitting..." : "Submit appeal"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
