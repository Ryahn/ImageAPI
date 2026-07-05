import crypto from "node:crypto";

export function requireSession(request, reply) {
  if (!request.session.get("userId")) {
    reply.redirect("/login");
    return false;
  }

  return true;
}

export function requireAdmin(request, reply) {
  if (!requireSession(request, reply)) {
    return false;
  }

  if (request.session.get("role") !== "admin") {
    reply.code(403).send("Forbidden");
    return false;
  }

  return true;
}

export async function requireApiKey(request, reply) {
  const header = request.headers.authorization ?? "";
  let apiKey = request.headers["x-api-key"];

  if (!apiKey && header.startsWith("Bearer ")) {
    apiKey = header.slice(7).trim();
  }

  if (!apiKey) {
    reply.code(401).send({ error: "Missing API key" });
    return null;
  }

  const { findUserByApiKey } = await import("./apiKey.js");
  const user = await findUserByApiKey(apiKey);

  if (!user) {
    reply.code(401).send({ error: "Invalid or revoked API key" });
    return null;
  }

  request.apiUser = user;
  return user;
}

export function setSessionUser(session, user) {
  session.set("userId", user.id);
  session.set("role", user.role);
  session.set("email", user.email);
  session.set("name", user.name);
}

export function clearSession(session) {
  session.delete();
}

export function generateCsrfToken(session) {
  let token = session.get("csrfToken");
  if (!token) {
    token = crypto.randomUUID();
    session.set("csrfToken", token);
  }

  return token;
}

export function verifyCsrfToken(session, token) {
  return token && token === session.get("csrfToken");
}
