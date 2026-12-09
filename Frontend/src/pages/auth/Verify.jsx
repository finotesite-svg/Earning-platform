import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import API from "../../services/api";
import { ShieldCheck, Loader2, ArrowRight } from "lucide-react";

const normalizePhone = (value) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("251")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return /^\d{9}$/.test(digits) ? `+251${digits}` : null;
};

export default function Verify() {
  const [searchParams] = useSearchParams();
  const [otp, setOtp] = useState("");
  const [phone, setPhone] = useState(() => {
    const queryPhone = searchParams.get("phone");
    return queryPhone ? queryPhone.replace(/\D/g, "").replace(/^251/, "").replace(/^0/, "") : "";
  });
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [developmentCode, setDevelopmentCode] = useState("");

  const handleSendCode = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setError("Enter a valid 9-digit Ethiopian phone number.");
      return;
    }

    setIsSending(true);
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/auth/send-verification", {
        phone: normalizedPhone,
      });
      setPhone(normalizedPhone.slice(4));
      setDevelopmentCode(data.developmentCode || "");
      setCodeSent(true);
      setSuccess(data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to send a verification code.");
    } finally {
      setIsSending(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (otp.length !== 6) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      setError("Enter a valid 9-digit Ethiopian phone number.");
      return;
    }

    setIsVerifying(true);
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/auth/verify-phone", {
        code: otp,
        phone: normalizedPhone,
      });
      setVerified(true);
      setDevelopmentCode("");
      setSuccess(data.message || "Phone number verified successfully.");
    } catch (err) {
      setError(err.response?.data?.message || "Verification failed.");
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-[#1C2541] rounded-2xl p-8 border border-slate-700/50 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 flex items-center justify-center mx-auto text-[#00A86B]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-white">Phone Verification</h1>
          <p className="text-slate-400 text-sm">
            Verify the phone number associated with your account.
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl text-sm text-center">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl text-sm text-center">
            {success}
            {developmentCode && (
              <p className="mt-2 break-all font-mono">
                Local development code: {developmentCode}
              </p>
            )}
          </div>
        )}
        {codeSent && !developmentCode && !verified && (
          <p className="text-sm text-amber-300/90">
            No SMS delivery provider is configured. Outside local testing, request the verification code from your platform administrator.
          </p>
        )}

        {verified ? (
          <Link
            to="/"
            className="w-full bg-[#00A86B] hover:bg-[#00915c] text-white font-bold py-3.5 rounded-xl transition flex items-center justify-center"
          >
            Continue <ArrowRight className="w-4 h-4 ml-2" />
          </Link>
        ) : (
          <>
            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="phone">
                  Phone Number
                </label>
                <div className="flex bg-[#0B132B] border border-slate-700/60 rounded-xl overflow-hidden focus-within:border-[#00A86B]">
                  <span className="bg-[#1C2541] text-slate-400 px-3.5 py-3 text-sm font-medium border-r border-slate-700/60 flex items-center">
                    +251
                  </span>
                  <input
                    id="phone"
                    type="tel"
                    required
                    maxLength={12}
                    value={phone}
                    onChange={(event) => {
                      setPhone(event.target.value.replace(/\D/g, "").replace(/^251/, "").replace(/^0/, ""));
                      setCodeSent(false);
                      setOtp("");
                      setDevelopmentCode("");
                      setSuccess("");
                    }}
                    placeholder="911234567"
                    className="w-full bg-transparent py-3 px-4 text-white placeholder-slate-600 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSending}
                className="w-full bg-slate-700 hover:bg-slate-600 text-white font-semibold py-3 rounded-xl transition flex items-center justify-center disabled:opacity-60"
              >
                {isSending ? <Loader2 className="animate-spin h-5 w-5" /> : codeSent ? "Resend code" : "Send verification code"}
              </button>
            </form>

            {codeSent && (
              <form onSubmit={handleVerify} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="verification-code">
                    Verification Code
                  </label>
                  <input
                    id="verification-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-center text-2xl tracking-widest text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isVerifying || otp.length !== 6}
                  className="w-full bg-[#00A86B] hover:bg-[#00915c] text-white font-bold py-3.5 rounded-xl transition flex items-center justify-center shadow-lg shadow-[#00A86B]/25 disabled:opacity-60"
                >
                  {isVerifying ? <Loader2 className="animate-spin h-5 w-5" /> : <>Verify Code <ArrowRight className="w-4 h-4 ml-2" /></>}
                </button>
              </form>
            )}
          </>
        )}
        <p className="text-center text-slate-400 text-sm">
          <Link to="/login" className="text-[#00A86B] hover:underline">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
