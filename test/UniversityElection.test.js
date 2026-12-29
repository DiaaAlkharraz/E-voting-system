const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  computeStudentLeaf,
  buildYearMerkleTree,
  getMerkleProofForStudent,
  generateSecretToken,
  generateSalt,
  computeNullifier,
  computeBlindMessageHash,
  blindMessage,
  signBlindedMessage,
  unblindSignature,
  verifyRSABlindSignatureLocal,
  computeCommitment,
  generateRSAKeyPair,
} = require("../lib/crypto");

describe("UniversityElection (5 years, 2 winners each = 10 winners)", function () {
  this.timeout(120000);

  let election;
  let authority, relayer, voterA, voterB, attacker;
  let yearFixtures; // keyed 1..5

  beforeEach(async function () {
    [authority, relayer, voterA, voterB, attacker] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("UniversityElection");
    election = await Factory.deploy("Test University Election 2026-2027");
    await election.waitForDeployment();

    yearFixtures = {};
    for (let y = 1; y <= 5; y++) {
      const studentIds = [`Y${y}-001`, `Y${y}-002`, `Y${y}-003`, `Y${y}-004`, `Y${y}-005`];
      const { tree, root } = buildYearMerkleTree(y, studentIds);
      const rsa = generateRSAKeyPair(2048);

      const candidateIds = [y * 100 + 1, y * 100 + 2, y * 100 + 3, y * 100 + 4];
      const candidateList = candidateIds.map((id) => ({
        id,
        name: `Candidate ${id}`,
        program: `Year ${y} CS`,
        manifesto: `Manifesto for ${id}`,
      }));

      await election.configureYear(
        y,
        root,
        studentIds.length,
        rsa.nHex,
        rsa.eHex,
        candidateList
      );

      yearFixtures[y] = { studentIds, tree, root, rsa, candidateIds };
    }
  });

  function issueAnonymousToken(year, studentIndex = 0) {
    const fx = yearFixtures[year];
    const studentId = fx.studentIds[studentIndex];
    const { leaf, proof } = getMerkleProofForStudent(fx.tree, year, studentId);

    const secretToken = generateSecretToken();
    const nullifier = computeNullifier(year, secretToken);
    const mBytes = computeBlindMessageHash(year, nullifier, fx.rsa.modByteLength);
    const { blindedHex, rHex } = blindMessage(mBytes, fx.rsa.eHex, fx.rsa.nHex);

    // Authority signs blinded message without seeing nullifier
    const blindSigHex = signBlindedMessage(
      blindedHex,
      fx.rsa.dHex,
      fx.rsa.nHex,
      fx.rsa.modByteLength
    );

    // Student unblinds locally
    const signature = unblindSignature(
      blindSigHex,
      rHex,
      fx.rsa.nHex,
      fx.rsa.modByteLength
    );

    return { studentId, leaf, proof, secretToken, nullifier, signature };
  }

  it("matches FDH blind message hash byte-for-byte with Solidity", async function () {
    const nullifier = computeNullifier(1, generateSecretToken());
    const jsHash = ethers.hexlify(computeBlindMessageHash(1, nullifier, 256));
    const solHash = await election.computeBlindMessageHash(1, nullifier, 256);
    expect(solHash).to.equal(jsHash);
  });

  it("verifies Merkle eligibility proofs on-chain and rejects ineligible students", async function () {
    const fx = yearFixtures[2];
    const { proof } = getMerkleProofForStudent(fx.tree, 2, "Y2-001");
    expect(await election.verifyVoterEligibility(2, "Y2-001", proof)).to.equal(true);
    // Ineligible student ID
    expect(await election.verifyVoterEligibility(2, "Y2-999", proof)).to.equal(false);
    // Cross-year student ID
    expect(await election.verifyVoterEligibility(1, "Y2-001", proof)).to.equal(false);
  });

  it("verifies real 2048-bit RSA FDH blind signatures on-chain via EIP-198 modexp", async function () {
    const tok = issueAnonymousToken(3, 0);
    const fx = yearFixtures[3];
    expect(
      verifyRSABlindSignatureLocal(3, tok.nullifier, tok.signature, fx.rsa.eHex, fx.rsa.nHex)
    ).to.equal(true);
    expect(await election.verifyBlindSignature(3, tok.nullifier, tok.signature)).to.equal(true);
    // Wrong year key must fail
    expect(await election.verifyBlindSignature(1, tok.nullifier, tok.signature)).to.equal(false);
  });

  it("runs a complete 5-year election (1 vote per student) producing 10 winners with verified receipts", async function () {
    // Phase 0: Register 5 students per year
    const issuedTokens = {};
    for (let y = 1; y <= 5; y++) {
      issuedTokens[y] = [];
      for (let i = 0; i < 5; i++) {
        const tok = issueAnonymousToken(y, i);
        await election.recordTokenIssuance(y, tok.leaf, tok.proof);
        issuedTokens[y].push(tok);
      }
    }

    // Advance to Commit
    await election.advancePhase();
    expect(await election.phase()).to.equal(1);

    // Phase 1: Commit 1 candidate per student -> c0=3 votes, c1=2 votes, c2=0, c3=0
    const reveals = [];
    for (let y = 1; y <= 5; y++) {
      const c = yearFixtures[y].candidateIds;
      const picks = [c[0], c[0], c[0], c[1], c[1]];
      for (let i = 0; i < 5; i++) {
        const tok = issuedTokens[y][i];
        const salt = generateSalt();
        const candidateId = picks[i];
        const commitment = computeCommitment(y, candidateId, salt);
        const tx = await election.connect(relayer).commitVote(y, tok.nullifier, tok.signature, commitment);
        const rc = await tx.wait();
        const ev = rc.logs
          .map((l) => {
            try {
              return election.interface.parseLog(l);
            } catch {
              return null;
            }
          })
          .find((p) => p && p.name === "VoteCommitted");
        expect(ev).to.not.be.null;
        reveals.push({ y, nullifier: tok.nullifier, candidateId, salt, commitment, receiptId: ev.args.receiptId });
      }
    }

    // Advance to Reveal
    await election.advancePhase();
    expect(await election.phase()).to.equal(2);

    // Phase 2: Reveal votes
    for (const r of reveals) {
      await election.connect(voterB).revealVote(r.y, r.nullifier, r.candidateId, r.salt);
      const receipt = await election.getReceipt(r.receiptId);
      expect(receipt.exists).to.equal(true);
      expect(receipt.revealed).to.equal(true);
      expect(receipt.commitment).to.equal(r.commitment);
      expect(receipt.candidateId).to.equal(r.candidateId);
    }

    // Advance to Tally
    await election.advancePhase();
    expect(await election.phase()).to.equal(3);

    const winners = await election.getAllWinners();
    expect(winners.length).to.equal(10);
    for (let y = 1; y <= 5; y++) {
      const c = yearFixtures[y].candidateIds;
      const summary = await election.getYearSummary(y);
      expect(summary.winners[0]).to.equal(c[0]); // 3 votes
      expect(summary.winners[1]).to.equal(c[1]); // 2 votes
      expect(summary.hasTieAtCutoff).to.equal(false);
      expect(summary.eligibleCount).to.equal(5);
      expect(summary.issuedTokens).to.equal(5);
      expect(summary.commitCount).to.equal(5);
      expect(summary.revealCount).to.equal(5);
    }
  });

  it("blocks all major attack vectors (Sybil, double-vote, forgery, cross-year, tamper, phase)", async function () {
    const tokY1 = issueAnonymousToken(1, 0);
    const tokY2 = issueAnonymousToken(2, 0);

    // 1. Sybil / ineligible Merkle leaf
    const fakeLeaf = computeStudentLeaf(1, "Y1-FAKE");
    await expect(
      election.recordTokenIssuance(1, fakeLeaf, tokY1.proof)
    ).to.be.revertedWithCustomError(election, "InvalidMerkleProof");

    // 2. Non-authority cannot issue tokens or advance phase
    await expect(
      election.connect(attacker).recordTokenIssuance(1, tokY1.leaf, tokY1.proof)
    ).to.be.revertedWithCustomError(election, "OnlyAuthority");
    await expect(
      election.connect(attacker).advancePhase()
    ).to.be.revertedWithCustomError(election, "OnlyAuthority");

    // Register legitimately once, reject duplicate issuance
    await election.recordTokenIssuance(1, tokY1.leaf, tokY1.proof);
    await expect(
      election.recordTokenIssuance(1, tokY1.leaf, tokY1.proof)
    ).to.be.revertedWithCustomError(election, "TokenAlreadyIssued");
    await election.recordTokenIssuance(2, tokY2.leaf, tokY2.proof);

    // 3. Phase violation: cannot commit during Registration
    const salt1 = generateSalt();
    const comm1 = computeCommitment(1, 101, salt1);
    await expect(
      election.connect(voterA).commitVote(1, tokY1.nullifier, tokY1.signature, comm1)
    ).to.be.revertedWithCustomError(election, "InvalidPhase");

    await election.advancePhase(); // -> Commit

    // 4. Forged / tampered blind signature
    const badSig = ethers.hexlify(Buffer.from(tokY1.signature.slice(2), "hex").map((b, i) => (i === 0 ? b ^ 1 : b)));
    await expect(
      election.connect(voterA).commitVote(1, tokY1.nullifier, badSig, comm1)
    ).to.be.revertedWithCustomError(election, "InvalidBlindSignature");

    // 5. Cross-year token attack: Y1 blind signature used on Year 2 ballot
    const commY2 = computeCommitment(2, 201, salt1);
    await expect(
      election.connect(voterA).commitVote(2, tokY1.nullifier, tokY1.signature, commY2)
    ).to.be.revertedWithCustomError(election, "InvalidBlindSignature");

    // Valid commit for Year 1
    await election.connect(voterA).commitVote(1, tokY1.nullifier, tokY1.signature, comm1);

    // 6. Double-voting / nullifier replay attack
    const salt2 = generateSalt();
    const commDup = computeCommitment(1, 103, salt2);
    await expect(
      election.connect(attacker).commitVote(1, tokY1.nullifier, tokY1.signature, commDup)
    ).to.be.revertedWithCustomError(election, "NullifierAlreadyUsed");

    // Commit Year 2 with invalid cross-year candidate commitment (caught on reveal!)
    const crossYearComm = computeCommitment(2, 101, salt2);
    await election.connect(voterB).commitVote(2, tokY2.nullifier, tokY2.signature, crossYearComm);

    // 7. Phase violation: cannot reveal during Commit
    await expect(
      election.revealVote(1, tokY1.nullifier, 101, salt1)
    ).to.be.revertedWithCustomError(election, "InvalidPhase");

    await election.advancePhase(); // -> Reveal

    // 8. Vote-flip / commitment mismatch on reveal
    await expect(
      election.revealVote(1, tokY1.nullifier, 103, salt1)
    ).to.be.revertedWithCustomError(election, "CommitmentMismatch");

    // 9. Cross-year candidate reveal rejected
    await expect(
      election.revealVote(2, tokY2.nullifier, 101, salt2)
    ).to.be.revertedWithCustomError(election, "CandidateYearMismatch");

    // Valid reveal succeeds once, second reveal rejected
    await election.revealVote(1, tokY1.nullifier, 101, salt1);
    await expect(
      election.revealVote(1, tokY1.nullifier, 101, salt1)
    ).to.be.revertedWithCustomError(election, "AlreadyRevealed");

    await election.advancePhase(); // -> Tally

    // Cannot advance past Tally
    await expect(election.advancePhase()).to.be.revertedWithCustomError(
      election,
      "CannotAdvanceFromTally"
    );
  });

  it("flags a tie at the 2nd/3rd place cutoff transparently", async function () {
    const tokens = [];
    for (let i = 0; i < 4; i++) {
      const tok = issueAnonymousToken(1, i);
      await election.recordTokenIssuance(1, tok.leaf, tok.proof);
      tokens.push(tok);
    }
    await election.advancePhase(); // Commit

    // Votes: 101=2, 102=1, 103=1, 104=0 -> 2nd/3rd tie at 1!
    const picks = [101, 101, 102, 103];
    const salts = [];
    for (let i = 0; i < 4; i++) {
      const s = generateSalt();
      salts.push(s);
      const comm = computeCommitment(1, picks[i], s);
      await election.connect(relayer).commitVote(1, tokens[i].nullifier, tokens[i].signature, comm);
    }

    await election.advancePhase(); // Reveal
    for (let i = 0; i < 4; i++) {
      await election.revealVote(1, tokens[i].nullifier, picks[i], salts[i]);
    }

    await election.advancePhase(); // Tally
    const summary = await election.getYearSummary(1);
    expect(summary.winners[0]).to.equal(101);
    expect(summary.hasTieAtCutoff).to.equal(true);
  });
});
