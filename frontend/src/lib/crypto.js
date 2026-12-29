/**
 * Browser-side Cryptographic Primitives (ZERO secret leakage to server!)
 *
 * Uses native BigInt modular arithmetic + Web Crypto API CSPRNG + ethers v6.
 * Matches contracts/UniversityElection.sol and lib/crypto.js byte-for-byte.
 */
import { ethers } from "ethers";

export const BLIND_DOMAIN_TAG = ethers.keccak256(ethers.toUtf8Bytes("UNIV_EVOTE_BLIND_V1"));
export const NULLIFIER_DOMAIN = "UNIV_EVOTE_NULLIFIER_V1";

export function randomBytesHex(byteLen = 32) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return ethers.hexlify(arr);
}

export function modPow(base, exp, mod) {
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

export function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

export function modInv(a, m) {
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

export function bytesToBigInt(bytes) {
  const hex = ethers.hexlify(bytes).slice(2);
  return hex.length === 0 ? 0n : BigInt("0x" + hex);
}

export function bigIntToFixedBytes(n, byteLen) {
  let hex = n.toString(16);
  const targetLen = byteLen * 2;
  if (hex.length > targetLen) {
    throw new Error(`Integer exceeds ${byteLen} bytes`);
  }
  hex = hex.padStart(targetLen, "0");
  return ethers.getBytes("0x" + hex);
}

export function computeStudentLeaf(year, studentId) {
  return ethers.solidityPackedKeccak256(["uint8", "string"], [year, studentId]);
}

export function computeNullifier(year, secretTokenHex) {
  return ethers.solidityPackedKeccak256(
    ["string", "uint8", "bytes32"],
    [NULLIFIER_DOMAIN, year, secretTokenHex]
  );
}

export function computeBlindMessageHash(year, nullifier, modLen) {
  const out = new Uint8Array(modLen);
  out[0] = 0x00;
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
    const rand = bytesToBigInt(ethers.getBytes(randomBytesHex(modLen))) % n;
    if (rand > 1n && gcd(rand, n) === 1n) {
      return rand;
    }
  }
}

export function blindMessage(messageBytes, eHex, nHex) {
  const e = BigInt(eHex);
  const n = BigInt(nHex);
  const modLen = Math.ceil(n.toString(16).length / 2);
  const m = bytesToBigInt(messageBytes);
  const r = randomCoprime(n, modLen);
  const rPowE = modPow(r, e, n);
  const blinded = (m * rPowE) % n;
  return {
    blindedHex: ethers.hexlify(bigIntToFixedBytes(blinded, modLen)),
    rHex: ethers.hexlify(bigIntToFixedBytes(r, modLen)),
  };
}

export function unblindSignature(blindSigHex, rHex, nHex, modLen) {
  const sPrime = BigInt(blindSigHex);
  const r = BigInt(rHex);
  const n = BigInt(nHex);
  const rInv = modInv(r, n);
  const s = (sPrime * rInv) % n;
  return ethers.hexlify(bigIntToFixedBytes(s, modLen));
}

export function verifyRSABlindSignatureLocal(year, nullifier, sigHex, eHex, nHex) {
  const e = BigInt(eHex);
  const n = BigInt(nHex);
  const modLen = Math.ceil(n.toString(16).length / 2);
  const sigBytes = ethers.getBytes(sigHex);
  if (sigBytes.length !== modLen) return false;
  const s = bytesToBigInt(sigBytes);
  if (s <= 0n || s >= n) return false;
  const recovered = bigIntToFixedBytes(modPow(s, e, n), modLen);
  const expected = computeBlindMessageHash(year, nullifier, modLen);
  return ethers.hexlify(recovered) === ethers.hexlify(expected);
}

export function computeCommitment(year, candidateId, saltHex) {
  return ethers.solidityPackedKeccak256(
    ["uint8", "uint16", "bytes32"],
    [year, candidateId, saltHex]
  );
}

export function shortHash(h, left = 10, right = 6) {
  if (!h || h.length <= left + right + 3) return h || "";
  return `${h.slice(0, left)}...${h.slice(-right)}`;
}
