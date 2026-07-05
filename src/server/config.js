import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "../..");

export async function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");

  try {
    const raw = await readFile(envPath, "utf8");

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const separator = trimmed.indexOf("=");
      if (separator === -1) {
        continue;
      }

      const key = trimmed.slice(0, separator).trim();
      const value = trimmed.slice(separator + 1).trim();

      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

export function getConfig() {
  const mediaRoot = process.env.MEDIA_ROOT ?? path.join(ROOT_DIR, "media");

  return {
    port: Number(process.env.PORT ?? 3000),
    baseUrl: (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    sessionSecret: process.env.SESSION_SECRET ?? "dev-session-secret-change-me",
    altchaHmacSecret: process.env.ALTCHA_HMAC_SECRET ?? "dev-altcha-secret-change-me",
    mediaRoot: path.resolve(mediaRoot),
    database: {
      host: process.env.DATABASE_HOST ?? "localhost",
      port: Number(process.env.DATABASE_PORT ?? 3306),
      user: process.env.MARIADB_USER ?? "imageapi",
      password: process.env.MARIADB_PASSWORD ?? "imageapi_secret",
      database: process.env.MARIADB_DATABASE ?? "imageapi",
    },
    admin: {
      email: process.env.ADMIN_EMAIL ?? "admin@example.com",
      password: process.env.ADMIN_PASSWORD ?? "",
    },
    discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL?.trim() || null,
  };
}
