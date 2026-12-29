import React, { useState } from "react";
import { Trophy, CheckCircle2, AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";

export default function TallyTab({ state, publicData, showToast }) {
  const [auditResult, setAuditResult] = useState(null);
  const [auditing, setAuditing] = useState(false);

  const runIndependentTally = async () => {
    setAuditing(true);
    try {
      const res = await api.verifyTally();
      setAuditResult(res);
      showToast(
        res.verified ? "success" : "error",
        res.verified
          ? "Independent event recomputation matches contract state 100%."
          : "Discrepancy detected during audit!"
      );
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setAuditing(false);
    }
  };

  if (!state || !publicData) return null;

  const isFinal = state.phase === 3;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="ulfg-card border-l-4 border-l-[#ebb11d] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-[#333333] flex items-center gap-2">
            <Trophy className="w-6 h-6 text-[#d49b10]" />
            {isFinal ? "Official Results — 10 Elected Representatives" : "Preliminary Tally (Not Yet Finalized)"}
          </h2>
          <p className="text-xs text-[#666666] mt-0.5">
            Each student casts 1 vote for 1 candidate in their year. The top 2 candidates per year are elected (10 total).
          </p>
        </div>
        <button onClick={runIndependentTally} disabled={auditing} className="ulfg-btn-success">
          <RefreshCw className={`w-4 h-4 ${auditing ? "animate-spin" : ""}`} />
          Independently Recompute Tally
        </button>
      </div>

      {/* Independent Audit Banner */}
      {auditResult && (
        <div
          className={`ulfg-card p-5 space-y-3 border-l-4 ${
            auditResult.verified ? "border-l-[#2ab27b]" : "border-l-[#d9534f]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {auditResult.verified ? (
              <CheckCircle2 className="w-5 h-5 text-[#2ab27b]" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-[#d9534f]" />
            )}
            <div>
              <h3 className="font-bold text-sm text-[#333333]">
                {auditResult.verified
                  ? "Public Audit Passed — Zero Discrepancies Detected"
                  : "Audit Warning — Discrepancy Found"}
              </h3>
              <p className="text-xs text-[#666666]">
                Replayed {auditResult.totalCommitEvents} VoteCommitted & {auditResult.totalRevealEvents} VoteRevealed events directly from chain genesis.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              ["Valid Reveals", auditResult.totalValidReveals, "#1d7a54"],
              ["Unrevealed Ballots", auditResult.unrevealedBallots, "#b58105"],
              ["Duplicate Nullifiers", auditResult.duplicateNullifiers, "#1d7a54"],
              ["Tally Discrepancies", auditResult.discrepancies.length, "#1d7a54"],
            ].map(([lbl, val, clr]) => (
              <div key={lbl} className="bg-[#f8f9fa] border border-black/10 p-2.5">
                <div className="text-[#777777]">{lbl}</div>
                <div className="text-lg font-display font-bold" style={{ color: clr }}>{val}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {auditResult.issuanceChecks.map((ic) => (
              <span key={ic.year} className="ulfg-mono-tag inline-flex items-center gap-1 text-[#1d7a54]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Y{ic.year}: {ic.issuedTokens}/{ic.eligibleCount} tokens ≤ cap
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 10 Winners Grid */}
      {isFinal && (
        <div className="ulfg-card">
          <div className="flex items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge !bg-[#ebb11d] !text-[#222222]">
              Official 10 Elected Student Representatives
            </span>
            <span className="text-[11px] font-mono text-[#777777] pr-3">2 Winners × 5 Years</span>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((y) => {
              const ys = state.years[y];
              return (
                <div key={y} className="border border-black/15 bg-[#fafafa] flex flex-col">
                  <div className="bg-[#2e63a6] text-white px-3 py-1.5 text-xs font-display font-bold flex items-center justify-between">
                    <span>YEAR {y}</span>
                    <Trophy className="w-3.5 h-3.5 text-[#ebb11d]" />
                  </div>
                  <div className="p-2.5 space-y-2 flex-1">
                    {ys.winners.map((wid, i) => {
                      const c = ys.candidates.find((x) => x.id === wid);
                      return (
                        <div key={wid} className="bg-white border border-black/10 border-l-4 border-l-[#ebb11d] p-2">
                          <div className="text-[10px] font-mono text-[#777777]">
                            Seat #{i + 1} · ID {wid}
                          </div>
                          <div className="font-bold text-sm text-[#333333] truncate">{c?.name}</div>
                          <div className="text-xs font-mono font-bold text-[#2ab27b]">
                            {c?.voteCount} vote{c?.voteCount === 1 ? "" : "s"}
                          </div>
                        </div>
                      );
                    })}
                    {ys.hasTieAtCutoff && (
                      <div className="text-[10px] bg-[#fdf2f2] border border-[#d9534f]/30 text-[#b53733] p-1.5">
                        Tie at 2nd/3rd cutoff — runoff recommended.
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Vote Counts per Year */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[1, 2, 3, 4, 5].map((y) => {
          const ys = state.years[y];
          const sorted = [...ys.candidates].sort((a, b) => b.voteCount - a.voteCount || a.id - b.id);
          const maxVotes = Math.max(1, ...sorted.map((c) => c.voteCount));
          const winnerSet = new Set(isFinal ? ys.winners : []);

          return (
            <div key={y} className="ulfg-card">
              <div className="flex items-center justify-between border-b border-black/10">
                <span className="ulfg-cat-badge">{ys.label}</span>
                <span className="text-[11px] font-mono text-[#888888] pr-3">
                  {ys.revealCount}/{ys.commitCount} ballots revealed
                </span>
              </div>
              <div className="p-4 space-y-2.5">
                {sorted.map((c) => {
                  const pct = (c.voteCount / maxVotes) * 100;
                  const win = winnerSet.has(c.id);
                  return (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#333333] flex items-center gap-1.5">
                          <span className="font-mono text-[#2e63a6]">#{c.id}</span>
                          {c.name}
                          {win && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-[#ebb11d] text-[#222] font-bold rounded-[2px]">
                              WINNER
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-bold text-[#333333]">{c.voteCount}</span>
                      </div>
                      <div className="h-2.5 bg-[#ececec] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            win ? "bg-[#ebb11d]" : "bg-[#2e63a6]"
                          }`}
                          style={{ width: `${state.phase >= 2 ? pct : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
