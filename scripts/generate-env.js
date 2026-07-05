import crypto from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePassword } from "../src/server/auth/password.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const ENV_PATH = path.join(ROOT_DIR, ".env");
const EXAMPLE_PATH = path.join(ROOT_DIR, ".env.example");

const SECRET_KEYS = new Set([
  "SESSION_SECRET",
  "ALTCHA_HMAC_SECRET",
  "MARIADB_ROOT_PASSWORD",
  "MARIADB_PASSWORD",
  "ADMIN_PASSWORD",
]);

const PLACEHOLDER_PATTERN =
  /^(|change-me|dev-.*|rootsecret|imageapi_secret|AdminPass.*)$/i;

function parseEnv(content) {
  const entries = [];
  const map = new Map();

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      entries.push({ type: "raw", value: line });
      continue;
    }

    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      entries.push({ type: "raw", value: line });
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    entries.push({ type: "pair", key, value });
    map.set(key, value);
  }

  return { entries, map };
}

function serializeEnv(entries) {
  return `${entries
    .map((entry) => {
      if (entry.type === "raw") {
        return entry.value;
      }

      return `${entry.key}=${entry.value}`;
    })
    .join("\n")
    .replace(/\n?$/, "\n")}`;
}

function randomHex(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

function generateSecret(key) {
  switch (key) {
    case "SESSION_SECRET":
    case "ALTCHA_HMAC_SECRET":
      return randomHex(32);
    case "MARIADB_ROOT_PASSWORD":
      return generatePassword(24);
    case "MARIADB_PASSWORD":
    case "ADMIN_PASSWORD":
      return generatePassword(20);
    default:
      return randomHex(16);
  }
}

function shouldGenerate(key, value, force) {
  if (!SECRET_KEYS.has(key)) {
    return false;
  }

  if (force) {
    return true;
  }

  if (!value) {
    return true;
  }

  if (PLACEHOLDER_PATTERN.test(value)) {
    return true;
  }

  if (/change-me/i.test(value)) {
    return true;
  }

  return false;
}

async function loadSourceEnv() {
  try {
    return await readFile(ENV_PATH, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  return readFile(EXAMPLE_PATH, "utf8");
}

function parseArgs(argv) {
  return {
    force: argv.includes("--force"),
    stdout: argv.includes("--stdout"),
    help: argv.includes("--help") || argv.includes("-h"),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(`Usage: npm run generate:env [-- --force] [-- --stdout]

Generates passwords and secrets for .env using project rules.

Options:
  --force   Regenerate all secret values, even if already set
  --stdout  Print .env to stdout instead of writing .env

Secret keys:
  ${[...SECRET_KEYS].join(", ")}
`);
    return;
  }

  const source = await loadSourceEnv();
  const { entries, map } = parseEnv(source);
  const generated = {};

  for (const key of SECRET_KEYS) {
    const current = map.get(key) ?? "";
    if (shouldGenerate(key, current, options.force)) {
      generated[key] = generateSecret(key);
    }
  }

  const updatedEntries = entries.map((entry) => {
    if (entry.type !== "pair" || !(entry.key in generated)) {
      return entry;
    }

    return { ...entry, value: generated[entry.key] };
  });

  const existingKeys = new Set(
    updatedEntries.filter((entry) => entry.type === "pair").map((entry) => entry.key),
  );

  for (const [key, value] of Object.entries(generated)) {
    if (!existingKeys.has(key)) {
      updatedEntries.push({ type: "pair", key, value });
    }
  }

  const output = serializeEnv(updatedEntries);

  if (options.stdout) {
    process.stdout.write(output);
    return;
  }

  await writeFile(ENV_PATH, output, "utf8");

  console.log(`Wrote ${ENV_PATH}`);
  console.log("");
  console.log("Generated values (save these now):");
  for (const [key, value] of Object.entries(generated)) {
    console.log(`${key}=${value}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
