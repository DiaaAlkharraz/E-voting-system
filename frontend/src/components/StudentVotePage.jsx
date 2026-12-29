import React, { useState, useMemo } from "react";
import { CheckCircle2, Clock, LogIn, Download, Trophy, AlertCircle } from "lucide-react";
import { api } from "../lib/api";
import {
  randomBytesHex,
  computeNullifier,
  computeBlindMessageHash,
  blindMessage,
  unblindSignature,
  computeCommitment,
} from "../lib/crypto";
import CandidateAvatar from "./CandidateAvatar";
import { getCandidateProfile } from "../lib/candidateIcons";
import { formatCountdown } from "./StudentHome";

export default function StudentVotePage({
  state,
  publicData,
  remainingSeconds,
  student,
  onStudentLogin,
  onStudentLogout,
  tokenForStudent,
  receiptForStudent,
  saveStudentToken,
  saveStudentReceipt,
  markStudentReceiptConfirmed,
  onRefresh,
  showToast,
  onNavigate,
}) {
  const [loginYear, setLoginYear] = useState(1);
  const [loginStudentId, setLoginStudentId] = useState(
    publicData?.years?.[1]?.students?.[0]?.id || "Y1-001"
  );
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pickedCandidateId, setPickedCandidateId] = useState(null);

  const studentsForLoginYear = useMemo(
    () => publicData?.years?.[loginYear]?.students || [],
    [publicData, loginYear]
  );

  const handleYearSwitch = (y) => {
    setLoginYear(y);
    const list = publicData?.years?.[y]?.students || [];
    setLoginStudentId(list[0]?.id || "");
    setLoginError("");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    setBusy(true);
    try {
      const res = await api.studentLogin({
        year: loginYear,
        studentId: loginStudentId,
        password,
      });
      setPassword("");
      onStudentLogin(res.student);
      showToast("success", `Welcome, ${res.student.name}.`);
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Clean student-facing registration (crypto happens silently behind the scenes)
  const handleRegister = async () => {
    if (!student) return;
    setBusy(true);
    try {
      const rsaPub = publicData.years[student.year].rsaPublicKey;
      const secretToken = randomBytesHex(32);
      const nullifier = computeNullifier(student.year, secretToken);
      const mBytes = computeBlindMessageHash(student.year, nullifier, rsaPub.modByteLength);
      const { blindedHex, rHex } = blindMessage(mBytes, rsaPub.exponentHex, rsaPub.modulusHex);

      const res = await api.registerBlindSign({
        year: student.year,
        studentId: student.id,
        merkleProof: student.merkleProof,
        blindedHex,
      });

      const signature = unblindSignature(
        res.blindSigHex,
        rHex,
        rsaPub.modulusHex,
        rsaPub.modByteLength
      );

      saveStudentToken(student.id, {
        year: student.year,
        nullifier,
        signature,
        committed: false,
      });
      await onRefresh();
      showToast("success", "Registration complete. You are registered to vote.");
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setBusy(false);
    }
  };

  // Clean student-facing vote submission (salted commit + anonymous relay happens silently)
  const handleCastVote = async () => {
    if (!student || !tokenForStudent || pickedCandidateId == null) return;
    setBusy(true);
    try {
      const salt = randomBytesHex(32);
      const commitment = computeCommitment(student.year, pickedCandidateId, salt);

      const res = await api.relayCommit({
        year: student.year,
        nullifier: tokenForStudent.nullifier,
        blindSignature: tokenForStudent.signature,
        commitment,
      });

      saveStudentReceipt(student.id, {
        receiptId: res.receiptId,
        year: student.year,
        nullifier: tokenForStudent.nullifier,
        candidateId: pickedCandidateId,
        salt,
        commitment,
        revealed: false,
        submittedAt: new Date().toISOString(),
      });
      setPickedCandidateId(null);
      await onRefresh();
      showToast("success", `Your ballot has been submitted (Receipt #${res.receiptId}).`);
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setBusy(false);
    }
  };

  // Clean student-facing ballot confirmation during Reveal phase
  const handleConfirmBallot = async () => {
    if (!student || !receiptForStudent) return;
    setBusy(true);
    try {
      await api.relayReveal({
        year: receiptForStudent.year,
        nullifier: receiptForStudent.nullifier,
        candidateId: receiptForStudent.candidateId,
        salt: receiptForStudent.salt,
      });
      markStudentReceiptConfirmed(student.id);
      await onRefresh();
      showToast("success", "Your ballot has been confirmed for final counting.");
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = () => {
    if (!receiptForStudent) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            receiptId: receiptForStudent.receiptId,
            year: receiptForStudent.year,
            submittedAt: receiptForStudent.submittedAt,
            confirmationCode: receiptForStudent.commitment,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ballot-receipt-${receiptForStudent.receiptId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const countdown = formatCountdown(remainingSeconds);

  // Not signed in -> clean student login card
  if (!student) {
    return (
      <div className="max-w-md mx-auto py-6">
        <div className="ulfg-card">
          <div className="flex items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge">Student Sign In</span>
            <span className="text-[11px] text-[#888888] pr-3">2026–2027</span>
          </div>

          <form onSubmit={handleLogin} className="p-6 space-y-4">
            <p className="text-xs text-[#666666] leading-relaxed">
              Select your academic year and full name, then enter your password to continue.
            </p>

            <div>
              <label className="text-xs font-bold text-[#333333] block mb-1">Academic Year</label>
              <select
                value={loginYear}
                onChange={(e) => handleYearSwitch(Number(e.target.value))}
                className="ulfg-input"
              >
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={y}>
                    {publicData?.years?.[y]?.label || `Year ${y}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#333333] block mb-1">Full Name</label>
              <select
                value={loginStudentId}
                onChange={(e) => setLoginStudentId(e.target.value)}
                className="ulfg-input"
              >
                {studentsForLoginYear.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#333333] block mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="ulfg-input"
                required
              />
            </div>

            {loginError && (
              <div className="p-2.5 bg-[#fdf2f2] border border-[#d9534f]/40 text-xs text-[#b53733] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button type="submit" disabled={busy} className="ulfg-btn-primary w-full">
              <LogIn className="w-4 h-4" /> Sign In
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Signed-in Student Experience (ZERO crypto jargon!)
  const myYearState = state.years[student.year];
  const isRegisteredOnChain = myYearState?.registeredStudentIds?.includes(student.id);
  const myCandidates = myYearState?.candidates || [];

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Student Header Bar */}
      <div className="ulfg-card border-l-4 border-l-[#2e63a6] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-lg text-[#333333]">{student.name}</h2>
          <p className="text-xs text-[#666666]">
            {student.yearLabel} · {student.major}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {countdown !== null && (
            <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#2e63a6] bg-[#f5f8fc] border border-[#2e63a6]/25 px-2.5 py-1">
              <Clock className="w-3.5 h-3.5" /> {countdown}
            </div>
          )}
          <button onClick={onStudentLogout} className="ulfg-btn-secondary text-xs !py-1.5 !px-3">
            Sign Out
          </button>
        </div>
      </div>

      {/* Phase 0: Registration */}
      {state.phase === 0 && (
        <div className="ulfg-card">
          <div className="flex items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge">Voter Registration</span>
            <span className="text-[11px] text-[#888888] pr-3">Open</span>
          </div>
          <div className="p-6 space-y-4">
            {isRegisteredOnChain ? (
              <div className="p-4 bg-[#eef9f4] border border-[#2ab27b]/40 space-y-1.5">
                <div className="font-bold text-sm text-[#1d7a54] flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5" /> You are registered to vote
                </div>
                <p className="text-xs text-[#444444]">
                  Your registration for <strong>{student.yearLabel}</strong> is confirmed.
                  Please return once the voting window opens to select your candidate.
                </p>
              </div>
            ) : (
              <>
                <p className="text-sm text-[#555555]">
                  Click the button below to confirm your registration for the{" "}
                  <strong>{student.yearLabel}</strong> student council election.
                </p>
                <button onClick={handleRegister} disabled={busy} className="ulfg-btn-primary">
                  {busy ? "Registering..." : "Register to Vote"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Phase 1: Voting (Single Candidate Selection) */}
      {state.phase === 1 && (
        <div className="ulfg-card">
          <div className="flex items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge">Official Ballot — {student.yearLabel}</span>
            <span className="text-[11px] text-[#888888] pr-3">Choose 1 Candidate</span>
          </div>
          <div className="p-6 space-y-4">
            {receiptForStudent ? (
              <div className="p-5 bg-[#eef9f4] border border-[#2ab27b]/40 space-y-3">
                <div className="font-bold text-base text-[#1d7a54] flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5" /> Your vote has been submitted
                </div>
                <p className="text-xs text-[#444444]">
                  Thank you for participating. Save your ballot receipt number below for your records.
                </p>
                <div className="bg-white border border-black/10 p-3 text-xs space-y-1">
                  <div><strong>Receipt Number:</strong> #{receiptForStudent.receiptId}</div>
                  <div><strong>Academic Year:</strong> {student.yearLabel}</div>
                  <div><strong>Submitted:</strong> {new Date(receiptForStudent.submittedAt).toLocaleString()}</div>
                </div>
                <button onClick={downloadReceipt} className="ulfg-btn-secondary text-xs">
                  <Download className="w-3.5 h-3.5" /> Download Receipt
                </button>
              </div>
            ) : !tokenForStudent ? (
              <div className="p-4 bg-[#fff8e1] border border-[#ebb11d] text-sm text-[#664b00]">
                {isRegisteredOnChain
                  ? "Your ballot was registered on another device or browser session. Please use the same browser where you registered."
                  : "You did not register during the registration window and are not eligible to cast a ballot in this session."}
              </div>
            ) : (
              <>
                <p className="text-xs text-[#666666]">
                  Select <strong>one candidate</strong> below and click <strong>Submit Vote</strong>. Your vote is secret and cannot be changed once submitted.
                </p>

                <div className="space-y-2.5">
                  {myCandidates.map((c) => {
                    const selected = pickedCandidateId === c.id;
                    const prof = getCandidateProfile(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPickedCandidateId(c.id)}
                        className={`w-full p-3.5 border text-left flex items-center gap-3.5 transition-all ${
                          selected
                            ? "bg-[#eef4fb] border-[#2e63a6] border-l-4"
                            : "bg-white border-black/15 hover:bg-[#f8f9fa]"
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected ? "border-[#2e63a6]" : "border-[#999999]"
                          }`}
                        >
                          {selected && <div className="w-2 h-2 rounded-full bg-[#2e63a6]" />}
                        </div>
                        <CandidateAvatar candidateId={c.id} size={50} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-[#333333]">{c.name}</span>
                            <span className="font-mono text-xs text-[#777777]">#{c.id}</span>
                          </div>
                          <div className="text-[11px] font-semibold text-[#2e63a6]">{prof.tag}</div>
                          <p className="text-xs text-[#555555] mt-0.5">{c.manifesto}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={handleCastVote}
                  disabled={busy || pickedCandidateId == null}
                  className="ulfg-btn-primary w-full"
                >
                  {busy ? "Submitting..." : "Submit Vote"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Phase 2: Counting / Ballot Confirmation */}
      {state.phase === 2 && (
        <div className="ulfg-card">
          <div className="flex items-center justify-between border-b border-black/10">
            <span className="ulfg-cat-badge">Ballot Counting</span>
            <span className="text-[11px] text-[#888888] pr-3">In Progress</span>
          </div>
          <div className="p-6 space-y-4">
            {receiptForStudent && !receiptForStudent.revealed ? (
              <>
                <p className="text-sm text-[#555555]">
                  Voting has closed. Click below to confirm your submitted ballot (<strong>Receipt #{receiptForStudent.receiptId}</strong>) for inclusion in the final count.
                </p>
                <button onClick={handleConfirmBallot} disabled={busy} className="ulfg-btn-success">
                  {busy ? "Confirming..." : "Confirm My Ballot"}
                </button>
              </>
            ) : receiptForStudent?.revealed ? (
              <div className="p-4 bg-[#eef9f4] border border-[#2ab27b]/40 text-sm text-[#1d7a54] flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-5 h-5" /> Your ballot (Receipt #{receiptForStudent.receiptId}) has been counted. Results will appear shortly.
              </div>
            ) : (
              <p className="text-sm text-[#666666]">
                Voting has closed. Official results will be published on the Results page once counting is complete.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Phase 3: Finalized */}
      {state.phase === 3 && (
        <div className="ulfg-card p-6 text-center space-y-3 border-l-4 border-l-[#ebb11d]">
          <Trophy className="w-10 h-10 text-[#d49b10] mx-auto" />
          <h3 className="font-display font-bold text-xl text-[#333333]">Official Results Are Published</h3>
          <p className="text-sm text-[#666666]">
            The 2026–2027 Student Council election has concluded.
          </p>
          <button onClick={() => onNavigate("results")} className="ulfg-btn-primary">
            View All 10 Elected Representatives
          </button>
        </div>
      )}
    </div>
  );
}
