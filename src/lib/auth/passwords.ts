import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

// Hand-wrapped rather than promisify()'d: the options overload is what carries
// the cost parameters, and promisify's types drop it.
const scrypt = (
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions,
) =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

/**
 * scrypt cost parameters. `N` must stay a power of two, and Node requires
 * `maxmem` to exceed roughly `128 * N * r`, so the two move together.
 */
const PARAMS = { N: 16384, r: 8, p: 1 } as const;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

const maxmem = (N: number, r: number) => 256 * N * r;

const derive = (
  password: string,
  salt: Buffer,
  N: number,
  r: number,
  p: number,
) =>
  scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, {
    N,
    r,
    p,
    maxmem: maxmem(N, r),
  });

/**
 * Hashes a password as `scrypt$N$r$p$salt$hash` (salt and hash base64). Cost
 * parameters travel with the hash so they can be raised later without
 * invalidating existing credentials.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const { N, r, p } = PARAMS;
  const key = await derive(password, salt, N, r, p);
  return [
    "scrypt",
    N,
    r,
    p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

/**
 * Constant-time verification against a stored `hashPassword` string. Returns
 * false rather than throwing on a malformed or unknown-algorithm hash.
 */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p))
    return false;
  if (N < 2 || (N & (N - 1)) !== 0 || r < 1 || p < 1) return false;
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(parts[4], "base64");
    expected = Buffer.from(parts[5], "base64");
  } catch {
    return false;
  }
  if (!salt.length || !expected.length) return false;
  let actual: Buffer;
  try {
    actual = await scrypt(password.normalize("NFKC"), salt, expected.length, {
      N,
      r,
      p,
      maxmem: maxmem(N, r),
    });
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * A real hash of an unguessable value, verified against when no account exists
 * so that sign-in timing does not reveal whether an email is registered.
 */
export const DUMMY_PASSWORD_HASH = [
  "scrypt",
  PARAMS.N,
  PARAMS.r,
  PARAMS.p,
  Buffer.alloc(SALT_LENGTH).toString("base64"),
  Buffer.alloc(KEY_LENGTH).toString("base64"),
].join("$");
