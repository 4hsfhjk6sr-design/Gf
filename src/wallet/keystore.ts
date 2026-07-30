import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Keypair } from "@solana/web3.js";

const SCRYPT_PARAMS = { N: 2 ** 16, r: 8, p: 1, keyLen: 32 } as const;
const ALGO = "aes-256-gcm";
const KEYSTORE_VERSION = 1;

interface KeystoreFile {
  version: number;
  publicKey: string;
  kdf: "scrypt";
  kdfParams: { N: number; r: number; p: number };
  salt: string; // base64
  iv: string; // base64
  authTag: string; // base64
  ciphertext: string; // base64
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  // Node's scryptSync defaults to a 32MiB memory cap, below what these
  // (deliberately strong) N/r/p params require (128 * N * r * p bytes).
  const requiredMem = 128 * SCRYPT_PARAMS.N * SCRYPT_PARAMS.r * SCRYPT_PARAMS.p;
  return scryptSync(passphrase, salt, SCRYPT_PARAMS.keyLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    maxmem: requiredMem * 2,
  });
}

export function keystoreExists(path: string): boolean {
  return existsSync(path);
}

export function createKeystore(path: string, passphrase: string, keypair: Keypair): void {
  if (existsSync(path)) {
    throw new Error(`Keystore already exists at ${path}. Refusing to overwrite.`);
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(keypair.secretKey), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const file: KeystoreFile = {
    version: KEYSTORE_VERSION,
    publicKey: keypair.publicKey.toBase58(),
    kdf: "scrypt",
    kdfParams: { N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p },
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };

  writeFileSync(path, JSON.stringify(file, null, 2), { mode: 0o600 });
}

export function loadKeystorePublicKey(path: string): string {
  const file: KeystoreFile = JSON.parse(readFileSync(path, "utf-8"));
  return file.publicKey;
}

export function unlockKeystore(path: string, passphrase: string): Keypair {
  const file: KeystoreFile = JSON.parse(readFileSync(path, "utf-8"));
  if (file.version !== KEYSTORE_VERSION) {
    throw new Error(`Unsupported keystore version: ${file.version}`);
  }
  const salt = Buffer.from(file.salt, "base64");
  const iv = Buffer.from(file.iv, "base64");
  const authTag = Buffer.from(file.authTag, "base64");
  const ciphertext = Buffer.from(file.ciphertext, "base64");
  const key = deriveKey(passphrase, salt);

  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(authTag);

  let secretKey: Buffer;
  try {
    secretKey = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Failed to unlock keystore: wrong passphrase or corrupted file.");
  }

  const keypair = Keypair.fromSecretKey(new Uint8Array(secretKey));
  secretKey.fill(0); // best-effort scrub of the decrypted buffer
  return keypair;
}
