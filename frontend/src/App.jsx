import React, { useState, useEffect, useCallback } from "react";
import {
  Home,
  Vote,
  Trophy,
  Lock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Mail,
  Clock,
  Menu,
  X,
} from "lucide-react";
import { api, getAdminToken, setAdminToken } from "./lib/api";
import UlfgLogo from "./components/UlfgLogo";
import StudentHome, { formatCountdown } from "./components/StudentHome";
import StudentVotePage from "./components/StudentVotePage";
import ResultsPage from "./components/ResultsPage";
import AdminConsole from "./components/AdminConsole";

const STORAGE_TOKENS_MAP = "ulfg_tokens_by_student_v3";
const STORAGE_RECEIPTS_MAP = "ulfg_receipts_by_student_v3";
const STORAGE_ACTIVE_STUDENT = "ulfg_active_student_v3";

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState("home"); // "home" | "vote" | "results" | "admin"
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [publicData, setPublicData] = useState(null);
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  // Student session + local anonymous token/receipt stores
  const [student, setStudent] = useState(() => loadJson(STORAGE_ACTIVE_STUDENT, null));
  const [tokensMap, setTokensMap] = useState(() => loadJson(STORAGE_TOKENS_MAP, {}));
  const [receiptsMap, setReceiptsMap] = useState(() => loadJson(STORAGE_RECEIPTS_MAP, {}));

  // Admin session & login modal
  const [isAdmin, setIsAdmin] = useState(() => Boolean(getAdminToken()));
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_TOKENS_MAP, JSON.stringify(tokensMap));
  }, [tokensMap]);

  useEffect(() => {
    localStorage.setItem(STORAGE_RECEIPTS_MAP, JSON.stringify(receiptsMap));
  }, [receiptsMap]);

  useEffect(() => {
    if (student) localStorage.setItem(STORAGE_ACTIVE_STUDENT, JSON.stringify(student));
    else localStorage.removeItem(STORAGE_ACTIVE_STUDENT);
  }, [student]);

  // 1-second tick for crisp countdown timer display
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const showToast = useCallback((type, text) => {
    setToast({ type, text, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && Date.now() - prev.id >= 4000 ? null : prev));
    }, 4300);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const [pd, st] = await Promise.all([api.publicData(), api.state()]);
      setPublicData(pd.publicData);
      setState(st);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
    const timer = setInterval(refreshState, 5000);
    return () => clearInterval(timer);
  }, [refreshState]);

  const remainingSeconds =
    state?.timer?.phaseEndsAt != null
      ? Math.max(0, Math.ceil((state.timer.phaseEndsAt - nowMs) / 1000))
      : null;

  const countdown = formatCountdown(remainingSeconds);

  const navigate = (view) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleOpenAdmin = () => {
    setMobileMenuOpen(false);
    if (isAdmin) {
      navigate("admin");
    } else {
      setAdminPassword("");
      setAdminError("");
      setShowAdminModal(true);
    }
  };

  const handleAdminLoginSubmit = async (e) => {
    e.preventDefault();
    setAdminError("");
    setAdminBusy(true);
    try {
      const res = await api.adminLogin(adminPassword);
      setAdminToken(res.token);
      setIsAdmin(true);
      setShowAdminModal(false);
      setAdminPassword("");
      navigate("admin");
      showToast("success", "Signed in as Administrator.");
    } catch (err) {
      setAdminError(err.message);
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await api.adminLogout();
    } catch {
      // ignore
    }
    setAdminToken("");
    setIsAdmin(false);
    navigate("home");
  };

  const saveStudentToken = useCallback((studentId, tok) => {
    setTokensMap((prev) => ({ ...prev, [studentId]: tok }));
  }, []);

  const saveStudentReceipt = useCallback((studentId, rc) => {
    setReceiptsMap((prev) => ({ ...prev, [studentId]: rc }));
  }, []);

  const markStudentReceiptConfirmed = useCallback((studentId) => {
    setReceiptsMap((prev) =>
      prev[studentId] ? { ...prev, [studentId]: { ...prev[studentId], revealed: true } } : prev
    );
  }, []);

  const clearLocalWallet = useCallback(() => {
    setTokensMap({});
    setReceiptsMap({});
    setStudent(null);
    localStorage.removeItem(STORAGE_TOKENS_MAP);
    localStorage.removeItem(STORAGE_RECEIPTS_MAP);
    localStorage.removeItem(STORAGE_ACTIVE_STUDENT);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center p-6">
        <div className="ulfg-card p-8 max-w-sm w-full text-center space-y-3">
          <div className="flex justify-center">
            <UlfgLogo size={68} />
          </div>
          <h2 className="font-display font-bold text-lg text-[#333333]">Faculty of Engineering</h2>
          <p className="text-xs text-[#777777]">Loading election portal...</p>
        </div>
      </div>
    );
  }

  if (error && !state) {
    return (
      <div className="min-h-screen bg-[#f5f5f5] flex items-center justify-center p-6">
        <div className="ulfg-card p-8 max-w-md w-full space-y-4 border-l-4 border-l-[#d9534f]">
          <div className="flex items-center gap-2 text-[#d9534f]">
            <AlertTriangle className="w-5 h-5" />
            <h2 className="font-display font-bold text-lg text-[#333333]">Portal Unavailable</h2>
          </div>
          <p className="text-sm text-[#555555]">{error}</p>
          <button onClick={refreshState} className="ulfg-btn-primary w-full">
            <RefreshCw className="w-4 h-4" /> Try Again
          </button>
        </div>
      </div>
    );
  }

  const publicStatusLabel =
    state?.phase === 0
      ? "Registration Open"
      : state?.phase === 1
      ? "Voting Open"
      : state?.phase === 2
      ? "Counting Ballots"
      : "Final Results Published";

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f5] text-[#555555]">
      {/* Fixed ULFG Blue Navbar (50px height) */}
      <nav className="fixed top-0 inset-x-0 z-50 h-[50px] bg-[#2e63a6] text-white shadow-sm">
        <div className="max-w-[1200px] h-full mx-auto px-4 flex items-center justify-between">
          {/* Mobile Brand */}
          <div className="flex items-center gap-2 lg:hidden">
            <UlfgLogo size={28} />
            <span className="font-display font-bold text-sm">Faculty of Engineering</span>
          </div>

          {/* Desktop Public Navigation */}
          <div className="hidden lg:flex items-center h-full">
            <button
              onClick={() => navigate("home")}
              className={`h-full px-4 flex items-center gap-2 text-[15px] font-display border-b-2 transition-colors ${
                activeView === "home"
                  ? "opacity-100 bg-[#234b7e] border-[#ebb11d] font-bold"
                  : "opacity-80 hover:opacity-100 hover:bg-[#234b7e]/60 border-transparent"
              }`}
              title="Home"
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate("vote")}
              className={`h-full px-4 flex items-center gap-2 text-[15px] font-display border-b-2 transition-colors ${
                activeView === "vote"
                  ? "opacity-100 bg-[#234b7e] border-[#ebb11d] font-bold"
                  : "opacity-80 hover:opacity-100 hover:bg-[#234b7e]/60 border-transparent"
              }`}
            >
              <Vote className="w-4 h-4" />
              <span>Vote</span>
            </button>
            <button
              onClick={() => navigate("results")}
              className={`h-full px-4 flex items-center gap-2 text-[15px] font-display border-b-2 transition-colors ${
                activeView === "results"
                  ? "opacity-100 bg-[#234b7e] border-[#ebb11d] font-bold"
                  : "opacity-80 hover:opacity-100 hover:bg-[#234b7e]/60 border-transparent"
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Results</span>
            </button>
          </div>

          {/* Right side: signed-in student badge + Admin Login button */}
          <div className="hidden lg:flex items-center gap-3 h-full">
            {student && (
              <div className="text-xs text-white/90 font-display flex items-center gap-2">
                <span>
                  {student.name} (Y{student.year})
                </span>
                <button
                  onClick={() => {
                    setStudent(null);
                    showToast("success", "Signed out.");
                  }}
                  className="underline text-white/75 hover:text-white"
                >
                  Sign Out
                </button>
              </div>
            )}

            <button
              onClick={handleOpenAdmin}
              className={`h-[32px] px-3 text-xs font-bold rounded-[2px] inline-flex items-center gap-1.5 transition-colors ${
                activeView === "admin"
                  ? "bg-[#ebb11d] text-[#222222]"
                  : "bg-[#234b7e] hover:bg-[#1c3d66] text-white border border-white/20"
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {isAdmin ? "Admin Console" : "Admin"}
            </button>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 hover:bg-[#234b7e]"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#1c3d66] border-t border-white/10 shadow-lg">
            <button onClick={() => navigate("home")} className="w-full px-5 py-3 text-left flex items-center gap-2.5 text-sm border-b border-white/10">
              <Home className="w-4 h-4" /> Home
            </button>
            <button onClick={() => navigate("vote")} className="w-full px-5 py-3 text-left flex items-center gap-2.5 text-sm border-b border-white/10">
              <Vote className="w-4 h-4" /> Vote
            </button>
            <button onClick={() => navigate("results")} className="w-full px-5 py-3 text-left flex items-center gap-2.5 text-sm border-b border-white/10">
              <Trophy className="w-4 h-4" /> Results
            </button>
            <button onClick={handleOpenAdmin} className="w-full px-5 py-3 text-left flex items-center gap-2.5 text-sm font-bold text-[#ebb11d]">
              <Lock className="w-4 h-4" /> {isAdmin ? "Admin Console" : "Admin Login"}
            </button>
          </div>
        )}
      </nav>

      {/* White Faculty Branding Banner (Official ULFG Logo + 2px #2e63a6 rule) */}
      <header className="mt-[50px] bg-white border-b-2 border-[#2e63a6]">
        <div className="max-w-[1200px] mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate("home")} className="shrink-0 focus:outline-none">
              <UlfgLogo size={92} />
            </button>
            <div>
              <h1 className="font-display font-light text-3xl sm:text-[38px] leading-tight text-[#333333] tracking-tight">
                Faculty of Engineering
              </h1>
              <div className="font-display text-lg sm:text-[21px] text-[#777777] font-normal leading-snug">
                Lebanese University
              </div>
              <div className="text-sm font-bold text-[#333333] mt-0.5">
                2026-2027 Fall <span className="text-[#aaaaaa] font-normal mx-1">|</span>{" "}
                <span className="text-[#2e63a6]">Student Council Elections</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:items-end text-xs space-y-1.5">
            <div className="font-bold text-[#333333] inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#2e63a6]" />
              <span>election-committee@ulfg.ul.edu.lb</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold bg-[#f5f5f5] border border-black/15 text-[#333333] rounded-[2px]">
                <span className="w-2 h-2 rounded-full bg-[#2ab27b]" />
                {publicStatusLabel}
              </span>
              {countdown !== null && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-mono font-bold bg-[#2e63a6] text-white rounded-[2px]">
                  <Clock className="w-3 h-3" /> {countdown}
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 bg-white border shadow-lg text-sm ${
              toast.type === "error"
                ? "border-l-4 border-l-[#d9534f] border-black/15 text-[#333333]"
                : "border-l-4 border-l-[#2ab27b] border-black/15 text-[#333333]"
            }`}
          >
            {toast.type === "error" ? (
              <AlertTriangle className="w-4 h-4 text-[#d9534f] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#2ab27b] shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Admin Password Modal */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="ulfg-card max-w-sm w-full">
            <div className="flex items-center justify-between border-b border-black/10">
              <span className="ulfg-cat-badge flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#2e63a6]" /> Administrator Sign In
              </span>
              <button
                onClick={() => setShowAdminModal(false)}
                className="p-2 text-[#777777] hover:text-[#333333]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdminLoginSubmit} className="p-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-[#333333] block mb-1">
                  Administrator Password
                </label>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="ulfg-input"
                  autoFocus
                  required
                />
              </div>
              {adminError && (
                <div className="p-2 bg-[#fdf2f2] border border-[#d9534f]/40 text-xs text-[#b53733]">
                  {adminError}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="ulfg-btn-secondary flex-1 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" disabled={adminBusy} className="ulfg-btn-primary flex-1 text-xs">
                  {adminBusy ? "Signing in..." : "Sign In"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 py-5">
        {activeView === "home" && (
          <StudentHome
            state={state}
            remainingSeconds={remainingSeconds}
            student={student}
            onNavigate={navigate}
          />
        )}

        {activeView === "vote" && (
          <StudentVotePage
            state={state}
            publicData={publicData}
            remainingSeconds={remainingSeconds}
            student={student}
            onStudentLogin={setStudent}
            onStudentLogout={() => {
              setStudent(null);
              showToast("success", "Signed out.");
            }}
            tokenForStudent={student ? tokensMap[student.id] : null}
            receiptForStudent={student ? receiptsMap[student.id] : null}
            saveStudentToken={saveStudentToken}
            saveStudentReceipt={saveStudentReceipt}
            markStudentReceiptConfirmed={markStudentReceiptConfirmed}
            onRefresh={refreshState}
            showToast={showToast}
            onNavigate={navigate}
          />
        )}

        {activeView === "results" && (
          <ResultsPage state={state} remainingSeconds={remainingSeconds} />
        )}

        {activeView === "admin" && isAdmin && (
          <AdminConsole
            state={state}
            publicData={publicData}
            remainingSeconds={remainingSeconds}
            tokensMap={tokensMap}
            receiptsMap={receiptsMap}
            saveStudentToken={saveStudentToken}
            saveStudentReceipt={saveStudentReceipt}
            markStudentReceiptConfirmed={markStudentReceiptConfirmed}
            onClearLocalWallet={clearLocalWallet}
            onRefresh={refreshState}
            showToast={showToast}
            onLogout={handleAdminLogout}
          />
        )}
      </main>

      {/* Authentic ULFG White Footer */}
      <footer className="bg-white border-t border-black/15 mt-6">
        <div className="max-w-[1200px] mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#666666]">
          <div>© 2026-2027 Ulfg — Faculty of Engineering, Lebanese University</div>
          <div className="hidden sm:block opacity-75 hover:opacity-100 transition-opacity">
            <UlfgLogo size={30} round />
          </div>
          <div className="text-[11px] text-[#888888]">
            Student Council Electronic Voting Portal
          </div>
        </div>
      </footer>
    </div>
  );
}
