import React from "react";
import { Trophy, Clock } from "lucide-react";
import CandidateAvatar from "./CandidateAvatar";
import { formatCountdown } from "./StudentHome";

export default function ResultsPage({ state, remainingSeconds }) {
  if (!state) return null;

  const countdown = formatCountdown(remainingSeconds);

  if (state.phase < 3) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="ulfg-card p-8 text-center space-y-3 border-t-4 border-t-[#2e63a6]">
          <Clock className="w-10 h-10 text-[#2e63a6] mx-auto" />
          <h2 className="font-display font-bold text-2xl text-[#333333]">
            Results Not Yet Available
          </h2>
          <p className="text-sm text-[#666666] leading-relaxed">
            {state.phase === 0 && "Voter registration is currently open. Election results will be published after voting and counting conclude."}
            {state.phase === 1 && "Voting is currently in progress. Results remain sealed until voting closes and ballots are counted."}
            {state.phase === 2 && "Ballots are currently being counted. Official results will appear here once finalized."}
          </p>
          {countdown !== null && (
            <div className="inline-block bg-[#f5f8fc] border border-[#2e63a6]/25 px-5 py-2.5 font-mono font-bold text-xl text-[#2e63a6]">
              {countdown}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="ulfg-card border-l-4 border-l-[#ebb11d] p-5">
        <h2 className="font-display font-bold text-2xl text-[#333333] flex items-center gap-2">
          <Trophy className="w-6 h-6 text-[#d49b10]" /> Official Election Results — 10 Elected Representatives
        </h2>
        <p className="text-xs text-[#666666] mt-1">
          Top 2 candidates from each academic year have been elected to the 2026–2027 Student Council.
        </p>
      </div>

      {/* 10 Winners Podium */}
      <div className="ulfg-card">
        <div className="flex items-center justify-between border-b border-black/10">
          <span className="ulfg-cat-badge !bg-[#ebb11d] !text-[#222222]">
            Elected Student Council (2 per Year)
          </span>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((y) => {
            const ys = state.years[y];
            return (
              <div key={y} className="border border-black/15 bg-[#fafafa]">
                <div className="bg-[#2e63a6] text-white px-3 py-1.5 text-xs font-display font-bold flex items-center justify-between">
                  <span>YEAR {y}</span>
                  <Trophy className="w-3.5 h-3.5 text-[#ebb11d]" />
                </div>
                <div className="p-2.5 space-y-2">
                  {ys.winners.map((wid, idx) => {
                    const c = ys.candidates.find((x) => x.id === wid);
                    return (
                      <div key={wid} className="bg-white border border-black/10 border-l-4 border-l-[#ebb11d] p-2 flex items-center gap-2">
                        <CandidateAvatar candidateId={wid} size={38} />
                        <div className="min-w-0">
                          <div className="text-[10px] text-[#777777]">Seat #{idx + 1}</div>
                          <div className="font-bold text-xs text-[#333333] truncate">{c?.name}</div>
                          <div className="text-[11px] font-mono font-bold text-[#2ab27b]">
                            {c?.voteCount} vote{c?.voteCount === 1 ? "" : "s"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {ys.hasTieAtCutoff && (
                    <div className="text-[10px] bg-[#fdf2f2] border border-[#d9534f]/30 text-[#b53733] p-1.5">
                      Tie at 2nd/3rd cutoff — runoff may be scheduled.
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Full Vote Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[1, 2, 3, 4, 5].map((y) => {
          const ys = state.years[y];
          const sorted = [...ys.candidates].sort((a, b) => b.voteCount - a.voteCount || a.id - b.id);
          const maxVotes = Math.max(1, ...sorted.map((c) => c.voteCount));
          const winnerSet = new Set(ys.winners);

          return (
            <div key={y} className="ulfg-card">
              <div className="flex items-center justify-between border-b border-black/10">
                <span className="ulfg-cat-badge">{ys.label}</span>
                <span className="text-[11px] text-[#888888] pr-3">
                  {ys.revealCount} ballots counted
                </span>
              </div>
              <div className="p-4 space-y-2.5">
                {sorted.map((c) => {
                  const pct = (c.voteCount / maxVotes) * 100;
                  const win = winnerSet.has(c.id);
                  return (
                    <div key={c.id} className="flex items-center gap-2.5">
                      <CandidateAvatar candidateId={c.id} size={32} />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-[#333333] flex items-center gap-1.5 truncate">
                            {c.name}
                            {win && (
                              <span className="text-[9px] px-1.5 py-0.5 bg-[#ebb11d] text-[#222] font-bold rounded-[2px]">
                                ELECTED
                              </span>
                            )}
                          </span>
                          <span className="font-mono font-bold text-[#333333] shrink-0">{c.voteCount}</span>
                        </div>
                        <div className="h-2 bg-[#ececec] overflow-hidden">
                          <div
                            className={win ? "h-full bg-[#ebb11d]" : "h-full bg-[#2e63a6]"}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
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
