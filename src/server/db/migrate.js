import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query, queryOne } from "./pool.js";
import { hashPassword, generatePassword } from "../auth/password.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const schema = await readFile(schemaPath, "utf8");
  const statements = schema
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await query(statement);
  }
}

export async function bootstrapAdmin(adminConfig) {
  const existing = await queryOne(
    "SELECT id FROM users WHERE role = 'admin' LIMIT 1",
  );

  if (existing) {
    return null;
  }

  let password = adminConfig.password;
  if (!password) {
    password = generatePassword();
    console.log(`Generated admin password: ${password}`);
  }

  const passwordHash = await hashPassword(password);

  await query(
    `INSERT INTO users (email, name, password_hash, role, status)
     VALUES (?, ?, ?, 'admin', 'active')`,
    [adminConfig.email, "Administrator", passwordHash],
  );

  return { email: adminConfig.email, password };
}
