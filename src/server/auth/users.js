import { query, queryOne } from "../db/pool.js";
import { createApiKey, regenerateApiKey } from "./apiKey.js";
import { generatePassword, hashPassword, verifyPassword } from "./password.js";

export async function findUserByEmail(email) {
  return queryOne(
    `SELECT id, email, name, password_hash, role, status FROM users WHERE email = ? LIMIT 1`,
    [email],
  );
}

export async function findUserById(id) {
  return queryOne(
    `SELECT id, email, name, password_hash, role, status FROM users WHERE id = ? LIMIT 1`,
    [id],
  );
}

export async function listUsers() {
  return query(
    `SELECT id, email, name, role, status, created_at FROM users ORDER BY created_at DESC`,
  );
}

export async function updateUserStatus(userId, status) {
  await query(`UPDATE users SET status = ? WHERE id = ?`, [status, userId]);
}

export async function createAccessRequest({ name, email, reason }) {
  const result = await query(
    `INSERT INTO access_requests (name, email, reason) VALUES (?, ?, ?)`,
    [name, email, reason ?? null],
  );

  return result.insertId;
}

export async function listAccessRequests(status = null) {
  if (status) {
    return query(
      `SELECT * FROM access_requests WHERE status = ? ORDER BY created_at DESC`,
      [status],
    );
  }

  return query(`SELECT * FROM access_requests ORDER BY created_at DESC`);
}

export async function getAccessRequest(id) {
  return queryOne(`SELECT * FROM access_requests WHERE id = ? LIMIT 1`, [id]);
}

export async function approveAccessRequest(requestId, adminId) {
  const request = await getAccessRequest(requestId);
  if (!request || request.status !== "pending") {
    throw new Error("Request not found or already reviewed");
  }

  const existingUser = await findUserByEmail(request.email);
  if (existingUser) {
    throw new Error("A user with this email already exists");
  }

  const plainPassword = generatePassword();
  const passwordHash = await hashPassword(plainPassword);
  const userResult = await query(
    `INSERT INTO users (email, name, password_hash, role, status)
     VALUES (?, ?, ?, 'user', 'active')`,
    [request.email, request.name, passwordHash],
  );

  const userId = userResult.insertId;
  const { apiKey } = await createApiKey(userId, "default");

  await query(
    `UPDATE access_requests
     SET status = 'approved', reviewed_at = CURRENT_TIMESTAMP, reviewed_by = ?
     WHERE id = ?`,
    [adminId, requestId],
  );

  return {
    userId,
    email: request.email,
    name: request.name,
    password: plainPassword,
    apiKey,
  };
}

export async function rejectAccessRequest(requestId, adminId, reviewNote = null) {
  await query(
    `UPDATE access_requests
     SET status = 'rejected', reviewed_at = CURRENT_TIMESTAMP, reviewed_by = ?, review_note = ?
     WHERE id = ? AND status = 'pending'`,
    [adminId, reviewNote, requestId],
  );
}

export async function authenticateUser(email, password) {
  const user = await findUserByEmail(email);
  if (!user || user.status !== "active") {
    return null;
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return null;
  }

  return user;
}

export { regenerateApiKey };
