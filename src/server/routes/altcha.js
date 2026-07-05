import { createAltchaChallenge } from "../auth/spam.js";

export async function altchaRoutes(fastify) {
  fastify.get("/altcha/challenge", async () => {
    return createAltchaChallenge(fastify.config.altchaHmacSecret);
  });
}
