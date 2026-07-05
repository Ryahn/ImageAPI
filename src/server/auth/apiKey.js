import crypto from "node:crypto";
import { query, queryOne } from "../db/pool.js";

export function generateApiKey() {
  const bytes = crypto.randomBytes(32);
  return `img_${bytes.toString("base64url")}`;
}

export function hashApiKey(apiKey) {
  return crypto.createHash("sha256").update(apiKey).digest("hex");
}

export async function createApiKey(userId, label = null) {
  const apiKey = generateApiKey();
  const keyHash = hashApiKey(apiKey);

  const result = await query(
    `INSERT INTO api_keys (user_id, key_hash, label) VALUES (?, ?, ?)`,
    [userId, keyHash, label],
  );

  return {
    id: result.insertId,
    apiKey,
  };
}

export async function findUserByApiKey(apiKey) {
  const keyHash = hashApiKey(apiKey);

  return queryOne(
    `SELECT u.id, u.email, u.name, u.role, u.status, k.id AS key_id
     FROM api_keys k
     INNER JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = ? AND k.revoked_at IS NULL AND u.status = 'active'
     LIMIT 1`,
    [keyHash],
  );
}

export async function getActiveApiKeyForUser(userId) {
  return queryOne(
    `SELECT id, key_hash, label, created_at
     FROM api_keys
     WHERE user_id = ? AND revoked_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId],
  );
}

export async function revokeApiKey(keyId) {
  await query(
    `UPDATE api_keys SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL`,
    [keyId],
  );
}

export async function regenerateApiKey(userId, label = null) {
  await query(
    `UPDATE api_keys SET revoked_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND revoked_at IS NULL`,
    [userId],
  );

  return createApiKey(userId, label);
}

export async function listApiKeys() {
  return query(
    `SELECT k.id, k.label, k.created_at, k.revoked_at, u.id AS user_id, u.email, u.name
     FROM api_keys k
     INNER JOIN users u ON u.id = k.user_id
     ORDER BY k.created_at DESC`,
  );
}

export function maskApiKey(apiKey) {
  if (!apiKey || apiKey.length < 12) {
    return "********";
  }

  return `${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`;
}
