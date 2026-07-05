import rateLimit from "@fastify/rate-limit";
import {
  generateCsrfToken,
  verifyCsrfToken,
  requireSession,
  requireAdmin,
  setSessionUser,
  clearSession,
} from "../auth/middleware.js";
import {
  authenticateUser,
  createAccessRequest,
  listAccessRequests,
  approveAccessRequest,
  rejectAccessRequest,
  listUsers,
  updateUserStatus,
  findUserById,
} from "../auth/users.js";
import {
  getActiveApiKeyForUser,
  regenerateApiKey,
  revokeApiKey,
  listApiKeys,
} from "../auth/apiKey.js";
import { isHoneypotTripped, verifyAltchaPayload } from "../auth/spam.js";
import { notifyAccessRequest } from "../notifications/discord.js";

function render(request, _view, data = {}) {
  return {
    ...data,
    title: data.title ?? "Image API",
    csrfToken: generateCsrfToken(request.session),
    flash: request.flash ?? null,
    user: request.session.get("userId")
      ? {
          name: request.session.get("name"),
          email: request.session.get("email"),
          role: request.session.get("role"),
        }
      : null,
  };
}

function setFlash(session, message, type = "info") {
  session.set("flash", { message, type });
}

function consumeFlash(session) {
  const flash = session.get("flash");
  session.set("flash", null);
  return flash;
}

export async function pageRoutes(fastify) {
  fastify.addHook("onRequest", async (request) => {
    request.flash = consumeFlash(request.session);
  });

  fastify.get("/", async (request, reply) => {
    return reply.view("pages/home", render(request, "home", {
      title: "Image API",
      categories: fastify.mediaCatalog.getCategories(),
    }));
  });

  fastify.get("/docs", async (request, reply) => {
    return reply.view("pages/docs", render(request, "docs", {
      title: "API Docs",
      openapiUrl: "/openapi.json",
    }));
  });

  fastify.get("/request-access", async (request, reply) => {
    return reply.view("pages/request-access", render(request, "request-access", {
      title: "Request Access",
    }));
  });

  await fastify.register(async (scoped) => {
    await scoped.register(rateLimit, {
      max: 5,
      timeWindow: "15 minutes",
    });

    scoped.post("/request-access", async (request, reply) => {
      const { name, email, reason, website, altcha } = request.body ?? {};

      if (isHoneypotTripped(website)) {
        setFlash(request.session, "Your request has been submitted.", "success");
        return reply.redirect("/request-access");
      }

      const altchaValid = await verifyAltchaPayload(altcha, fastify.config.altchaHmacSecret);
      if (!altchaValid) {
        return reply.view("pages/request-access", render(request, "request-access", {
          title: "Request Access",
          error: "Captcha verification failed. Please try again.",
          form: { name, email, reason },
        }));
      }

      if (!name?.trim() || !email?.trim()) {
        return reply.view("pages/request-access", render(request, "request-access", {
          title: "Request Access",
          error: "Name and email are required.",
          form: { name, email, reason },
        }));
      }

      const requestId = await createAccessRequest({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        reason: reason?.trim() || null,
      });

      notifyAccessRequest(fastify.config.discordWebhookUrl, {
        id: requestId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        reason: reason?.trim() || null,
        adminUrl: `${fastify.config.baseUrl}/admin`,
      }).catch((error) => {
        fastify.log.warn({ err: error }, "Failed to send Discord access request notification");
      });

      setFlash(request.session, "Your request has been submitted. An admin will review it.", "success");
      return reply.redirect("/request-access");
    });
  });

  fastify.get("/login", async (request, reply) => {
    if (request.session.get("userId")) {
      const role = request.session.get("role");
      return reply.redirect(role === "admin" ? "/admin" : "/dashboard");
    }

    return reply.view("pages/login", render(request, "login", { title: "Login" }));
  });

  fastify.post("/login", async (request, reply) => {
    const { email, password, csrfToken } = request.body ?? {};

    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.view("pages/login", render(request, "login", {
        title: "Login",
        error: "Invalid form submission.",
      }));
    }

    const user = await authenticateUser(email?.trim()?.toLowerCase(), password);
    if (!user) {
      return reply.view("pages/login", render(request, "login", {
        title: "Login",
        error: "Invalid email or password.",
      }));
    }

    setSessionUser(request.session, user);
    return reply.redirect(user.role === "admin" ? "/admin" : "/dashboard");
  });

  fastify.post("/logout", async (request, reply) => {
    clearSession(request.session);
    return reply.redirect("/");
  });

  fastify.get("/dashboard", async (request, reply) => {
    if (!requireSession(request, reply)) {
      return;
    }

    if (request.session.get("role") === "admin") {
      return reply.redirect("/admin");
    }

    const userId = request.session.get("userId");
    const activeKey = await getActiveApiKeyForUser(userId);

    return reply.view("pages/dashboard", render(request, "dashboard", {
      title: "Dashboard",
      hasKey: Boolean(activeKey),
    }));
  });

  fastify.get("/admin", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const pendingRequests = await listAccessRequests("pending");
    const users = await listUsers();
    const keys = await listApiKeys();
    const credentials = request.session.get("oneTimeCredentials");

    return reply.view("pages/admin", render(request, "admin", {
      title: "Admin Panel",
      pendingRequests,
      users,
      keys,
      credentials,
    }));
  });

  fastify.post("/admin/requests/:id/approve", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const { csrfToken } = request.body ?? {};
    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.code(403).send("Forbidden");
    }

    try {
      const result = await approveAccessRequest(
        Number(request.params.id),
        request.session.get("userId"),
      );
      request.session.set("oneTimeCredentials", result);
      setFlash(request.session, `Approved access for ${result.email}`, "success");
    } catch (error) {
      setFlash(request.session, error.message, "error");
    }

    return reply.redirect("/admin");
  });

  fastify.post("/admin/requests/:id/reject", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const { csrfToken, reviewNote } = request.body ?? {};
    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.code(403).send("Forbidden");
    }

    await rejectAccessRequest(
      Number(request.params.id),
      request.session.get("userId"),
      reviewNote?.trim() || null,
    );
    setFlash(request.session, "Request rejected.", "info");
    return reply.redirect("/admin");
  });

  fastify.post("/admin/users/:id/status", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const { csrfToken, status } = request.body ?? {};
    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.code(403).send("Forbidden");
    }

    await updateUserStatus(Number(request.params.id), status);
    setFlash(request.session, "User status updated.", "success");
    return reply.redirect("/admin");
  });

  fastify.post("/admin/users/:id/regenerate-key", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const { csrfToken } = request.body ?? {};
    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.code(403).send("Forbidden");
    }

    const { apiKey } = await regenerateApiKey(Number(request.params.id));
    request.session.set("oneTimeCredentials", {
      email: (await findUserById(Number(request.params.id)))?.email,
      apiKey,
    });
    setFlash(request.session, "API key regenerated.", "success");
    return reply.redirect("/admin");
  });

  fastify.post("/admin/keys/:id/revoke", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    const { csrfToken } = request.body ?? {};
    if (!verifyCsrfToken(request.session, csrfToken)) {
      return reply.code(403).send("Forbidden");
    }

    await revokeApiKey(Number(request.params.id));
    setFlash(request.session, "API key revoked.", "success");
    return reply.redirect("/admin");
  });

  fastify.post("/admin/credentials/clear", async (request, reply) => {
    if (!requireAdmin(request, reply)) {
      return;
    }

    request.session.set("oneTimeCredentials", null);
    return reply.redirect("/admin");
  });
}
