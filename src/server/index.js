import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import formbody from "@fastify/formbody";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import secureSession from "@fastify/secure-session";
import staticPlugin from "@fastify/static";
import swagger from "@fastify/swagger";
import view from "@fastify/view";
import Handlebars from "handlebars";
import { loadEnvFile, getConfig, ROOT_DIR } from "./config.js";
import { createPool } from "./db/pool.js";
import { bootstrapAdmin, runMigrations } from "./db/migrate.js";
import { createMediaCatalog } from "./media/catalog.js";
import { requireApiKey } from "./auth/middleware.js";
import { normalizeCategory, normalizeTypeParam } from "./auth/spam.js";
import { apiRoutes } from "./routes/api.js";
import { imageRoutes } from "./routes/images.js";
import { altchaRoutes } from "./routes/altcha.js";
import { pageRoutes } from "./routes/pages.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function waitForDatabase(pool, retries = 30) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch {
      if (attempt === retries) {
        throw new Error("Database not ready after retries");
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

export async function buildServer() {
  await loadEnvFile();
  const config = getConfig();

  const fastify = Fastify({ logger: true });
  fastify.decorate("config", config);

  const pool = createPool(config.database);
  await waitForDatabase(pool);
  await runMigrations();
  await bootstrapAdmin(config.admin);

  const mediaCatalog = createMediaCatalog(config.mediaRoot);
  await mediaCatalog.refresh();
  fastify.decorate("mediaCatalog", mediaCatalog);
  fastify.decorate("requireApiKey", requireApiKey);
  fastify.decorate("normalizeCategory", normalizeCategory);
  fastify.decorate("normalizeTypeParam", normalizeTypeParam);

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'", "https://cdn.jsdelivr.net"],
        workerSrc: ["'self'", "blob:"],
      },
    },
  });

  await fastify.register(rateLimit, {
    global: false,
  });

  const sessionKey = crypto.createHash("sha256").update(config.sessionSecret).digest();

  await fastify.register(secureSession, {
    key: sessionKey,
    cookie: {
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    },
  });

  await fastify.register(formbody);

  await fastify.register(staticPlugin, {
    root: path.join(ROOT_DIR, "public"),
    prefix: "/public/",
  });

  await fastify.register(view, {
    engine: {
      handlebars: Handlebars,
    },
    root: path.join(ROOT_DIR, "views"),
    layout: "layouts/main.hbs",
    options: {
      partials: {
        nav: "partials/nav.hbs",
      },
    },
  });

  Handlebars.registerHelper("eq", (a, b) => a === b);

  await fastify.register(swagger, {
    hideUntagged: true,
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Image API",
        description: "Random image API for sfw, nsfw, and furry categories",
        version: "1.0.0",
      },
      servers: [{ url: config.baseUrl }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
          },
          apiKeyHeader: {
            type: "apiKey",
            in: "header",
            name: "X-API-Key",
          },
        },
      },
      security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    },
  });

  fastify.get("/openapi.json", { schema: { hide: true } }, async (_request, reply) => {
    reply.header("Cross-Origin-Resource-Policy", "cross-origin");
    return fastify.swagger();
  });

  await fastify.register(apiRoutes);
  await fastify.register(imageRoutes);
  await fastify.register(altchaRoutes);
  await fastify.register(pageRoutes);

  return fastify;
}

async function main() {
  await loadEnvFile();
  const config = getConfig();
  const fastify = await buildServer();

  await fastify.listen({ port: config.port, host: "0.0.0.0" });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
