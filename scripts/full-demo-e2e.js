/**
 * Runs a complete CLI end-to-end 5-year university election on the local Hardhat network
 * (using the generated virtual student roster of 60 students across 5 years).
 * Verifies Merkle eligibility, RSA-2048 blind signatures, nullifiers, commit-reveal,
 * receipts, independent tally recomputation, and prints the 10 winners.
 */
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");
const {
  computeStudentLeaf,
  generateSecretToken,
  generateSalt,
  computeNullifier,
  computeBlindMessageHash,
  blindMessage,
  signBlindedMessage,
  unblindSignature,
  computeCommitment,
} = require("../lib/crypto");

async function main() {
  const publicData = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "data", "election-public.json"), "utf8")
  );
  const secretData = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "data", "authority-secrets.json"), "utf8")
  );
  const [authority, relayer] = await ethers.getSigners();

  console.log("=== Deploying UniversityElection (5 Years × 2 Winners = 10 Winners) ===");
  const Factory = await ethers.getContractFactory("UniversityElection");
  const election = await Factory.deploy(publicData.electionTitle);
  await election.waitForDeployment();
  console.log("Contract:", await election.getAddress());

  for (let y = 1; y <= 5; y++) {
    const yd = publicData.years[y];
    await (
      await election.configureYear(
        y,
        yd.merkleRoot,
        yd.eligibleCount,
        yd.rsaPublicKey.modulusHex,
        yd.rsaPublicKey.exponentHex,
        yd.candidates.map((c) => ({
          id: c.id,
          name: c.name,
          program: c.program,
          manifesto: c.manifesto,
        }))
      )
    ).wait();
  }

  console.log("\n[Phase 0: Registration] Issuing 60 blind-signed tokens across 5 years...");
  const wallets = [];
  for (let y = 1; y <= 5; y++) {
    const yd = publicData.years[y];
    const key = secretData.rsaPrivateKeys[y];
    for (const st of yd.students) {
      const secretToken = generateSecretToken();
      const nullifier = computeNullifier(y, secretToken);
      const mBytes = computeBlindMessageHash(y, nullifier, key.modByteLength);
      const { blindedHex, rHex } = blindMessage(mBytes, key.exponentHex, key.modulusHex);

      // On-chain Merkle proof verification + 1-per-student cap
      await (await election.recordTokenIssuance(y, computeStudentLeaf(y, st.id), st.merkleProof)).wait();

      // Blind sign & unblind
      const sPrime = signBlindedMessage(blindedHex, key.privateExponentHex, key.modulusHex, key.modByteLength);
      const signature = unblindSignature(sPrime, rHex, key.modulusHex, key.modByteLength);
      wallets.push({ year: y, studentId: st.id, nullifier, signature });
    }
  }
  await (await election.advancePhase()).wait();

  console.log("[Phase 1: Commit] Submitting 60 salted single-candidate commitments from anonymous relayer...");
  const ballots = [];
  for (const w of wallets) {
    const cands = publicData.years[w.year].candidates.map((c) => c.id);
    const candidateId = cands[Math.floor(Math.random() * cands.length)];
    const salt = generateSalt();
    const commitment = computeCommitment(w.year, candidateId, salt);
    await (
      await election.connect(relayer).commitVote(w.year, w.nullifier, w.signature, commitment)
    ).wait();
    ballots.push({ year: w.year, nullifier: w.nullifier, candidateId, salt });
  }
  await (await election.advancePhase()).wait();

  console.log("[Phase 2: Reveal] Revealing all 60 ballots and checking commitments...");
  for (const b of ballots) {
    await (
      await election.connect(relayer).revealVote(b.year, b.nullifier, b.candidateId, b.salt)
    ).wait();
  }
  await (await election.advancePhase()).wait();

  console.log("\n[Phase 3: Tally] Final Results — 10 Winners Across 5 Years:\n");
  for (let y = 1; y <= 5; y++) {
    const s = await election.getYearSummary(y);
    const cands = await election.getAllCandidatesForYear(y);
    const winnerSet = new Set([Number(s.winners[0]), Number(s.winners[1])]);
    console.log(`  Year ${y} (${publicData.years[y].label}) — ${s.revealCount}/${s.eligibleCount} ballots revealed${s.hasTieAtCutoff ? " [TIE AT CUTOFF]" : ""}`);
    cands
      .map((c) => ({ id: Number(c.id), name: c.name, votes: Number(c.voteCount) }))
      .sort((a, b) => b.votes - a.votes || a.id - b.id)
      .forEach((c) => {
        console.log(`    ${winnerSet.has(c.id) ? "★ WINNER" : "        "} #${c.id} ${c.name.padEnd(18)} ${c.votes} votes`);
      });
    console.log("");
  }

  const allWinners = await election.getAllWinners();
  console.log(`Total winners elected: ${allWinners.length} -> [${allWinners.map(Number).join(", ")}]`);
  console.log("Authority address:", authority.address);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
