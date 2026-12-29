// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title UniversityElection
 * @notice Verifiable, tamper-proof 5-year university election smart contract.
 *         - 5 academic years (Years 1-5), each electing 2 representatives (10 winners total).
 *         - Strict year isolation: voters in Year Y can only obtain Year Y blind tokens
 *           and vote for EXACTLY 1 candidate belonging to Year Y.
 *         - Eligibility: per-year Merkle root (OpenZeppelin MerkleProof).
 *         - Anonymity / Unlinkability: per-year 2048-bit RSA Full-Domain-Hash (FDH)
 *           blind signatures verified on-chain via EIP-198 modexp precompile (0x05).
 *         - Double-vote prevention: per-year nullifier set.
 *         - Privacy during voting: salted keccak256 commit-reveal scheme.
 *         - Verifiability: receipt IDs, inclusion proofs via events, and publicly
 *           recomputable tallies.
 */
contract UniversityElection {
    // -------------------------------------------------------------------------
    // Constants & Types
    // -------------------------------------------------------------------------

    uint8 public constant NUM_YEARS = 5;
    uint8 public constant WINNERS_PER_YEAR = 2;
    bytes32 public constant BLIND_DOMAIN_TAG = keccak256("UNIV_EVOTE_BLIND_V1");

    enum Phase {
        Registration,
        Commit,
        Reveal,
        Tally
    }

    struct Candidate {
        uint16 id;
        uint8 year;
        string name;
        string program;
        string manifesto;
        uint32 voteCount;
    }

    struct CandidateInput {
        uint16 id;
        string name;
        string program;
        string manifesto;
    }

    struct Ballot {
        bytes32 commitment;
        bool revealed;
        uint16 candidateId;
        uint256 committedAtBlock;
        uint256 committedAtTimestamp;
        uint256 receiptId;
    }

    struct ReceiptRef {
        uint8 year;
        bytes32 nullifier;
        bool exists;
    }

    struct YearConfig {
        bytes32 merkleRoot;
        bytes rsaModulus;
        bytes rsaExponent;
        uint32 eligibleCount;
        uint32 issuedTokens;
        uint32 commitCount;
        uint32 revealCount;
        uint16[2] winners;
        bool hasTieAtCutoff;
        bool configured;
    }

    struct YearSummary {
        uint8 year;
        bytes32 merkleRoot;
        uint32 eligibleCount;
        uint32 issuedTokens;
        uint32 commitCount;
        uint32 revealCount;
        uint16[2] winners;
        bool hasTieAtCutoff;
        uint16[] candidateIds;
    }

    // -------------------------------------------------------------------------
    // Custom Errors
    // -------------------------------------------------------------------------

    error OnlyAuthority();
    error InvalidPhase(Phase expected, Phase actual);
    error InvalidYear(uint8 year);
    error YearAlreadyConfigured(uint8 year);
    error YearNotConfigured(uint8 year);
    error InvalidMerkleProof();
    error TokenAlreadyIssued(bytes32 studentLeaf);
    error IssuanceCapReached(uint8 year);
    error NullifierAlreadyUsed(uint8 year, bytes32 nullifier);
    error InvalidBlindSignature();
    error EmptyCommitment();
    error BallotNotFound(uint8 year, bytes32 nullifier);
    error AlreadyRevealed(uint8 year, bytes32 nullifier);
    error CandidateYearMismatch(uint16 candidateId, uint8 expectedYear);
    error CommitmentMismatch();
    error CandidateAlreadyExists(uint16 candidateId);
    error InvalidRSAParameters();
    error CannotAdvanceFromTally();
    error AllYearsNotConfigured();

    // -------------------------------------------------------------------------
    // State Variables
    // -------------------------------------------------------------------------

    address public immutable authority;
    string public electionTitle;
    Phase public phase;
    uint256 public nextReceiptId = 1;
    uint256 public createdAt;
    uint256 public finalizedAt;

    mapping(uint8 => YearConfig) private yearConfigs;
    mapping(uint8 => uint16[]) private yearCandidateIds;
    mapping(uint16 => Candidate) public candidates;

    // Registration tracking: leaf = keccak256(abi.encodePacked(uint8(year), string(studentId)))
    // Tracks participation ONLY — never linked to unblinded nullifier or ballot choice.
    mapping(uint8 => mapping(bytes32 => bool)) public tokenIssuedToLeaf;

    // Anonymous voting tracking: keyed by (year, nullifier)
    mapping(uint8 => mapping(bytes32 => bool)) public nullifierUsed;
    mapping(uint8 => mapping(bytes32 => Ballot)) public ballots;
    mapping(uint8 => bytes32[]) private yearNullifiers;

    // Receipt lookup for individual verifiability
    mapping(uint256 => ReceiptRef) private receiptRefs;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event YearConfigured(
        uint8 indexed year,
        bytes32 merkleRoot,
        uint32 eligibleCount,
        bytes32 rsaModulusHash,
        uint256 candidateCount
    );

    event TokenIssued(
        uint8 indexed year,
        bytes32 indexed studentLeaf,
        uint32 issuedCount,
        uint32 eligibleCount
    );

    event PhaseAdvanced(Phase indexed previousPhase, Phase indexed newPhase, uint256 timestamp);

    event VoteCommitted(
        uint256 indexed receiptId,
        uint8 indexed year,
        bytes32 indexed nullifier,
        bytes32 commitment,
        uint256 blockNumber,
        uint256 timestamp
    );

    event VoteRevealed(
        uint8 indexed year,
        bytes32 indexed nullifier,
        uint16 candidateId,
        uint256 timestamp
    );

    event ElectionFinalized(
        uint16[10] winners,
        uint256 timestamp
    );

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------

    modifier onlyAuthority() {
        if (msg.sender != authority) revert OnlyAuthority();
        _;
    }

    modifier inPhase(Phase expected) {
        if (phase != expected) revert InvalidPhase(expected, phase);
        _;
    }

    modifier validYear(uint8 year) {
        if (year < 1 || year > NUM_YEARS) revert InvalidYear(year);
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(string memory _electionTitle) {
        authority = msg.sender;
        electionTitle = _electionTitle;
        phase = Phase.Registration;
        createdAt = block.timestamp;
    }

    // -------------------------------------------------------------------------
    // Phase 0: Setup & Registration
    // -------------------------------------------------------------------------

    /**
     * @notice One-time configuration for an academic year (1..5): Merkle root,
     *         RSA public key for blind signature verification, eligible voter cap,
     *         and candidate slate. Locked immediately once configured.
     */
    function configureYear(
        uint8 year,
        bytes32 merkleRoot,
        uint32 eligibleCount,
        bytes calldata rsaModulus,
        bytes calldata rsaExponent,
        CandidateInput[] calldata candidateList
    ) external onlyAuthority inPhase(Phase.Registration) validYear(year) {
        YearConfig storage cfg = yearConfigs[year];
        if (cfg.configured) revert YearAlreadyConfigured(year);
        if (rsaModulus.length < 128 || rsaExponent.length == 0) revert InvalidRSAParameters();
        require(candidateList.length >= WINNERS_PER_YEAR, "Need at least 2 candidates");
        require(merkleRoot != bytes32(0) && eligibleCount > 0, "Invalid eligibility params");

        cfg.merkleRoot = merkleRoot;
        cfg.rsaModulus = rsaModulus;
        cfg.rsaExponent = rsaExponent;
        cfg.eligibleCount = eligibleCount;
        cfg.configured = true;

        for (uint256 i = 0; i < candidateList.length; i++) {
            CandidateInput calldata c = candidateList[i];
            if (candidates[c.id].year != 0) revert CandidateAlreadyExists(c.id);
            candidates[c.id] = Candidate({
                id: c.id,
                year: year,
                name: c.name,
                program: c.program,
                manifesto: c.manifesto,
                voteCount: 0
            });
            yearCandidateIds[year].push(c.id);
        }

        emit YearConfigured(
            year,
            merkleRoot,
            eligibleCount,
            keccak256(rsaModulus),
            candidateList.length
        );
    }

    /**
     * @notice Records that an eligible student in `year` has received their one
     *         blind-signed anonymous voting token. The contract verifies the Merkle
     *         proof on-chain and strictly caps issuance at `eligibleCount`.
     *         Note: The blinded message itself is NEVER linked to the student leaf.
     */
    function recordTokenIssuance(
        uint8 year,
        bytes32 studentLeaf,
        bytes32[] calldata merkleProof
    ) external onlyAuthority inPhase(Phase.Registration) validYear(year) {
        YearConfig storage cfg = yearConfigs[year];
        if (!cfg.configured) revert YearNotConfigured(year);
        if (tokenIssuedToLeaf[year][studentLeaf]) revert TokenAlreadyIssued(studentLeaf);
        if (cfg.issuedTokens >= cfg.eligibleCount) revert IssuanceCapReached(year);

        bool valid = MerkleProof.verify(merkleProof, cfg.merkleRoot, studentLeaf);
        if (!valid) revert InvalidMerkleProof();

        tokenIssuedToLeaf[year][studentLeaf] = true;
        cfg.issuedTokens += 1;

        emit TokenIssued(year, studentLeaf, cfg.issuedTokens, cfg.eligibleCount);
    }

    /**
     * @notice Monotonically advances the election phase:
     *         Registration -> Commit -> Reveal -> Tally.
     *         Cannot rewind to an earlier phase.
     */
    function advancePhase() external onlyAuthority {
        Phase prev = phase;
        if (prev == Phase.Registration) {
            for (uint8 y = 1; y <= NUM_YEARS; y++) {
                if (!yearConfigs[y].configured) revert AllYearsNotConfigured();
            }
            phase = Phase.Commit;
        } else if (prev == Phase.Commit) {
            phase = Phase.Reveal;
        } else if (prev == Phase.Reveal) {
            phase = Phase.Tally;
            _finalizeTallies();
        } else {
            revert CannotAdvanceFromTally();
        }

        emit PhaseAdvanced(prev, phase, block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Phase 1: Anonymous Commit
    // -------------------------------------------------------------------------

    /**
     * @notice Submit a salted hash commitment for 1 candidate in Year `year`.
     *         Caller presents an unblinded RSA blind signature on FDH(year, nullifier).
     *         The authority CANNOT link this nullifier to any student identity.
     */
    function commitVote(
        uint8 year,
        bytes32 nullifier,
        bytes calldata blindSignature,
        bytes32 commitment
    ) external inPhase(Phase.Commit) validYear(year) returns (uint256 receiptId) {
        if (commitment == bytes32(0)) revert EmptyCommitment();
        if (nullifierUsed[year][nullifier]) revert NullifierAlreadyUsed(year, nullifier);
        if (!verifyBlindSignature(year, nullifier, blindSignature)) {
            revert InvalidBlindSignature();
        }

        nullifierUsed[year][nullifier] = true;
        receiptId = nextReceiptId++;

        ballots[year][nullifier] = Ballot({
            commitment: commitment,
            revealed: false,
            candidateId: 0,
            committedAtBlock: block.number,
            committedAtTimestamp: block.timestamp,
            receiptId: receiptId
        });

        yearNullifiers[year].push(nullifier);
        receiptRefs[receiptId] = ReceiptRef({
            year: year,
            nullifier: nullifier,
            exists: true
        });

        yearConfigs[year].commitCount += 1;

        emit VoteCommitted(
            receiptId,
            year,
            nullifier,
            commitment,
            block.number,
            block.timestamp
        );
    }

    // -------------------------------------------------------------------------
    // Phase 2: Reveal
    // -------------------------------------------------------------------------

    /**
     * @notice Reveal the single committed candidate and salt.
     *         Anyone holding the valid (candidateId, salt) tuple may reveal,
     *         allowing submission from a fresh burner address or relayer.
     */
    function revealVote(
        uint8 year,
        bytes32 nullifier,
        uint16 candidateId,
        bytes32 salt
    ) external inPhase(Phase.Reveal) validYear(year) {
        Ballot storage b = ballots[year][nullifier];
        if (b.commitment == bytes32(0)) revert BallotNotFound(year, nullifier);
        if (b.revealed) revert AlreadyRevealed(year, nullifier);
        if (candidates[candidateId].year != year) revert CandidateYearMismatch(candidateId, year);

        bytes32 expectedCommitment = keccak256(
            abi.encodePacked(year, candidateId, salt)
        );
        if (expectedCommitment != b.commitment) revert CommitmentMismatch();

        b.revealed = true;
        b.candidateId = candidateId;

        candidates[candidateId].voteCount += 1;
        yearConfigs[year].revealCount += 1;

        emit VoteRevealed(year, nullifier, candidateId, block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Phase 3: Tally & Winner Determination
    // -------------------------------------------------------------------------

    function _finalizeTallies() internal {
        uint16[10] memory allWinners;
        uint256 idx = 0;

        for (uint8 y = 1; y <= NUM_YEARS; y++) {
            uint16[] storage cids = yearCandidateIds[y];
            uint256 len = cids.length;

            // Find top 2 candidates (and check for a tie at the 2nd/3rd cutoff)
            uint16 firstId = 0;
            uint32 firstVotes = 0;
            uint16 secondId = 0;
            uint32 secondVotes = 0;
            uint32 thirdVotes = 0;

            for (uint256 i = 0; i < len; i++) {
                uint16 cid = cids[i];
                uint32 v = candidates[cid].voteCount;
                if (i == 0 || v > firstVotes || (v == firstVotes && cid < firstId)) {
                    thirdVotes = secondVotes;
                    secondId = firstId;
                    secondVotes = firstVotes;
                    firstId = cid;
                    firstVotes = v;
                } else if (i == 1 || v > secondVotes || (v == secondVotes && cid < secondId)) {
                    thirdVotes = secondVotes;
                    secondId = cid;
                    secondVotes = v;
                } else if (v > thirdVotes) {
                    thirdVotes = v;
                }
            }

            YearConfig storage cfg = yearConfigs[y];
            cfg.winners = [firstId, secondId];
            cfg.hasTieAtCutoff = (len > WINNERS_PER_YEAR && secondVotes == thirdVotes && secondVotes > 0);

            allWinners[idx++] = firstId;
            allWinners[idx++] = secondId;
        }

        finalizedAt = block.timestamp;
        emit ElectionFinalized(allWinners, finalizedAt);
    }

    // -------------------------------------------------------------------------
    // Cryptographic Helpers (Publicly Verifiable On-Chain)
    // -------------------------------------------------------------------------

    /**
     * @notice Computes the student Merkle leaf for eligibility verification.
     */
    function computeStudentLeaf(
        uint8 year,
        string calldata studentId
    ) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(year, studentId));
    }

    /**
     * @notice Publicly verifies if a studentId belongs to Year `year`'s Merkle root.
     */
    function verifyVoterEligibility(
        uint8 year,
        string calldata studentId,
        bytes32[] calldata proof
    ) external view validYear(year) returns (bool) {
        bytes32 leaf = keccak256(abi.encodePacked(year, studentId));
        return MerkleProof.verify(proof, yearConfigs[year].merkleRoot, leaf);
    }

    /**
     * @notice Computes the salted vote commitment hash for a single candidate choice.
     */
    function computeCommitment(
        uint8 year,
        uint16 candidateId,
        bytes32 salt
    ) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(year, candidateId, salt));
    }

    /**
     * @notice Deterministic Full-Domain Hash (FDH) mapping (year, nullifier) into
     *         an unsigned big-endian integer strictly less than any 2^((modLen*8)-1)
     *         RSA modulus (leading 0x00 byte guarantees value < n).
     */
    function computeBlindMessageHash(
        uint8 year,
        bytes32 nullifier,
        uint256 modLen
    ) public pure returns (bytes memory out) {
        out = new bytes(modLen);
        out[0] = 0x00;

        uint256 pos = 1;
        uint32 counter = 0;
        while (pos < modLen) {
            bytes32 chunk = sha256(
                abi.encodePacked(BLIND_DOMAIN_TAG, year, nullifier, counter)
            );
            for (uint256 i = 0; i < 32 && pos < modLen; i++) {
                out[pos++] = chunk[i];
            }
            counter++;
        }
    }

    /**
     * @notice Verifies an RSA FDH blind signature on-chain using the EIP-198
     *         modexp precompile at address(0x05): s^e mod n == FDH(year, nullifier).
     */
    function verifyBlindSignature(
        uint8 year,
        bytes32 nullifier,
        bytes calldata signature
    ) public view validYear(year) returns (bool) {
        YearConfig storage cfg = yearConfigs[year];
        if (!cfg.configured) return false;

        bytes memory mod = cfg.rsaModulus;
        bytes memory exp = cfg.rsaExponent;
        uint256 modLen = mod.length;

        if (signature.length != modLen) return false;
        // Enforce canonical representation: 0 < signature < modulus
        if (!_isLessThan(signature, mod)) return false;

        bytes memory recovered = _modExp(signature, exp, mod);
        bytes memory expected = computeBlindMessageHash(year, nullifier, modLen);

        return keccak256(recovered) == keccak256(expected);
    }

    function _isLessThan(bytes calldata a, bytes memory b) internal pure returns (bool) {
        uint256 len = b.length;
        for (uint256 i = 0; i < len; i++) {
            if (a[i] < b[i]) return true;
            if (a[i] > b[i]) return false;
        }
        return false; // equal -> not strictly less
    }

    function _modExp(
        bytes calldata base,
        bytes memory exp,
        bytes memory mod
    ) internal view returns (bytes memory result) {
        uint256 baseLen = base.length;
        uint256 expLen = exp.length;
        uint256 modLen = mod.length;

        bytes memory input = abi.encodePacked(
            uint256(baseLen),
            uint256(expLen),
            uint256(modLen),
            base,
            exp,
            mod
        );

        result = new bytes(modLen);
        assembly ("memory-safe") {
            let success := staticcall(
                gas(),
                0x05,
                add(input, 0x20),
                mload(input),
                add(result, 0x20),
                modLen
            )
            if iszero(success) {
                revert(0, 0)
            }
        }
    }

    // -------------------------------------------------------------------------
    // Public View Functions (Audit & UI)
    // -------------------------------------------------------------------------

    function getYearPublicKey(uint8 year)
        external
        view
        validYear(year)
        returns (bytes memory modulus, bytes memory exponent)
    {
        return (yearConfigs[year].rsaModulus, yearConfigs[year].rsaExponent);
    }

    function getYearSummary(uint8 year)
        external
        view
        validYear(year)
        returns (YearSummary memory)
    {
        YearConfig storage cfg = yearConfigs[year];
        return YearSummary({
            year: year,
            merkleRoot: cfg.merkleRoot,
            eligibleCount: cfg.eligibleCount,
            issuedTokens: cfg.issuedTokens,
            commitCount: cfg.commitCount,
            revealCount: cfg.revealCount,
            winners: cfg.winners,
            hasTieAtCutoff: cfg.hasTieAtCutoff,
            candidateIds: yearCandidateIds[year]
        });
    }

    function getAllCandidatesForYear(uint8 year)
        external
        view
        validYear(year)
        returns (Candidate[] memory list)
    {
        uint16[] storage cids = yearCandidateIds[year];
        list = new Candidate[](cids.length);
        for (uint256 i = 0; i < cids.length; i++) {
            list[i] = candidates[cids[i]];
        }
    }

    function getAllWinners() external view returns (uint16[10] memory winners) {
        uint256 idx = 0;
        for (uint8 y = 1; y <= NUM_YEARS; y++) {
            winners[idx++] = yearConfigs[y].winners[0];
            winners[idx++] = yearConfigs[y].winners[1];
        }
    }

    function getYearNullifiers(uint8 year)
        external
        view
        validYear(year)
        returns (bytes32[] memory)
    {
        return yearNullifiers[year];
    }

    function getReceipt(uint256 receiptId)
        external
        view
        returns (
            bool exists,
            uint8 year,
            bytes32 nullifier,
            bytes32 commitment,
            bool revealed,
            uint16 candidateId,
            uint256 committedAtBlock,
            uint256 committedAtTimestamp
        )
    {
        ReceiptRef storage ref = receiptRefs[receiptId];
        if (!ref.exists) {
            return (false, 0, bytes32(0), bytes32(0), false, 0, 0, 0);
        }
        Ballot storage b = ballots[ref.year][ref.nullifier];
        return (
            true,
            ref.year,
            ref.nullifier,
            b.commitment,
            b.revealed,
            b.candidateId,
            b.committedAtBlock,
            b.committedAtTimestamp
        );
    }

    function getElectionOverview()
        external
        view
        returns (
            string memory title,
            Phase currentPhase,
            address authorityAddr,
            uint256 totalEligible,
            uint256 totalIssued,
            uint256 totalCommitted,
            uint256 totalRevealed,
            uint256 created,
            uint256 finalized
        )
    {
        title = electionTitle;
        currentPhase = phase;
        authorityAddr = authority;
        created = createdAt;
        finalized = finalizedAt;
        for (uint8 y = 1; y <= NUM_YEARS; y++) {
            totalEligible += yearConfigs[y].eligibleCount;
            totalIssued += yearConfigs[y].issuedTokens;
            totalCommitted += yearConfigs[y].commitCount;
            totalRevealed += yearConfigs[y].revealCount;
        }
    }
}
