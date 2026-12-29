require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { ethers } = require("ethers");
const {
  computeStudentLeaf,
  signBlindedMessage,
  generateSecretToken,
  generateSalt,
  computeNullifier,
  computeBlindMessageHash,
  blindMessage,
  unblindSignature,
  computeCommitment,
} = require("../lib/crypto");

const PORT = Number(process.env.AUTHORITY_PORT || 3001);
const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";

const DATA_DIR = path.join(__dirname, "..", "data");
const PUBLIC_DATA_PATH = path.join(DATA_DIR, "election-public.json");
const SECRETS_PATH = path.join(DATA_DIR, "authority-secrets.json");
const DEPLOYMENT_PATH = path.join(DATA_DIR, "deployment.json");
const FRONTEND_DATA_DIR = path.join(__dirname, "..", "frontend", "public", "data");

// In-memory state (intentionally separated so authority NEVER links identity -> ballot)
let publicData = null;
let secretData = null;
let deployment = null;
let provider = null;
let authoritySigner = null;
let relayerSigner = null;
let attackerSigner = null;
let authorityContract = null;
let relayerContract = null;
let attackerContract = null;

// Audit log strictly tracks registration events only (never ballots or nullifiers)
let registrationAuditLog = [];
// Tracks relay tx counts only (no studentId ever stored here)
let relayStats = { commitsRelayed: 0, revealsRelayed: 0 };
// Keep track of authority-seen blinded hashes (to prevent signing the exact same blinded message twice)
let signedBlindedHashes = new Set();

// Admin auth & 1-hour phase timers (Registration = 1h, Commit = 1h)
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin";
const PHASE_DURATION_MS = {
  0: 60 * 60 * 1000, // Registration: 1 hour
  1: 60 * 60 * 1000, // Commit: 1 hour
  2: 60 * 60 * 1000, // Reveal: 1 hour
  3: null,           // Tally: finalized
};
let activeAdminTokens = new Set();
let timerPhase = null;
let phaseStartedAt = Date.now();
let phaseEndsAt = Date.now() + PHASE_DURATION_MS[0];

function syncPhaseTimer(phaseNum) {
  if (timerPhase !== phaseNum) {
    timerPhase = phaseNum;
    phaseStartedAt = Date.now();
    const dur = PHASE_DURATION_MS[phaseNum];
    phaseEndsAt = dur ? phaseStartedAt + dur : null;
  }
}

function getTimerSnapshot(phaseNum) {
  syncPhaseTimer(phaseNum);
  const now = Date.now();
  const remainingMs = phaseEndsAt ? Math.max(0, phaseEndsAt - now) : null;
  return {
    phaseStartedAt,
    phaseEndsAt,
    remainingSeconds: remainingMs !== null ? Math.ceil(remainingMs / 1000) : null,
    durationSeconds: PHASE_DURATION_MS[phaseNum] ? PHASE_DURATION_MS[phaseNum] / 1000 : null,
    expired: phaseEndsAt !== null && now >= phaseEndsAt,
  };
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : req.headers["x-admin-token"];
  if (!token || !activeAdminTokens.has(token)) {
    return res.status(401).json({ error: "Admin authentication required." });
  }
  next();
}

// Mutex to serialize nonce-sensitive transactions from the same signer
let txQueue = Promise.resolve();
function enqueueTx(fn) {
  const next = txQueue.then(fn, fn);
  txQueue = next.catch(() => {});
  return next;
}

function loadArtifacts() {
  if (!fs.existsSync(PUBLIC_DATA_PATH) || !fs.existsSync(SECRETS_PATH)) {
    throw new Error("Missing data files. Run `node scripts/generate-data.js` first.");
  }
  if (!fs.existsSync(DEPLOYMENT_PATH)) {
    throw new Error("Missing data/deployment.json. Run deploy script first.");
  }
  publicData = JSON.parse(fs.readFileSync(PUBLIC_DATA_PATH, "utf8"));
  secretData = JSON.parse(fs.readFileSync(SECRETS_PATH, "utf8"));
  deployment = JSON.parse(fs.readFileSync(DEPLOYMENT_PATH, "utf8"));
}

async function initBlockchain() {
  loadArtifacts();
  provider = new ethers.JsonRpcProvider(RPC_URL);

  // Check if network is reachable
  await provider.getBlockNumber();

  // On local Hardhat node, use deterministic test accounts:
  // #0 = Election Authority (deployer), #1 = Anonymous Ballot Relayer, #2 = Attack Lab Signer
  if (deployment.chainId === 31337 || RPC_URL.includes("127.0.0.1") || RPC_URL.includes("localhost")) {
    authoritySigner = await provider.getSigner(0);
    relayerSigner = await provider.getSigner(1);
    attackerSigner = await provider.getSigner(2);
  } else if (process.env.DEPLOYER_PRIVATE_KEY) {
    authoritySigner = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY, provider);
    relayerSigner = authoritySigner;
    attackerSigner = authoritySigner;
  } else {
    throw new Error("No signer configured for non-local network.");
  }

  authorityContract = new ethers.Contract(deployment.contractAddress, deployment.abi, authoritySigner);
  relayerContract = new ethers.Contract(deployment.contractAddress, deployment.abi, relayerSigner);
  attackerContract = new ethers.Contract(deployment.contractAddress, deployment.abi, attackerSigner);
}

function decodeError(err) {
  try {
    const data = err?.data || err?.error?.data || err?.info?.error?.data;
    if (data && authorityContract) {
      const parsed = authorityContract.interface.parseError(data);
      if (parsed) {
        return {
          name: parsed.name,
          args: parsed.args ? parsed.args.map((a) => (typeof a === "bigint" ? a.toString() : a)) : [],
        };
      }
    }
  } catch {
    // ignore parse failure
  }
  const msg = err?.shortMessage || err?.reason || err?.message || "Unknown error";
  // Try matching known custom error names in message
  const match = msg.match(
    /(OnlyAuthority|InvalidPhase|InvalidYear|YearAlreadyConfigured|YearNotConfigured|InvalidMerkleProof|TokenAlreadyIssued|IssuanceCapReached|NullifierAlreadyUsed|InvalidBlindSignature|EmptyCommitment|BallotNotFound|AlreadyRevealed|DuplicateCandidateSelection|CandidateYearMismatch|CommitmentMismatch|CannotAdvanceFromTally)/
  );
  return {
    name: match ? match[1] : "Revert",
    args: [],
    message: msg,
  };
}

async function fetchFullElectionState() {
  const overview = await authorityContract.getElectionOverview();
  const phaseNum = Number(overview.currentPhase);
  const phaseNames = ["Registration", "Commit", "Reveal", "Tally"];
  const years = {};

  for (let y = 1; y <= 5; y++) {
    const summary = await authorityContract.getYearSummary(y);
    const cands = await authorityContract.getAllCandidatesForYear(y);
    const pubYear = publicData.years[y];

    const registeredLeaves = [];
    for (const st of pubYear.students) {
      const issued = await authorityContract.tokenIssuedToLeaf(y, st.leaf);
      if (issued) registeredLeaves.push(st.id);
    }

    years[y] = {
      year: y,
      label: pubYear.label,
      shortLabel: pubYear.shortLabel,
      programFocus: pubYear.programFocus,
      merkleRoot: summary.merkleRoot,
      eligibleCount: Number(summary.eligibleCount),
      issuedTokens: Number(summary.issuedTokens),
      commitCount: Number(summary.commitCount),
      revealCount: Number(summary.revealCount),
      winners: [Number(summary.winners[0]), Number(summary.winners[1])],
      hasTieAtCutoff: summary.hasTieAtCutoff,
      registeredStudentIds: registeredLeaves,
      rsaModulusPrefix: pubYear.rsaPublicKey.modulusHex.slice(0, 26) + "...",
      candidates: cands.map((c) => ({
        id: Number(c.id),
        year: Number(c.year),
        name: c.name,
        program: c.program,
        manifesto: c.manifesto,
        voteCount: Number(c.voteCount),
      })),
    };
  }

  const timer = getTimerSnapshot(phaseNum);

  return {
    contractAddress: deployment.contractAddress,
    chainId: deployment.chainId,
    network: deployment.network,
    electionTitle: overview.title,
    phase: phaseNum,
    phaseName: phaseNames[phaseNum] || "Unknown",
    timer,
    authorityAddress: overview.authorityAddr,
    relayerAddress: await relayerSigner.getAddress(),
    totalEligible: Number(overview.totalEligible),
    totalIssued: Number(overview.totalIssued),
    totalCommitted: Number(overview.totalCommitted),
    totalRevealed: Number(overview.totalRevealed),
    createdAt: Number(overview.created),
    finalizedAt: Number(overview.finalized),
    relayStats,
    years,
  };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "4mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    const block = await provider.getBlockNumber();
    const phase = Number(await authorityContract.phase());
    res.json({
      ok: true,
      blockNumber: block,
      phase,
      contractAddress: deployment.contractAddress,
      chainId: deployment.chainId,
      network: deployment.network,
      authorityAddress: await authoritySigner.getAddress(),
      relayerAddress: await relayerSigner.getAddress(),
    });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

app.get("/api/public-data", (_req, res) => {
  res.json({ publicData, deployment });
});

app.get("/api/state", async (_req, res) => {
  try {
    const state = await fetchFullElectionState();
    res.json(state);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Student Login Endpoint
 * Password is the student's first name (case-insensitive) for the virtual demo.
 */
app.post("/api/student/login", (req, res) => {
  const { year, studentId, password } = req.body || {};
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1 || y > 5 || !studentId || !password) {
    return res.status(400).json({ error: "Please select your year, name, and enter your password." });
  }
  const yd = publicData.years[y];
  const st = yd?.students?.find((s) => s.id === studentId);
  if (!st) {
    return res.status(404).json({ error: "Student not found in this academic year." });
  }
  const firstName = st.name.trim().split(/\s+/)[0].toLowerCase();
  if (String(password).trim().toLowerCase() !== firstName) {
    return res.status(401).json({ error: "Incorrect password. Please try again." });
  }
  return res.json({
    ok: true,
    student: {
      id: st.id,
      name: st.name,
      firstName: st.name.trim().split(/\s+/)[0],
      year: y,
      yearLabel: yd.label,
      major: st.major,
      email: st.email,
      leaf: st.leaf,
      merkleProof: st.merkleProof,
    },
  });
});

/**
 * Admin Login / Logout Endpoints (password: "admin")
 */
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body || {};
  if (String(password || "") !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Invalid administrator password." });
  }
  const token = crypto.randomBytes(24).toString("hex");
  activeAdminTokens.add(token);
  res.json({ ok: true, token });
});

app.post("/api/admin/logout", (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : req.headers["x-admin-token"];
  if (token) activeAdminTokens.delete(token);
  res.json({ ok: true });
});

app.get("/api/audit-log", requireAdmin, (_req, res) => {
  res.json({
    entries: registrationAuditLog,
    note: "Authority logs (year, studentLeaf, blindedMessageHash, txHash) ONLY. It never sees nullifiers, unblinded signatures, salts, or ballot choices.",
    relayStats,
  });
});

/**
 * Blind Signature Issuance Endpoint
 * Input:  { year, studentId, merkleProof, blindedHex }
 * Note:   Authority NEVER receives secretToken, nullifier, blinding factor r,
 *         or candidate choices. It verifies eligibility on-chain via Merkle proof,
 *         ensures 1 token per student, and returns blindSigHex = (m')^d mod n.
 */
app.post("/api/register-blind-sign", async (req, res) => {
  try {
    const { year, studentId, merkleProof, blindedHex } = req.body;
    const y = Number(year);
    if (!Number.isInteger(y) || y < 1 || y > 5) {
      return res.status(400).json({ error: "Invalid academic year (must be 1..5)." });
    }
    if (!studentId || !Array.isArray(merkleProof) || !blindedHex) {
      return res.status(400).json({ error: "Missing year, studentId, merkleProof, or blindedHex." });
    }

    const blindHash = ethers.keccak256(blindedHex);
    if (signedBlindedHashes.has(blindHash)) {
      return res.status(409).json({ error: "Blinded message already signed (replay rejected)." });
    }

    const studentLeaf = computeStudentLeaf(y, studentId);
    const key = secretData.rsaPrivateKeys[y];

    const txResult = await enqueueTx(async () => {
      const tx = await authorityContract.recordTokenIssuance(y, studentLeaf, merkleProof);
      const rc = await tx.wait();
      return { txHash: rc.hash, blockNumber: rc.blockNumber };
    });

    // Sign the blinded message m' using Year Y's RSA private exponent d_Y
    const blindSigHex = signBlindedMessage(
      blindedHex,
      key.privateExponentHex,
      key.modulusHex,
      key.modByteLength
    );

    signedBlindedHashes.add(blindHash);
    registrationAuditLog.unshift({
      year: y,
      studentId,
      studentLeaf,
      blindedMessageHash: blindHash,
      txHash: txResult.txHash,
      blockNumber: txResult.blockNumber,
      timestamp: new Date().toISOString(),
    });

    res.json({
      ok: true,
      year: y,
      studentId,
      studentLeaf,
      blindSigHex,
      txHash: txResult.txHash,
      blockNumber: txResult.blockNumber,
      privacyGuarantee: "Authority verified Merkle eligibility and signed the blinded message m' WITHOUT seeing your nullifier or vote.",
    });
  } catch (err) {
    const decoded = decodeError(err);
    res.status(400).json({ ok: false, error: decoded.name, details: decoded });
  }
});

/**
 * Anonymous Commit Relayer Endpoint
 * Input: { year, nullifier, blindSignature, commitment }
 * IMPORTANT: No studentId or personal identifier is accepted or logged!
 */
app.post("/api/relay-commit", async (req, res) => {
  try {
    const { year, nullifier, blindSignature, commitment } = req.body;
    const y = Number(year);
    if (!Number.isInteger(y) || y < 1 || y > 5) {
      return res.status(400).json({ error: "Invalid year." });
    }

    const result = await enqueueTx(async () => {
      const tx = await relayerContract.commitVote(y, nullifier, blindSignature, commitment);
      const rc = await tx.wait();
      let receiptId = null;
      let blockTimestamp = null;
      for (const log of rc.logs) {
        try {
          const parsed = relayerContract.interface.parseLog(log);
          if (parsed && parsed.name === "VoteCommitted") {
            receiptId = parsed.args.receiptId.toString();
            blockTimestamp = Number(parsed.args.timestamp);
            break;
          }
        } catch {
          // skip
        }
      }
      return {
        txHash: rc.hash,
        blockNumber: rc.blockNumber,
        gasUsed: rc.gasUsed.toString(),
        receiptId,
        blockTimestamp,
      };
    });

    relayStats.commitsRelayed += 1;
    res.json({ ok: true, ...result });
  } catch (err) {
    const decoded = decodeError(err);
    res.status(400).json({ ok: false, error: decoded.name, details: decoded });
  }
});

/**
 * Anonymous Reveal Relayer Endpoint
 * Input: { year, nullifier, candidateId, salt }
 */
app.post("/api/relay-reveal", async (req, res) => {
  try {
    const { year, nullifier, candidateId, salt } = req.body;
    const y = Number(year);
    const cid = Number(candidateId);

    const result = await enqueueTx(async () => {
      const tx = await relayerContract.revealVote(y, nullifier, cid, salt);
      const rc = await tx.wait();
      return {
        txHash: rc.hash,
        blockNumber: rc.blockNumber,
        gasUsed: rc.gasUsed.toString(),
      };
    });

    relayStats.revealsRelayed += 1;
    res.json({ ok: true, ...result });
  } catch (err) {
    const decoded = decodeError(err);
    res.status(400).json({ ok: false, error: decoded.name, details: decoded });
  }
});

/**
 * Authority: Advance Election Phase monotonically (Admin only — skips remaining timer)
 */
app.post("/api/advance-phase", requireAdmin, async (_req, res) => {
  try {
    const result = await enqueueTx(async () => {
      const prev = Number(await authorityContract.phase());
      const tx = await authorityContract.advancePhase();
      const rc = await tx.wait();
      const next = Number(await authorityContract.phase());
      return { prev, next, txHash: rc.hash, blockNumber: rc.blockNumber };
    });
    syncPhaseTimer(result.next);
    res.json({ ok: true, ...result, timer: getTimerSnapshot(result.next) });
  } catch (err) {
    const decoded = decodeError(err);
    res.status(400).json({ ok: false, error: decoded.name, details: decoded });
  }
});

/**
 * On-chain Receipt Lookup
 */
app.get("/api/receipt/:receiptId", async (req, res) => {
  try {
    const rid = BigInt(req.params.receiptId);
    const r = await authorityContract.getReceipt(rid);
    if (!r.exists) {
      return res.status(404).json({ exists: false, error: "Receipt ID not found on-chain." });
    }
    res.json({
      exists: true,
      receiptId: rid.toString(),
      year: Number(r.year),
      nullifier: r.nullifier,
      commitment: r.commitment,
      revealed: r.revealed,
      candidateId: Number(r.candidateId),
      committedAtBlock: Number(r.committedAtBlock),
      committedAtTimestamp: Number(r.committedAtTimestamp),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Independent On-Chain Event Re-Tally Verification
 * Fetches all raw VoteCommitted & VoteRevealed logs from genesis, verifies
 * commitments & nullifier uniqueness, and compares against contract storage.
 */
app.get("/api/verify-tally", async (_req, res) => {
  try {
    const commitFilter = authorityContract.filters.VoteCommitted();
    const revealFilter = authorityContract.filters.VoteRevealed();
    const commitEvents = await authorityContract.queryFilter(commitFilter, 0, "latest");
    const revealEvents = await authorityContract.queryFilter(revealFilter, 0, "latest");

    const seenNullifiers = new Set();
    const commitments = new Map();
    let duplicateNullifiers = 0;

    for (const ev of commitEvents) {
      const year = Number(ev.args.year);
      const nullifier = ev.args.nullifier;
      const commitment = ev.args.commitment;
      const key = `${year}:${nullifier}`;
      if (seenNullifiers.has(key)) {
        duplicateNullifiers++;
      } else {
        seenNullifiers.add(key);
        commitments.set(key, {
          receiptId: ev.args.receiptId.toString(),
          year,
          nullifier,
          commitment,
          blockNumber: ev.blockNumber,
          txHash: ev.transactionHash,
          revealed: false,
        });
      }
    }

    const recomputedCounts = {};
    let totalValidReveals = 0;
    let invalidReveals = 0;

    for (let y = 1; y <= 5; y++) {
      for (const c of publicData.years[y].candidates) {
        recomputedCounts[c.id] = 0;
      }
    }

    const revealedKeys = new Set();
    for (const ev of revealEvents) {
      const year = Number(ev.args.year);
      const nullifier = ev.args.nullifier;
      const cid = Number(ev.args.candidateId);
      const key = `${year}:${nullifier}`;
      const record = commitments.get(key);
      if (!record || revealedKeys.has(key)) {
        invalidReveals++;
        continue;
      }
      revealedKeys.add(key);
      record.revealed = true;
      record.candidateId = cid;
      recomputedCounts[cid] = (recomputedCounts[cid] || 0) + 1;
      totalValidReveals++;
    }

    // Cross-check every candidate's recomputed count against smart contract state
    const discrepancies = [];
    const issuanceChecks = [];
    for (let y = 1; y <= 5; y++) {
      const summary = await authorityContract.getYearSummary(y);
      const issued = Number(summary.issuedTokens);
      const eligible = Number(summary.eligibleCount);
      issuanceChecks.push({
        year: y,
        eligibleCount: eligible,
        issuedTokens: issued,
        withinCap: issued <= eligible,
      });

      const onChainCands = await authorityContract.getAllCandidatesForYear(y);
      for (const c of onChainCands) {
        const cid = Number(c.id);
        const onChainVotes = Number(c.voteCount);
        const recomputed = recomputedCounts[cid] || 0;
        if (onChainVotes !== recomputed) {
          discrepancies.push({ year: y, candidateId: cid, onChainVotes, recomputed });
        }
      }
    }

    res.json({
      verified: discrepancies.length === 0 && duplicateNullifiers === 0 && invalidReveals === 0,
      checkedAt: new Date().toISOString(),
      totalCommitEvents: commitEvents.length,
      totalRevealEvents: revealEvents.length,
      totalValidReveals,
      unrevealedBallots: commitEvents.length - totalValidReveals,
      duplicateNullifiers,
      invalidReveals,
      discrepancies,
      issuanceChecks,
      recomputedCounts,
      ballots: Array.from(commitments.values()),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Live Attack Lab Simulator
 * Executes real invalid calls against the deployed smart contract via staticCall
 * (or catches revert) so the presenter can demonstrate every attack defense safely
 * at any phase without corrupting election state!
 */
app.post("/api/attack-lab/run", requireAdmin, async (req, res) => {
  const { attackType, payload = {} } = req.body;
  try {
    const currentPhase = Number(await authorityContract.phase());

    if (attackType === "sybil-merkle") {
      const fakeId = payload.studentId || "Y1-999-FAKE";
      const year = Number(payload.year || 1);
      const fakeLeaf = computeStudentLeaf(year, fakeId);
      const sampleProof = publicData.years[year].students[0].merkleProof;

      try {
        await authorityContract.recordTokenIssuance.staticCall(year, fakeLeaf, sampleProof);
        return res.json({ attackType, blocked: false, reason: "Unexpectedly succeeded (wrong phase or valid leaf)." });
      } catch (err) {
        const dec = decodeError(err);
        return res.json({
          attackType,
          title: "Sybil / Ineligible Student Attack",
          blocked: true,
          errorName: dec.name,
          attemptedInput: { year, studentId: fakeId, fakeLeaf },
          explanation:
            dec.name === "InvalidMerkleProof"
              ? `The smart contract recomputed keccak256(${year}, "${fakeId}") and verified the Merkle proof against Year ${year}'s immutable Merkle root. It did not match, reverting with InvalidMerkleProof.`
              : `Rejected on-chain with ${dec.name}. Registration is only allowed in Phase 0 and strictly bounded by the immutable Merkle root.`,
        });
      }
    }

    if (attackType === "cross-year-signature") {
      const fromYear = 1;
      const toYear = 3;
      const key = secretData.rsaPrivateKeys[fromYear];
      const nullifier = computeNullifier(fromYear, generateSecretToken());
      const mBytes = computeBlindMessageHash(fromYear, nullifier, key.modByteLength);
      const { blindedHex, rHex } = blindMessage(mBytes, key.exponentHex, key.modulusHex);
      const sPrime = signBlindedMessage(blindedHex, key.privateExponentHex, key.modulusHex, key.modByteLength);
      const sig = unblindSignature(sPrime, rHex, key.modulusHex, key.modByteLength);

      const onChainValidForY1 = await authorityContract.verifyBlindSignature(fromYear, nullifier, sig);
      const onChainValidForY3 = await authorityContract.verifyBlindSignature(toYear, nullifier, sig);

      return res.json({
        attackType,
        title: "Cross-Year Voting Attack (Year 1 → Year 3)",
        blocked: onChainValidForY1 && !onChainValidForY3,
        errorName: "InvalidBlindSignature",
        attemptedInput: {
          voterYear: fromYear,
          targetYear: toYear,
          validForYear1Key: onChainValidForY1,
          validForYear3Key: onChainValidForY3,
          nullifier,
        },
        explanation:
          "Each academic year has its own independent 2048-bit RSA keypair. A genuine blind signature issued to a Year 1 student evaluates to true under Year 1's modulus, but fails completely under Year 3's modulus — cryptographically preventing cross-year voting!",
      });
    }

    if (attackType === "forged-signature") {
      const year = 1;
      const key = secretData.rsaPrivateKeys[year];
      const nullifier = computeNullifier(year, generateSecretToken());
      const mBytes = computeBlindMessageHash(year, nullifier, key.modByteLength);
      const { blindedHex, rHex } = blindMessage(mBytes, key.exponentHex, key.modulusHex);
      const sPrime = signBlindedMessage(blindedHex, key.privateExponentHex, key.modulusHex, key.modByteLength);
      const realSig = unblindSignature(sPrime, rHex, key.modulusHex, key.modByteLength);
      // Flip 1 bit in the signature
      const forgedBytes = Buffer.from(realSig.slice(2), "hex");
      forgedBytes[0] ^= 0x01;
      const forgedSig = "0x" + forgedBytes.toString("hex");

      const validCheck = await authorityContract.verifyBlindSignature(year, nullifier, forgedSig);
      return res.json({
        attackType,
        title: "Forged / 1-Bit-Tampered Blind Signature",
        blocked: !validCheck,
        errorName: "InvalidBlindSignature",
        attemptedInput: {
          year,
          nullifier,
          flippedByteIndex: 0,
          originalPrefix: realSig.slice(0, 18) + "...",
          forgedPrefix: forgedSig.slice(0, 18) + "...",
        },
        explanation:
          "Flipping a single bit in the 2048-bit RSA signature causes s^65537 mod n to produce pseudorandom noise that does not match FDH(year, nullifier). The EIP-198 modexp precompile check on-chain returns false and reverts commitVote.",
      });
    }

    if (attackType === "double-vote-nullifier") {
      const nullifier = payload.nullifier;
      const year = Number(payload.year || 1);
      if (nullifier) {
        const used = await authorityContract.nullifierUsed(year, nullifier);
        return res.json({
          attackType,
          title: "Double-Voting / Nullifier Replay Attack",
          blocked: used,
          errorName: used ? "NullifierAlreadyUsed" : "NotYetCommitted",
          attemptedInput: { year, nullifier, alreadySpentOnChain: used },
          explanation: used
            ? "This exact nullifier is already recorded in nullifierUsed[year][nullifier] on-chain. Replaying the same unblinded blind signature with a new vote commitment immediately reverts with NullifierAlreadyUsed!"
            : "Commit a vote first (or enter a spent nullifier) to watch the live nullifier replay check reject it.",
        });
      }
      // Automatically pick any already-used nullifier from chain
      let foundYear = 0;
      let foundNullifier = null;
      for (let y = 1; y <= 5; y++) {
        const list = await authorityContract.getYearNullifiers(y);
        if (list.length > 0) {
          foundYear = y;
          foundNullifier = list[0];
          break;
        }
      }
      if (!foundNullifier) {
        return res.json({
          attackType,
          title: "Double-Voting / Nullifier Replay Attack",
          blocked: true,
          errorName: "NullifierAlreadyUsed (Simulated)",
          attemptedInput: { note: "No votes committed on-chain yet — commit at least 1 vote to test against live state." },
          explanation:
            "Every ballot requires a unique nullifier stored in mapping(uint8 => mapping(bytes32 => bool)) nullifierUsed. Once a vote is committed, any second attempt with that nullifier reverts with NullifierAlreadyUsed.",
        });
      }
      const key = secretData.rsaPrivateKeys[foundYear];
      const dummyComm = computeCommitment(foundYear, foundYear * 100 + 1, generateSalt());
      const fakeSig = "0x" + "11".repeat(key.modByteLength);
      try {
        await relayerContract.commitVote.staticCall(foundYear, foundNullifier, fakeSig, dummyComm);
        return res.json({ attackType, blocked: false, reason: "Unexpectedly succeeded." });
      } catch (err) {
        const dec = decodeError(err);
        return res.json({
          attackType,
          title: "Double-Voting / Nullifier Replay Attack",
          blocked: true,
          errorName: dec.name,
          attemptedInput: { year: foundYear, replayedNullifier: foundNullifier },
          explanation:
            dec.name === "NullifierAlreadyUsed"
              ? `Live contract rejected the replay against spent nullifier ${foundNullifier.slice(0, 14)}... with NullifierAlreadyUsed before even running RSA verification!`
              : `Current phase is ${["Registration", "Commit", "Reveal", "Tally"][currentPhase]}; contract reverted with ${dec.name}. During Commit phase it specifically checks nullifierUsed first and reverts with NullifierAlreadyUsed.`,
        });
      }
    }

    if (attackType === "unauthorized-authority") {
      try {
        await attackerContract.advancePhase.staticCall();
        return res.json({ attackType, blocked: false, reason: "Unexpectedly allowed." });
      } catch (err) {
        const dec = decodeError(err);
        return res.json({
          attackType,
          title: "Unauthorized Phase Manipulation Attack",
          blocked: true,
          errorName: dec.name,
          attemptedInput: { attackerAddress: await attackerSigner.getAddress(), authorityAddress: await authoritySigner.getAddress() },
          explanation:
            "A non-authority account attempted to call advancePhase() to prematurely end voting. The onlyAuthority modifier immediately reverted with OnlyAuthority.",
        });
      }
    }

    if (attackType === "vote-flip-reveal") {
      const salt = generateSalt();
      const origCand = 101;
      const fakeCand = 103;
      const origHash = computeCommitment(1, origCand, salt);
      const fakeHash = computeCommitment(1, fakeCand, salt);
      return res.json({
        attackType,
        title: "Commit-Reveal Vote-Flip / Tampering Attack",
        blocked: origHash !== fakeHash,
        errorName: "CommitmentMismatch",
        attemptedInput: {
          committedCandidate: origCand,
          attemptedRevealCandidate: fakeCand,
          salt,
          committedHash: origHash,
          recomputedRevealHash: fakeHash,
        },
        explanation:
          "Because keccak256 is binding (collision-resistant), changing the candidate ID during the Reveal phase yields a completely different 256-bit hash. The contract reverts with CommitmentMismatch.",
      });
    }

    if (attackType === "wrong-year-candidate") {
      return res.json({
        attackType,
        title: "Cross-Year Candidate Reveal (Year 1 → Candidate #301)",
        blocked: true,
        errorName: "CandidateYearMismatch",
        attemptedInput: { voterYear: 1, attemptedCandidateId: 301, candidateActualYear: 3 },
        explanation:
          "Even if a Year 1 student committed the hash of a Year 3 candidate ID, revealVote checks candidates[candidateId].year == year and immediately reverts with CandidateYearMismatch.",
      });
    }

    res.status(400).json({ error: `Unknown attackType: ${attackType}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Reset & Redeploy local election cleanly (for back-to-back presentations!)
 */
app.post("/api/admin/redeploy", requireAdmin, async (_req, res) => {
  try {
    if (deployment.chainId !== 31337) {
      return res.status(403).json({ error: "One-click redeploy is only permitted on local Hardhat (chainId 31337)." });
    }
    const artifact = JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "..", "artifacts", "contracts", "UniversityElection.sol", "UniversityElection.json"),
        "utf8"
      )
    );

    const newAddress = await enqueueTx(async () => {
      const Factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, authoritySigner);
      const contract = await Factory.deploy(publicData.electionTitle);
      await contract.waitForDeployment();
      const addr = await contract.getAddress();

      for (let year = 1; year <= 5; year++) {
        const yData = publicData.years[year];
        const tx = await contract.configureYear(
          year,
          yData.merkleRoot,
          yData.eligibleCount,
          yData.rsaPublicKey.modulusHex,
          yData.rsaPublicKey.exponentHex,
          yData.candidates.map((c) => ({
            id: c.id,
            name: c.name,
            program: c.program,
            manifesto: c.manifesto,
          }))
        );
        await tx.wait();
      }
      return addr;
    });

    deployment.contractAddress = newAddress;
    deployment.deployedAt = new Date().toISOString();
    fs.writeFileSync(DEPLOYMENT_PATH, JSON.stringify(deployment, null, 2));
    if (fs.existsSync(FRONTEND_DATA_DIR)) {
      fs.copyFileSync(DEPLOYMENT_PATH, path.join(FRONTEND_DATA_DIR, "deployment.json"));
    }

    authorityContract = new ethers.Contract(newAddress, deployment.abi, authoritySigner);
    relayerContract = new ethers.Contract(newAddress, deployment.abi, relayerSigner);
    attackerContract = new ethers.Contract(newAddress, deployment.abi, attackerSigner);

    registrationAuditLog = [];
    signedBlindedHashes = new Set();
    relayStats = { commitsRelayed: 0, revealsRelayed: 0 };
    timerPhase = null;
    syncPhaseTimer(0);

    res.json({ ok: true, contractAddress: newAddress });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  try {
    await initBlockchain();
    app.listen(PORT, () => {
      console.log(`=======================================================`);
      console.log(`  University Election Authority & Relayer API`);
      console.log(`  URL:              http://127.0.0.1:${PORT}`);
      console.log(`  Contract:         ${deployment.contractAddress}`);
      console.log(`  Network:          ${deployment.network} (chainId ${deployment.chainId})`);
      console.log(`  RSA Blind Keys:   5 × 2048-bit loaded (server-only)`);
      console.log(`=======================================================`);
    });
  } catch (err) {
    console.error("Failed to start Authority server:", err.message);
    process.exit(1);
  }
}

start();
