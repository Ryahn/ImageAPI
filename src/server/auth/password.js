import crypto from "node:crypto";
import bcrypt from "bcryptjs";

const SPECIAL = "!@#$%&*?-_=+";
const DIGITS = "23456789";
const UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DEFAULT_LENGTH = 20;

function pickRandom(charset, count, randomBytes) {
  const chars = [];

  for (let i = 0; i < count; i++) {
    const index = randomBytes[i] % charset.length;
    chars.push(charset[index]);
  }

  return chars;
}

function shuffle(values, randomBytes) {
  const result = [...values];

  for (let i = result.length - 1; i > 0; i--) {
    const j = randomBytes[i] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result.join("");
}

export function generatePassword(length = DEFAULT_LENGTH) {
  if (length < 12) {
    throw new Error("Password length must be at least 12 characters");
  }

  const alphaCount = length - 8;
  const randomBytes = crypto.randomBytes(length * 2);
  const parts = [
    ...pickRandom(SPECIAL, 4, randomBytes.subarray(0, 4)),
    ...pickRandom(DIGITS, 4, randomBytes.subarray(4, 8)),
    ...pickRandom(UPPER + LOWER, alphaCount, randomBytes.subarray(8, 8 + alphaCount)),
  ];

  return shuffle(parts, randomBytes.subarray(8 + alphaCount));
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}
