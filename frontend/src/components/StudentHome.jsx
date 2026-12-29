import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Clock, ArrowRight, CheckCircle2, Trophy } from "lucide-react";
import UlfgLogo from "./UlfgLogo";
import CandidateAvatar from "./CandidateAvatar";
import { getCandidateProfile } from "../lib/candidateIcons";

export function formatCountdown(seconds) {
  if (seconds === null || seconds === undefined) return null;
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export default function StudentHome({ state, remainingSeconds, student, onNavigate }) {
  const [selectedYear, setSelectedYear] = useState(student?.year || 1);

  if (!state) return null;

  const activeYs = state.years[selectedYear];
  const phaseLabel =
    state.phase === 0
      ? "Voter Registration Open"
      : state.phase === 1
      ? "Voting Open"
      : state.phase === 2
      ? "Ballot Counting in Progress"
      : "Official Results Published";

  const countdown = formatCountdown(remainingSeconds);
  const prevYear = () => setSelectedYear((y) => (y <= 1 ? 5 : y - 1));
  const nextYear = () => setSelectedYear((y) => (y >= 5 ? 1 : y + 1));

  return (
    <div className="space-y-4">
      {/* Main Candidate Showcase (Cartoon Boy/Girl Icons + Brief Campaigns) */}
      <section className="ulfg-card overflow-hidden">
        <div className="bg-[#2e63a6] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="font-display font-bold text-sm tracking-wide">
            Candidates — {activeYs.label}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={prevYear}
              className="p-1 hover:bg-[#234b7e] rounded-[2px] transition-colors"
              aria-label="Previous year"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {[1, 2, 3, 4, 5].map((y) => (
              <button
                key={y}
                onClick={() => setSelectedYear(y)}
                className={`px-2.5 py-1 text-xs font-bold rounded-[2px] transition-colors ${
                  selectedYear === y
                    ? "bg-[#ebb11d] text-[#222222]"
                    : "bg-[#234b7e]/60 text-white/85 hover:bg-[#234b7e]"
                }`}
              >
                Y{y}
              </button>
            ))}
            <button
              onClick={nextYear}
              className="p-1 hover:bg-[#234b7e] rounded-[2px] transition-colors"
              aria-label="Next year"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#fafafa] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {activeYs.candidates.map((c) => {
            const prof = getCandidateProfile(c.id);
            const isWinner = state.phase === 3 && activeYs.winners.includes(c.id);
            return (
              <div
                key={c.id}
                className={`bg-white border p-3.5 flex flex-col justify-between gap-2.5 ${
                  isWinner
                    ? "border-[#ebb11d] border-t-4 border-t-[#ebb11d] bg-[#fffdf5]"
                    : "border-black/15 border-t-4 border-t-[#2e63a6]"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <CandidateAvatar candidateId={c.id} size={58} />
                    <div className="text-right">
                      <span className="text-[11px] font-mono font-bold text-[#777777] block">
                        #{c.id}
                      </span>
                      {isWinner && (
                        <span className="inline-block mt-1 text-[9px] font-bold px-1.5 py-0.5 bg-[#ebb11d] text-[#222222] rounded-[2px]">
                          ELECTED
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="font-display font-bold text-sm text-[#333333] leading-snug">
                      {c.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[#2e63a6] mt-0.5">
                      {prof.tag}
                    </div>
                  </div>

                  <p className="text-[12px] text-[#555555] leading-relaxed">
                    {c.manifesto}
                  </p>
                </div>

                <div className="ulfg-divider pt-2 flex items-center justify-between text-[11px] text-[#777777]">
                  <span className="truncate pr-1">
                    {c.program.replace(/^B\.Sc\. |^M\.Eng\. |^M\.Sc\. /, "")}
                  </span>
                  {state.phase === 3 && (
                    <span className="font-mono font-bold text-[#333333] shrink-0">
                      {c.voteCount} votes
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Top 2-Column ULFG Style Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="ulfg-card ulfg-card-hover flex flex-col">
          <div className="flex items-center justify-between">
            <span className="ulfg-cat-badge ulfg-cat-badge-accent">General</span>
            <span className="text-[11px] text-[#888888] pr-3">2026-2027 Fall</span>
          </div>
          <div className="p-4 flex items-start gap-4 flex-1">
            <div className="shrink-0 hidden sm:block">
              <UlfgLogo size={82} />
            </div>
            <div className="space-y-2 min-w-0">
              <h2 className="font-display font-bold text-[18px] text-[#333333] leading-snug">
                Student Council Elections 2026–2027
              </h2>
              <p className="text-[13px] text-[#666666] leading-relaxed">
                Sign in with your university student name and password to participate.
                Each student votes for <strong className="text-[#333333]">one candidate</strong> from their own academic year.
                Two representatives are elected per year.
              </p>
              <div className="pt-1 flex flex-wrap gap-2">
                {state.phase < 3 ? (
                  <button onClick={() => onNavigate("vote")} className="ulfg-btn-primary text-xs !py-1.5 !px-3.5">
                    {student ? "Go to My Ballot" : "Sign In to Vote"} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button onClick={() => onNavigate("results")} className="ulfg-btn-primary text-xs !py-1.5 !px-3.5">
                    <Trophy className="w-3.5 h-3.5" /> View Official Results
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="ulfg-card ulfg-card-hover flex flex-col">
          <div className="flex items-center justify-between">
            <span className="ulfg-cat-badge ulfg-cat-badge-accent">Election Schedule</span>
            <span className="text-[11px] text-[#888888] pr-3">Live Status</span>
          </div>
          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="font-display font-bold text-[18px] text-[#333333]">
                {phaseLabel}
              </div>
              <p className="text-xs text-[#666666]">
                {state.phase === 0 && "Register now to reserve your ballot before voting opens."}
                {state.phase === 1 && "Voting is open. Sign in and cast your ballot before time runs out."}
                {state.phase === 2 && "Ballots are being finalized. Official results will be posted shortly."}
                {state.phase === 3 && "Voting has ended. All 10 elected representatives are now published."}
              </p>
            </div>

            {countdown !== null ? (
              <div className="bg-[#f5f8fc] border border-[#2e63a6]/25 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#2e63a6]">
                  <Clock className="w-4 h-4" />
                  <span>{state.phase === 0 ? "Registration ends in" : "Voting ends in"}</span>
                </div>
                <div className="font-mono font-bold text-2xl text-[#333333] tracking-wider">
                  {countdown}
                </div>
              </div>
            ) : (
              <div className="bg-[#eef9f4] border border-[#2ab27b]/30 px-4 py-3 flex items-center gap-2 text-xs font-semibold text-[#1d7a54]">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {state.phase === 3
                    ? "Final results are now available on the Results page."
                    : "Registration and voting windows have closed. Counting is underway."}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Lower 3-Column Grid: Browse All 5 Years by Cartoon Candidate Icons */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {[1, 2, 3, 4, 5].map((y) => {
          const ys = state.years[y];
          const active = selectedYear === y;
          return (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              className={`ulfg-card ulfg-card-hover text-left flex flex-col focus:outline-none ${
                active ? "ring-2 ring-[#2e63a6]" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`ulfg-cat-badge ${active ? "!bg-[#2e63a6] !text-white" : "ulfg-cat-badge-accent"}`}>
                  Year {y}
                </span>
                <span className="text-[11px] text-[#888888] pr-3">
                  {ys.candidates.length} candidates
                </span>
              </div>

              <div className="p-4 space-y-3 flex-1">
                <div>
                  <div className="font-display font-bold text-[15px] text-[#333333]">
                    {ys.label}
                  </div>
                  <div className="text-xs text-[#777777]">{ys.programFocus}</div>
                </div>

                <div className="flex items-center gap-1.5">
                  {ys.candidates.map((c) => (
                    <CandidateAvatar key={c.id} candidateId={c.id} size={42} />
                  ))}
                </div>
              </div>

              <div className="px-4 py-2 ulfg-divider bg-[#fafafa] text-[11px] text-[#666666] flex justify-between">
                <span>1 vote per student · 2 winners</span>
                <span className="font-semibold text-[#2e63a6]">
                  {active ? "Selected" : "View"}
                </span>
              </div>
            </button>
          );
        })}

        {/* 6th Card: Student Quick Help */}
        <div className="ulfg-card flex flex-col">
          <div className="flex items-center justify-between">
            <span className="ulfg-cat-badge">How to Vote</span>
            <span className="text-[11px] text-[#888888] pr-3">Students</span>
          </div>
          <div className="p-4 space-y-2 text-xs text-[#555555] flex-1">
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>Select your academic year and name on the <strong>Vote</strong> page.</li>
              <li>Sign in using your student password.</li>
              <li>Register during the <strong>Registration</strong> hour.</li>
              <li>Choose <strong>1 candidate</strong> from your year during the <strong>Voting</strong> hour.</li>
              <li>Check the <strong>Results</strong> page once counting is complete.</li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
