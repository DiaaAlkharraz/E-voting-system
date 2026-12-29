const crypto = require("crypto");
const { ethers } = require("ethers");
const { MerkleTree } = require("merkletreejs");
const keccak256 = require("keccak256");

const BLIND_DOMAIN_TAG = ethers.keccak256(ethers.toUtf8Bytes("UNIV_EVOTE_BLIND_V1"));
const NULLIFIER_DOMAIN = "UNIV_EVOTE_NULLIFIER_V1";

function modPow(base, exp, mod) {
  if (mod === 1n) return 0n;
  let result = 1n;
  base = ((base % mod) + mod) % mod;
  while (exp > 0n) {
    if (exp & 1n) {
      result = (result * base) % mod;
    }
    exp >>= 1n;
    base = (base * base) % mod;
  }
  return result;
}

function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

function modInv(a, m) {
  let m0 = m;
  let x0 = 0n;
  let x1 = 1n;
  a = ((a % m) + m) % m;
  if (m === 1n) return 0n;
  while (a > 1n) {
    const q = a / m;
    let t = m;
    m = a % m;
    a = t;
    t = x0;
    x0 = x1 - q * x0;
    x1 = t;
  }
  if (x1 < 0n) x1 += m0;
  return x1;
}

function bytesToBigInt(bytes) {
  const hex = ethers.hexlify(bytes).slice(2);
  return hex.length === 0 ? 0n : BigInt("0x" + hex);
}

function bigIntToFixedBytes(n, byteLen) {
  let hex = n.toString(16);
  const targetLen = byteLen * 2;
  if (hex.length > targetLen) {
    throw new Error(`Integer exceeds ${byteLen} bytes`);
  }
  hex = hex.padStart(targetLen, "0");
  return ethers.getBytes("0x" + hex);
}

function bigIntToMinHex(n) {
  let hex = n.toString(16);
  if (hex.length % 2 === 1) hex = "0" + hex;
  return "0x" + hex;
}

function computeStudentLeaf(year, studentId) {
  return ethers.solidityPackedKeccak256(["uint8", "string"], [year, studentId]);
}

function buildYearMerkleTree(year, studentIds) {
  const leaves = studentIds.map((id) =>
    Buffer.from(computeStudentLeaf(year, id).slice(2), "hex")
  );
  const tree = new MerkleTree(leaves, keccak256, { sortPairs: true });
  return {
    tree,
    root: tree.getHexRoot(),
    leaves: leaves.map((b) => "0x" + b.toString("hex")),
  };
}

function getMerkleProofForStudent(tree, year, studentId) {
  const leafHex = computeStudentLeaf(year, studentId);
  const leafBuf = Buffer.from(leafHex.slice(2), "hex");
  return {
    leaf: leafHex,
    proof: tree.getHexProof(leafBuf),
  };
}

function generateSecretToken() {
  return "0x" + crypto.randomBytes(32).toString("hex");
}

function generateSalt() {
  return "0x" + crypto.randomBytes(32).toString("hex");
}

function computeNullifier(year, secretTokenHex) {
  return ethers.solidityPackedKeccak256(
    ["string", "uint8", "bytes32"],
    [NULLIFIER_DOMAIN, year, secretTokenHex]
  );
}

function computeBlindMessageHash(year, nullifier, modLen) {
  const out = new Uint8Array(modLen);
  out[0] = 0x00; // Ensures value < 2^((modLen*8)-1) <= n
  let pos = 1;
  let counter = 0;
  while (pos < modLen) {
    const digestHex = ethers.solidityPackedSha256(
      ["bytes32", "uint8", "bytes32", "uint32"],
      [BLIND_DOMAIN_TAG, year, nullifier, counter]
    );
    const chunk = ethers.getBytes(digestHex);
    for (let i = 0; i < 32 && pos < modLen; i++) {
      out[pos++] = chunk[i];
    }
    counter++;
  }
  return out;
}

function randomCoprime(n, modLen) {
  while (true) {
    const rand = bytesToBigInt(crypto.randomBytes(modLen)) % n;
    if (rand > 1n && gcd(rand, n) === 1n) {
      return rand;
    }
  }
}

function blindMessage(messageBytes, eHex, nHex) {
  const e = BigInt(eHex);
  const n = BigInt(nHex);
  const modLen = Math.ceil((n.toString(16).length) / 2);
  const m = bytesToBigInt(messageBytes);
  const r = randomCoprime(n, modLen);
  const rPowE = modPow(r, e, n);
  const blinded = (m * rPowE) % n;
  return {
    blindedHex: ethers.hexlify(bigIntToFixedBytes(blinded, modLen)),
    rHex: ethers.hexlify(bigIntToFixedBytes(r, modLen)),
  };
}

function signBlindedMessage(blindedHex, dHex, nHex, modLen) {
  const blinded = BigInt(blindedHex);
  const d = BigInt(dHex);
  const n = BigInt(nHex);
  const sig = modPow(blinded, d, n);
  return ethers.hexlify(bigIntToFixedBytes(sig, modLen));
}

function unblindSignature(blindSigHex, rHex, nHex, modLen) {
  const sPrime = BigInt(blindSigHex);
  const r = BigInt(rHex);
  const n = BigInt(nHex);
  const rInv = modInv(r, n);
  const s = (sPrime * rInv) % n;
  return ethers.hexlify(bigIntToFixedBytes(s, modLen));
}

function verifyRSABlindSignatureLocal(year, nullifier, sigHex, eHex, nHex) {
  const e = BigInt(eHex);
  const n = BigInt(nHex);
  const modLen = Math.ceil((n.toString(16).length) / 2);
  const sigBytes = ethers.getBytes(sigHex);
  if (sigBytes.length !== modLen) return false;
  const s = bytesToBigInt(sigBytes);
  if (s <= 0n || s >= n) return false;
  const recovered = bigIntToFixedBytes(modPow(s, e, n), modLen);
  const expected = computeBlindMessageHash(year, nullifier, modLen);
  return ethers.hexlify(recovered) === ethers.hexlify(expected);
}

function computeCommitment(year, candidateId, saltHex) {
  return ethers.solidityPackedKeccak256(
    ["uint8", "uint16", "bytes32"],
    [year, candidateId, saltHex]
  );
}

function generateRSAKeyPair(modulusLength = 2048) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength,
    publicExponent: 65537,
  });
  const pubJwk = publicKey.export({ format: "jwk" });
  const privJwk = privateKey.export({ format: "jwk" });

  const b64uToHex = (s) => "0x" + Buffer.from(s, "base64url").toString("hex");
  const modBytes = Buffer.from(pubJwk.n, "base64url");
  const expBytes = Buffer.from(pubJwk.e, "base64url");

  return {
    modulusLength,
    modByteLength: modBytes.length,
    nHex: b64uToHex(pubJwk.n),
    eHex: b64uToHex(pubJwk.e),
    dHex: b64uToHex(privJwk.d),
    nMinHex: "0x" + modBytes.toString("hex"),
    eMinHex: "0x" + expBytes.toString("hex"),
  };
}

module.exports = {
  BLIND_DOMAIN_TAG,
  NULLIFIER_DOMAIN,
  modPow,
  gcd,
  modInv,
  bytesToBigInt,
  bigIntToFixedBytes,
  bigIntToMinHex,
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
};
