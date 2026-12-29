import React, { useState } from "react";
import {
  Clock,
  FastForward,
  RotateCcw,
  Users,
  Zap,
  Eye,
  Receipt,
  LogOut,
  CheckCircle2,
  GitBranch,
} from "lucide-react";
import { api } from "../lib/api";
import {
  randomBytesHex,
  computeNullifier,
  computeBlindMessageHash,
  blindMessage,
  unblindSignature,
  computeCommitment,
  shortHash,
} from "../lib/crypto";
import { formatCountdown } from "./StudentHome";
import ReceiptsAuditTab from "./ReceiptsAuditTab";
import TallyTab from "./TallyTab";

const ADMIN_TABS = [
  { id: "control", label: "Phases & Timers", icon: Clock },
  { id: "roster", label: "Roster & Passwords", icon: Users },
  { id: "audit", label: "Receipts & Blindness Audit", icon: Receipt },
  { id: "tally", label: "Verify Tally", icon: CheckCircle2 },
];

export default function AdminConsole({
  state,
  publicData,
  remainingSeconds,
  tokensMap,
  receiptsMap,
  saveStudentToken,
  saveStudentReceipt,
  markStudentReceiptConfirmed,
  onClearLocalWallet,
  onRefresh,
  showToast,
  onLogout,
}) {
  const [subTab, setSubTab] = useState("control");
  const [busyMsg, setBusyMsg] = useState("");
  const [progress, setProgress] = useState(null);
  const [rosterYear, setRosterYear] = useState(1);

  const countdown = formatCountdown(remainingSeconds);

  const allReceiptsList = Object.values(receiptsMap || {});

  const handleSkipTimerAndAdvance = async () => {
    if (!state || state.phase >= 3) return;
    setBusyMsg("Advancing phase on smart contract...");
    try {
      const res = await api.advancePhase();
      await onRefresh();
      const names = ["Registration", "Commit", "Reveal", "Tally"];
      showToast("success", `Skipped timer — moved from ${names[res.prev]} to ${names[res.next]}.`);
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setBusyMsg("");
    }
  };

  const handleRedeploy = async () => {
    if (!window.confirm("Redeploy a brand-new election contract and reset all timers, tokens, and votes?")) {
      return;
    }
    setBusyMsg("Redeploying contract...");
    try {
      const res = await api.redeploy();
      onClearLocalWallet();
      await onRefresh();
      showToast("success", `Fresh contract deployed: ${res.contractAddress.slice(0, 10)}...`);
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setBusyMsg("");
    }
  };

  // Demo helper: Auto-register all remaining students with real RSA-2048 blind signatures
  const handleAutoRegisterAll = async () => {
    const todo = [];
    for (let y = 1; y <= 5; y++) {
      const regSet = new Set(state.years[y].registeredStudentIds);
      for (const st of publicData.years[y].students) {
        if (!regSet.has(st.id)) todo.push({ year: y, st });
      }
    }
    if (todo.length === 0) {
      showToast("success", "All 60 students are already registered.");
      return;
    }
    setBusyMsg(`Issuing ${todo.length} blind-signed tokens...`);
    setProgress({ done: 0, total: todo.length });
    let ok = 0;

    for (let i = 0; i < todo.length; i++) {
      const { year, st } = todo[i];
      try {
        const rsaPub = publicData.years[year].rsaPublicKey;
        const secretToken = randomBytesHex(32);
        const nullifier = computeNullifier(year, secretToken);
        const mBytes = computeBlindMessageHash(year, nullifier, rsaPub.modByteLength);
        const { blindedHex, rHex } = blindMessage(mBytes, rsaPub.exponentHex, rsaPub.modulusHex);

        const res = await api.registerBlindSign({
          year,
          studentId: st.id,
          merkleProof: st.merkleProof,
          blindedHex,
        });
        const signature = unblindSignature(res.blindSigHex, rHex, rsaPub.modulusHex, rsaPub.modByteLength);
        saveStudentToken(st.id, { year, nullifier, signature, committed: false });
        ok++;
      } catch {
        // skip
      }
      setProgress({ done: i + 1, total: todo.length });
    }
    await onRefresh();
    setProgress(null);
    setBusyMsg("");
    showToast("success", `Registered ${ok} students with RSA-2048 blind tokens.`);
  };

  // Demo helper: Cast remaining votes anonymously
  const handleSimulateVotes = async () => {
    const unspent = Object.entries(tokensMap || {}).filter(
      ([sid, tok]) => tok && !receiptsMap?.[sid]
    );
    if (unspent.length === 0) {
      showToast("error", "No unspent tokens held in this browser.");
      return;
    }
    setBusyMsg(`Submitting ${unspent.length} anonymous ballots...`);
    setProgress({ done: 0, total: unspent.length });
    let ok = 0;

    for (let i = 0; i < unspent.length; i++) {
      const [sid, tok] = unspent[i];
      try {
        const cands = publicData.years[tok.year].candidates.map((c) => c.id);
        const r = Math.random();
        const idx = r < 0.34 ? 0 : r < 0.62 ? 1 : r < 0.78 ? 2 : r < 0.90 ? 3 : 4;
        const candidateId = cands[idx];
        const salt = randomBytesHex(32);
        const commitment = computeCommitment(tok.year, candidateId, salt);

        const res = await api.relayCommit({
          year: tok.year,
          nullifier: tok.nullifier,
          blindSignature: tok.signature,
          commitment,
        });
        saveStudentReceipt(sid, {
          receiptId: res.receiptId,
          year: tok.year,
          nullifier: tok.nullifier,
          candidateId,
          salt,
          commitment,
          revealed: false,
          submittedAt: new Date().toISOString(),
        });
        ok++;
      } catch {
        // skip
      }
      setProgress({ done: i + 1, total: unspent.length });
    }
    await onRefresh();
    setProgress(null);
    setBusyMsg("");
    showToast("success", `Committed ${ok} anonymous single-candidate ballots.`);
  };

  // Demo helper: Reveal all sealed ballots held in this browser
  const handleRevealAll = async () => {
    const sealed = Object.entries(receiptsMap || {}).filter(([, rc]) => rc && !rc.revealed);
    if (sealed.length === 0) {
      showToast("success", "All local ballots are already revealed.");
      return;
    }
    setBusyMsg(`Revealing ${sealed.length} ballots on-chain...`);
    setProgress({ done: 0, total: sealed.length });
    let ok = 0;

    for (let i = 0; i < sealed.length; i++) {
      const [sid, rc] = sealed[i];
      try {
        await api.relayReveal({
          year: rc.year,
          nullifier: rc.nullifier,
          candidateId: rc.candidateId,
          salt: rc.salt,
        });
        markStudentReceiptConfirmed(sid);
        ok++;
      } catch {
        // skip
      }
      setProgress({ done: i + 1, total: sealed.length });
    }
    await onRefresh();
    setProgress(null);
    setBusyMsg("");
    showToast("success", `Revealed ${ok} ballots.`);
  };

  const phases = [
    { id: 0, name: "Registration", rule: "1 hour timer" },
    { id: 1, name: "Commit", rule: "1 hour timer" },
    { id: 2, name: "Reveal", rule: "1 hour timer" },
    { id: 3, name: "Tally", rule: "Finalized" },
  ];

  const activeRoster = publicData.years[rosterYear];
  const regSet = new Set(state.years[rosterYear].registeredStudentIds);

  return (
    <div className="space-y-4">
      {/* Admin Banner */}
      <div className="ulfg-card border-l-4 border-l-[#ebb11d] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2e63a6]">
            Administrator Monitor Console
          </div>
          <h2 className="font-display font-bold text-xl text-[#333333]">
            Election Control & Cryptographic Auditing
          </h2>
          <p className="text-xs text-[#666666] font-mono">
            Contract: {state.contractAddress} · Phase {state.phase}: {state.phaseName}
            {countdown !== null ? ` · Timer: ${countdown}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleRedeploy} disabled={!!busyMsg} className="ulfg-btn-secondary text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Reset Election
          </button>
          <button onClick={onLogout} className="ulfg-btn-danger text-xs">
            <LogOut className="w-3.5 h-3.5" /> Exit Admin
          </button>
        </div>
      </div>

      {/* Admin Sub-Navigation */}
      <div className="ulfg-card p-1 flex flex-wrap gap-1">
        {ADMIN_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 rounded-[2px] transition-colors ${
                active
                  ? "bg-[#2e63a6] text-white"
                  : "text-[#444444] hover:bg-[#f0f4f9]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {progress && (
        <div className="ulfg-card p-3 space-y-1.5">
          <div className="flex justify-between text-xs font-mono">
            <span>{busyMsg}</span>
            <strong>{progress.done} / {progress.total}</strong>
          </div>
          <div className="h-2 bg-[#e9ecef] overflow-hidden">
            <div className="h-full bg-[#2e63a6]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}

      {/* Sub-Tab 1: Phases, 1-Hour Timers & Demo Controls */}
      {subTab === "control" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {phases.map((p) => {
              const active = state.phase === p.id;
              const done = state.phase > p.id;
              return (
                <div
                  key={p.id}
                  className={`ulfg-card p-4 border-t-4 ${
                    active
                      ? "border-t-[#ebb11d] bg-[#fffdf5]"
                      : done
                      ? "border-t-[#2ab27b]"
                      : "border-t-[#cccccc]"
                  }`}
                >
                  <div className="text-[11px] font-mono text-[#777777]">Phase {p.id}</div>
                  <div className="font-display font-bold text-base text-[#333333]">{p.name}</div>
                  <div className="text-xs text-[#666666] mt-0.5">{p.rule}</div>
                  <div className="mt-2 text-xs font-bold">
                    {active && <span className="text-[#9a6700]">● ACTIVE</span>}
                    {done && <span className="text-[#1d7a54]">✓ COMPLETED</span>}
                    {!active && !done && <span className="text-[#999999]">Pending</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Timer & Skip Control */}
            <div className="ulfg-card">
              <div className="flex items-center justify-between border-b border-black/10">
                <span className="ulfg-cat-badge">Phase Timer Control (Admin Only)</span>
                <span className="text-[11px] font-mono text-[#888888] pr-3">1-Hour Windows</span>
              </div>
              <div className="p-5 space-y-4">
                <div className="bg-[#f5f8fc] border border-[#2e63a6]/25 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#2e63a6]">
                      Current Phase: {state.phaseName}
                    </div>
                    <div className="text-[11px] text-[#666666]">
                      {state.phase <= 2
                        ? "1-hour countdown running."
                        : "Election finalized."}
                    </div>
                  </div>
                  <div className="font-mono font-extrabold text-3xl text-[#333333]">
                    {countdown ?? "--:--"}
                  </div>
                </div>

                {state.phase < 3 ? (
                  <button
                    onClick={handleSkipTimerAndAdvance}
                    disabled={!!busyMsg}
                    className="ulfg-btn-gold w-full"
                  >
                    <FastForward className="w-4 h-4" />
                    Skip Remaining Timer & Advance to {phases[state.phase + 1]?.name}
                  </button>
                ) : (
                  <div className="p-3 bg-[#eef9f4] border border-[#2ab27b]/40 text-xs font-bold text-[#1d7a54]">
                    All 4 phases completed. Winners are live on the public Results page.
                  </div>
                )}
              </div>
            </div>

            {/* Live Turnout & Demo Shortcuts */}
            <div className="ulfg-card">
              <div className="flex items-center justify-between border-b border-black/10">
                <span className="ulfg-cat-badge">Live Turnout & Presentation Helpers</span>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="bg-[#f8f9fa] border border-black/10 p-2.5">
                    <div className="font-bold text-lg text-[#2e63a6]">{state.totalEligible}</div>
                    <div className="text-[#777777]">Eligible</div>
                  </div>
                  <div className="bg-[#f8f9fa] border border-black/10 p-2.5">
                    <div className="font-bold text-lg text-[#333333]">{state.totalIssued}</div>
                    <div className="text-[#777777]">Registered</div>
                  </div>
                  <div className="bg-[#f8f9fa] border border-black/10 p-2.5">
                    <div className="font-bold text-lg text-[#d49b10]">{state.totalCommitted}</div>
                    <div className="text-[#777777]">Committed</div>
                  </div>
                  <div className="bg-[#f8f9fa] border border-black/10 p-2.5">
                    <div className="font-bold text-lg text-[#2ab27b]">{state.totalRevealed}</div>
                    <div className="text-[#777777]">Revealed</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {state.phase === 0 && (
                    <button onClick={handleAutoRegisterAll} disabled={!!busyMsg} className="ulfg-btn-primary w-full text-xs">
                      <Users className="w-3.5 h-3.5" /> Auto-Register All Remaining ({state.totalEligible - state.totalIssued})
                    </button>
                  )}
                  {state.phase === 1 && (
                    <button onClick={handleSimulateVotes} disabled={!!busyMsg} className="ulfg-btn-primary w-full text-xs">
                      <Zap className="w-3.5 h-3.5" /> Simulate Remaining Anonymous Votes
                    </button>
                  )}
                  {state.phase === 2 && (
                    <button onClick={handleRevealAll} disabled={!!busyMsg} className="ulfg-btn-success w-full text-xs">
                      <Eye className="w-3.5 h-3.5" /> Reveal All Sealed Ballots
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Roster & Student Passwords */}
      {subTab === "roster" && (
        <div className="ulfg-card">
          <div className="flex flex-wrap items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge">Student Roster & Demo Passwords</span>
            <div className="flex items-center gap-1 px-3 py-1.5">
              {[1, 2, 3, 4, 5].map((y) => (
                <button
                  key={y}
                  onClick={() => setRosterYear(y)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-[2px] ${
                    rosterYear === y ? "bg-[#2e63a6] text-white" : "bg-[#f0f4f9] text-[#333333]"
                  }`}
                >
                  Year {y}
                </button>
              ))}
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div className="text-xs font-mono text-[#666666] flex items-center gap-2">
              <GitBranch className="w-3.5 h-3.5 text-[#2e63a6]" />
              Merkle Root: {shortHash(state.years[rosterYear].merkleRoot, 18, 12)} · RSA-2048: {state.years[rosterYear].rsaModulusPrefix}
            </div>
            <div className="border border-black/10 overflow-x-auto">
              <table className="ulfg-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Full Name</th>
                    <th>Password (First Name)</th>
                    <th>Major</th>
                    <th>Registered</th>
                    <th>Voted (local)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRoster.students.map((st) => {
                    const first = st.name.split(" ")[0];
                    const isReg = regSet.has(st.id);
                    const hasRc = !!receiptsMap?.[st.id];
                    return (
                      <tr key={st.id}>
                        <td className="font-mono font-bold text-[#2e63a6]">{st.id}</td>
                        <td className="font-semibold text-[#333333]">{st.name}</td>
                        <td className="font-mono text-[#9a6700]">{first.toLowerCase()}</td>
                        <td>{st.major}</td>
                        <td>{isReg ? <span className="text-[#1d7a54] font-bold">Yes</span> : "No"}</td>
                        <td>{hasRc ? <span className="text-[#1d7a54] font-bold">Yes</span> : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Receipts & Blindness Audit */}
      {subTab === "audit" && (
        <ReceiptsAuditTab state={state} receipts={allReceiptsList} showToast={showToast} />
      )}

      {/* Sub-Tab 4: Independent Tally Audit */}
      {subTab === "tally" && (
        <TallyTab state={state} publicData={publicData} showToast={showToast} />
      )}
    </div>
  );
}
