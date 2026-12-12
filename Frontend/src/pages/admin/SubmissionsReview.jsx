import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from "lucide-react";

export default function SubmissionsReview() {
  const [submissions, setSubmissions] = useState([]);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("Pending");
  const [search, setSearch] = useState("");

  useEffect(() => {
    API.get("/admin/submissions")
      .then(({ data }) => setSubmissions(data))
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load submissions."),
      );
  }, []);

  const handleAction = async (id, newStatus) => {
    setError("");
    const rejectionReason = newStatus === "Rejected"
      ? window.prompt("Explain why this submission or appeal is rejected:")
      : "";
    if (newStatus === "Rejected" && !rejectionReason?.trim()) return;
    try {
      const { data } = await API.put(`/admin/submissions/${id}`, {
        status: newStatus,
        rejectionReason: rejectionReason?.trim(),
      });
      setSubmissions((current) =>
        current.map((sub) =>
          (sub._id || sub.id) === id
            ? { ...sub, ...data.submission }
            : sub,
        ),
      );
    } catch (err) {
      setError(err.response?.data?.message || "Unable to review submission.");
    }
  };

  const filteredSubmissions = submissions.filter((submission) => {
    const matchesStatus = statusFilter === "All" || submission.status === statusFilter;
    const searchText = `${submission.userId?.name || ""} ${submission.userId?.phone || ""} ${submission.taskId?.title || ""}`.toLowerCase();
    return matchesStatus && searchText.includes(search.toLowerCase());
  });

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center">
              <ClipboardCheck className="w-6 h-6 text-[#00A86B] mr-2" />
              Task Submissions Review
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Review user task proofs and approve rewards.
            </p>
          </div>
        </div>

        <div className="bg-[#1C2541] rounded-2xl border border-slate-700/50 overflow-hidden">
          {error && (
            <p className="p-4 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-3 p-4 sm:flex-row">
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-xl border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white">
              {["Pending", "Appealed", "Approved", "Rejected", "All"].map((status) =>
                <option key={status} value={status}>{status}</option>,
              )}
            </select>
            <input value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Search user or task"
              className="flex-1 rounded-xl border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-700/60 bg-slate-800/30 text-slate-400 text-sm">
                  <th className="p-4 font-semibold">Customer</th>
                  <th className="p-4 font-semibold">Task</th>
                  <th className="p-4 font-semibold">Submitted proof</th>
                  <th className="p-4 font-semibold">Review notes / appeal</th>
                  <th className="p-4 font-semibold">Submission status</th>
                  <th className="p-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-sm">
                {filteredSubmissions.map((sub) => (
                  <tr                   key={sub._id || sub.id} className="hover:bg-slate-800/20 transition">
                    <td className="p-4 font-medium text-white">
                      {sub.userId?.name || sub.userId?.phone || "User"}
                    </td>
                    <td className="p-4 text-slate-300">
                      {sub.taskSnapshot?.title || sub.taskId?.title || "Task"}
                      <span className="mt-1 block text-xs text-slate-500">
                        {sub.taskSnapshot?.category || sub.taskId?.category || "general"}
                        {Number.isFinite(sub.rewardSnapshot) && ` · ${Number(sub.rewardSnapshot).toFixed(2)} ETB`}
                      </span>
                    </td>
                    <td className="max-w-xs p-4">
                      <div className="space-y-2">
                        {(sub.evidenceItems?.length ? sub.evidenceItems : [sub.evidence]).map((evidence, index) => (
                          <div key={`${index}-${String(evidence).slice(0, 40)}`}>
                            {evidence?.startsWith("data:image/") ? (
                              <a href={evidence} target="_blank" rel="noopener noreferrer" className="text-[#00A86B]">
                                <img src={evidence} alt={`Task proof ${index + 1}`} className="max-h-24 max-w-40 rounded-lg object-cover" />
                                <span className="text-xs">View image {index + 1}</span>
                              </a>
                            ) : /^https?:\/\//i.test(evidence || "") ? (
                              <a href={evidence} target="_blank" rel="noopener noreferrer"
                                className="text-[#00A86B] hover:underline inline-flex items-center text-xs">
                                View proof {index + 1} <ExternalLink className="w-3 h-3 ml-1" />
                              </a>
                            ) : (
                              <p className="whitespace-pre-wrap break-words text-xs text-slate-300">{evidence}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="max-w-xs p-4 text-xs text-slate-300">
                      {sub.appealText && <p className="mb-2 text-amber-300">Appeal: {sub.appealText}</p>}
                      {sub.rejectionReason && <p className="mb-2 text-red-300">Reason: {sub.rejectionReason}</p>}
                      {sub.reviewHistory?.map((item, index) => (
                        <p key={`${item.createdAt}-${index}`} className="text-slate-500">
                          {item.status} · {new Date(item.createdAt).toLocaleString()}
                          {item.reason ? `: ${item.reason}` : ""}
                        </p>
                      ))}
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          sub.status === "Approved"
                            ? "bg-emerald-500/10 text-[#00A86B] border border-emerald-500/20"
                            : sub.status === "Rejected"
                              ? "bg-red-500/10 text-red-400 border border-red-500/20"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {sub.status}
                      </span>
                      {sub.status === "Approved" && sub.planEarningReason && Number.isFinite(sub.creditedRewardMinor) && (
                        <p className="mt-2 text-xs text-slate-400">
                          Credited: {(Number(sub.creditedRewardMinor) / 100).toFixed(2)} ETB
                          {sub.planEarningReason && sub.planEarningReason !== "paid" &&
                            ` · ${sub.planEarningReason.replace(/_/g, " ")}`}
                        </p>
                      )}
                    </td>
                    <td className="p-4 text-right space-x-2">
                      {sub.status === "Pending" || sub.status === "Appealed" ? (
                        <>
                          <button
                            onClick={() => handleAction(sub._id || sub.id, "Approved")}
                            className="bg-emerald-500/10 hover:bg-emerald-500/20 text-[#00A86B] px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer inline-flex items-center"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />{" "}
                            {sub.status === "Appealed" ? "Approve appeal" : "Approve"}
                          </button>
                          <button
                            onClick={() => handleAction(sub._id || sub.id, "Rejected")}
                            className="bg-red-500/10 hover:bg-red-500/20 text-red-400 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer inline-flex items-center"
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-500 font-medium">
                          Completed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filteredSubmissions.length && (
            <p className="p-6 text-center text-sm text-slate-500">No submissions match this filter.</p>
          )}
        </div>
      </main>
    </div>
  );
}
