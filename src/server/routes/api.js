export async function apiRoutes(fastify) {
  fastify.get(
    "/api/v1/image",
    {
      schema: {
        tags: ["Images"],
        querystring: {
          type: "object",
          required: ["category", "type"],
          properties: {
            category: { type: "string", enum: ["sfw", "nsfw", "furry"] },
            type: { type: "string" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              category: { type: "string" },
              type: { type: "string" },
              filename: { type: "string" },
              url: { type: "string" },
              contentType: { type: "string" },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const user = await fastify.requireApiKey(request, reply);
      if (!user) {
        return;
      }

      const category = fastify.normalizeCategory(request.query.category);
      const type = fastify.normalizeTypeParam(request.query.type);

      if (!category) {
        return reply.code(400).send({ error: "Invalid category" });
      }

      if (!type) {
        return reply.code(400).send({ error: "Invalid type parameter" });
      }

      const image = fastify.mediaCatalog.pickRandomImage(category, type);
      if (!image) {
        return reply.code(404).send({ error: "Type not found or has no images" });
      }

      return {
        ...image,
        url: `${fastify.config.baseUrl}/i/${category}/${type}/${image.filename}`,
      };
    },
  );

  fastify.get(
    "/api/v1/types",
    {
      schema: {
        tags: ["Images"],
        querystring: {
          type: "object",
          required: ["category"],
          properties: {
            category: { type: "string", enum: ["sfw", "nsfw", "furry"] },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              category: { type: "string" },
              types: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const user = await fastify.requireApiKey(request, reply);
      if (!user) {
        return;
      }

      const category = fastify.normalizeCategory(request.query.category);
      if (!category) {
        return reply.code(400).send({ error: "Invalid category" });
      }

      return {
        category,
        types: fastify.mediaCatalog.listTypes(category),
      };
    },
  );
}
