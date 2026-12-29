import React, { useState, useEffect } from "react";
import { Search, Download, CheckCircle2, EyeOff, RefreshCw, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import { shortHash, computeCommitment } from "../lib/crypto";

export default function ReceiptsAuditTab({ state, receipts, showToast }) {
  const [lookupId, setLookupId] = useState("");
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState(null);
  const [auditLog, setAuditLog] = useState(null);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const fetchAudit = async () => {
    setLoadingAudit(true);
    try {
      const data = await api.auditLog();
      setAuditLog(data);
    } catch (err) {
      showToast("error", err.message);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    fetchAudit();
  }, [state?.totalIssued]);

  const handleLookup = async (idToCheck) => {
    const id = String(idToCheck ?? lookupId).trim();
    if (!id) return;
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await api.getReceipt(id);
      setLookupResult(res);
      showToast("success", `Receipt #${id} verified on-chain.`);
    } catch (err) {
      setLookupError(err.message);
    }
  };

  const downloadReceipt = (rc) => {
    const blob = new Blob([JSON.stringify(rc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ulfg-ballot-receipt-${rc.receiptId}-year${rc.year}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Public Receipt Lookup */}
      <div className="ulfg-card">
        <div className="flex items-center justify-between border-b border-black/10">
          <span className="ulfg-cat-badge">Public Receipt Inclusion Verifier</span>
          <span className="text-[11px] text-[#888888] pr-3">Individual Verifiability</span>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-xs text-[#666666]">
            Enter any Receipt ID to confirm that its salted commitment is recorded immutably on the smart contract and matches the final revealed candidate.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Receipt ID (e.g. 1, 2, 3...)"
              className="ulfg-input font-mono flex-1"
            />
            <button onClick={() => handleLookup()} className="ulfg-btn-primary shrink-0">
              <Search className="w-4 h-4" /> Verify On-Chain
            </button>
          </div>

          {lookupError && (
            <div className="p-3 bg-[#fdf2f2] border border-[#d9534f]/40 text-xs text-[#b53733]">
              {lookupError}
            </div>
          )}

          {lookupResult && (
            <div className="p-4 bg-[#eef9f4] border border-[#2ab27b]/40 space-y-2 text-xs font-mono text-[#333333]">
              <div className="font-sans font-bold text-[#1d7a54] flex items-center gap-1.5 text-sm">
                <CheckCircle2 className="w-4 h-4" /> Receipt #{lookupResult.receiptId} Confirmed On-Chain
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <div><strong>Year:</strong> Year {lookupResult.year}</div>
                <div><strong>Block:</strong> #{lookupResult.committedAtBlock}</div>
                <div className="truncate"><strong>Nullifier:</strong> {shortHash(lookupResult.nullifier, 16, 10)}</div>
                <div className="truncate"><strong>Commitment:</strong> {shortHash(lookupResult.commitment, 16, 10)}</div>
                <div>
                  <strong>Status:</strong>{" "}
                  {lookupResult.revealed
                    ? `Revealed — Candidate #${lookupResult.candidateId}`
                    : "Sealed (awaiting Reveal phase)"}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Saved Local Receipts */}
      <div className="ulfg-card">
        <div className="flex items-center justify-between border-b border-black/10">
          <span className="ulfg-cat-badge">My Saved Ballot Receipts ({receipts.length})</span>
          <span className="text-[11px] text-[#888888] pr-3">Stored Locally</span>
        </div>
        <div className="p-4">
          {receipts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#888888] border border-dashed border-black/20">
              No ballots committed from this browser yet. Cast a vote in Vote Studio to receive a receipt.
            </div>
          ) : (
            <div className="border border-black/10 overflow-x-auto">
              <table className="ulfg-table">
                <thead>
                  <tr>
                    <th>Receipt #</th>
                    <th>Year</th>
                    <th>Candidate</th>
                    <th>Commitment Hash</th>
                    <th>Local Hash Check</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.slice(0, 30).map((rc) => {
                    const recomputed = computeCommitment(rc.year, rc.candidateId, rc.salt);
                    const matches = recomputed === rc.commitment;
                    return (
                      <tr key={rc.nullifier} className="font-mono">
                        <td className="font-bold text-[#2e63a6]">#{rc.receiptId}</td>
                        <td>Y{rc.year}</td>
                        <td>#{rc.candidateId}</td>
                        <td>{shortHash(rc.commitment, 12, 8)}</td>
                        <td className="font-sans">
                          {matches ? (
                            <span className="text-[#1d7a54] font-semibold">Valid ✓</span>
                          ) : (
                            <span className="text-[#d9534f] font-semibold">Mismatch</span>
                          )}
                        </td>
                        <td className="font-sans">
                          {rc.revealed ? (
                            <span className="text-[#1d7a54] font-semibold">Revealed</span>
                          ) : (
                            <span className="text-[#b58105] font-semibold">Sealed</span>
                          )}
                        </td>
                        <td className="text-right font-sans space-x-3 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setLookupId(rc.receiptId);
                              handleLookup(rc.receiptId);
                            }}
                            className="text-[#2e63a6] hover:underline font-semibold"
                          >
                            Verify
                          </button>
                          <button
                            onClick={() => downloadReceipt(rc)}
                            className="inline-flex items-center gap-1 text-[#555555] hover:text-[#2e63a6]"
                          >
                            <Download className="w-3.5 h-3.5" /> JSON
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Authority Blindness Audit Log */}
      <div className="ulfg-card">
        <div className="flex flex-wrap items-center justify-between border-b border-black/10">
          <span className="ulfg-cat-badge flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5" /> Authority Blindness Audit Log
          </span>
          <div className="px-3 py-1.5">
            <button onClick={fetchAudit} disabled={loadingAudit} className="ulfg-btn-secondary text-xs !py-1">
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>
        <div className="p-4 space-y-3">
          <div className="p-3 bg-[#f0f4f9] border border-[#2e63a6]/30 text-xs text-[#333333] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-[#2e63a6] shrink-0 mt-0.5" />
            <span>
              <strong>Proof of Unlinkability:</strong> The authority only logs <code>(studentId, year, keccak256(blindedMsg))</code> during Registration. It <em>never</em> receives the voter&apos;s <code>nullifier</code>, unblinded signature, <code>salt</code>, or chosen candidate.
            </span>
          </div>

          <div className="border border-black/10 max-h-[300px] overflow-auto">
            <table className="ulfg-table">
              <thead className="sticky top-0">
                <tr>
                  <th>Student ID</th>
                  <th>Year</th>
                  <th>Blinded Message Hash</th>
                  <th>Nullifier</th>
                  <th>Vote Choice</th>
                </tr>
              </thead>
              <tbody>
                {!auditLog?.entries?.length ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-[#888888]">
                      No blind signatures issued yet.
                    </td>
                  </tr>
                ) : (
                  auditLog.entries.slice(0, 25).map((entry, idx) => (
                    <tr key={`${entry.txHash}-${idx}`}>
                      <td className="font-mono font-bold text-[#333333]">{entry.studentId}</td>
                      <td className="font-mono text-[#2e63a6]">Y{entry.year}</td>
                      <td className="font-mono text-[#555555]">{shortHash(entry.blindedMessageHash, 14, 8)}</td>
                      <td className="italic text-[#888888]">Unseen (blinded)</td>
                      <td className="italic text-[#888888]">Unseen (separate tx)</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
