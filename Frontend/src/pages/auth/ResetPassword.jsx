import { useState } from "react";
import { Link } from "react-router-dom";
import API from "../../services/api";
import { KeyRound, Loader2, ArrowRight, CheckCircle2 } from "lucide-react";

const normalizePhone = (value) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("251")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{9}$/.test(digits) ? `+251${digits}` : null;
};

export default function ResetPassword() {
  const [step, setStep] = useState(1); // 1: Request phone, 2: New password
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [resetComplete, setResetComplete] = useState(false);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setError("Enter a valid 9-digit Ethiopian phone number.");
      return;
    }
    setLoading(true);
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/auth/forgot-password", {
        phone: normalizedPhone,
      });
      setPhone(normalizedPhone.slice(4));
      setCode("");
      setSuccess(data.message || "If the account exists, reset instructions were sent.");
      setResetComplete(false);
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to request a password reset.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setResetComplete(false);
    const normalizedPhone = normalizePhone(phone);
    if (
      !normalizedPhone ||
      !/^\d{6}$/.test(code.trim()) ||
      newPassword.length < 6 ||
      !/[a-z]/i.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      setError("Enter a valid reset token and a password of at least 6 characters with a letter and number.");
      return;
    }
    setLoading(true);
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/auth/reset-password", {
        phone: normalizedPhone,
        token: code.trim(),
        newPassword,
      });
      setSuccess(data.message || "Password updated successfully.");
      setDevelopmentToken("");
      setResetComplete(true);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-[#1C2541] rounded-2xl p-8 border border-slate-700/50 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 flex items-center justify-center mx-auto text-[#00A86B]">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-white">Reset Password</h1>
          <p className="text-slate-400 text-sm">
            {step === 1
              ? "If your account has verified Telegram, a one-time reset code will be sent to that Telegram chat."
              : "Enter the 6-digit code from Telegram or the one-time code provided by an administrator."}
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl text-sm text-center">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 p-3 rounded-xl text-sm flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4 mr-2" />
            <span>
              {success}
            </span>
          </div>
        )}
        {step === 1 && (
          <p className="text-sm text-amber-300/90">
            Users without verified Telegram cannot request a self-service reset. Contact an administrator for a one-time recovery code.
          </p>
        )}

        {step === 1 ? (
          <>
            <form onSubmit={handleRequestOtp} className="space-y-4">
            <p className="text-xs text-slate-400">
              Use at least 6 characters, including at least one letter and one number.
            </p>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Phone Number
              </label>
              <div className="flex bg-[#0B132B] border border-slate-700/60 rounded-xl overflow-hidden focus-within:border-[#00A86B]">
                <span className="bg-[#1C2541] text-slate-400 px-3.5 py-3 text-sm font-medium border-r border-slate-700/60 flex items-center">
                  +251
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").replace(/^251/, "").replace(/^0/, ""))}
                  placeholder="911234567"
                  className="w-full bg-transparent py-3 px-4 text-white placeholder-slate-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#00A86B] hover:bg-[#00915c] text-white font-bold py-3.5 rounded-xl transition flex items-center justify-center shadow-lg shadow-[#00A86B]/25 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="animate-spin h-5 w-5" />
              ) : (
                <>Request reset code <ArrowRight className="w-4 h-4 ml-2" /></>
              )}
            </button>
            </form>
            <button
              type="button"
              onClick={() => {
                setStep(2);
                setSuccess("Enter the one-time recovery code provided by an administrator.");
                setError("");
              }}
              className="w-full text-sm font-semibold text-[#00A86B] hover:underline"
            >
              I already have an admin recovery code
            </button>
          </>
        ) : resetComplete ? null : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label htmlFor="reset-phone" className="block text-sm font-medium text-slate-300 mb-2">
                Registered Phone Number
              </label>
              <div className="flex overflow-hidden rounded-xl border border-slate-700/60 bg-[#0B132B] focus-within:border-[#00A86B]">
                <span className="flex items-center border-r border-slate-700/60 bg-[#1C2541] px-3.5 py-3 text-sm font-medium text-slate-400">
                  +251
                </span>
                <input
                  id="reset-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={12}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").replace(/^251/, "").replace(/^0/, ""))}
                  placeholder="911234567"
                  className="w-full bg-transparent px-4 py-3 text-white placeholder-slate-600 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="reset-token" className="block text-sm font-medium text-slate-300 mb-2">
                6-digit Reset Code
              </label>
              <input
                id="reset-token"
                type="text"
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
              />
            </div>
            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-slate-300 mb-2">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !/^\d{6}$/.test(code.trim()) || newPassword.length < 6}
              className="w-full bg-[#00A86B] hover:bg-[#00915c] text-white font-bold py-3.5 rounded-xl transition flex items-center justify-center shadow-lg shadow-[#00A86B]/25 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="animate-spin h-5 w-5" />
              ) : (
                "Update Password"
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setCode("");
                setSuccess("");
                setError("");
                setResetComplete(false);
              }}
              className="w-full text-sm text-slate-400 hover:text-white"
            >
              Use a different registered phone
            </button>
          </form>
        )}
        {resetComplete && (
          <Link to="/login" className="block text-center text-[#00A86B] hover:underline">
            Return to sign in
          </Link>
        )}
      </div>
    </div>
  );
}
