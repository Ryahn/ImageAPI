import { createReadStream } from "node:fs";
import path from "node:path";

export async function imageRoutes(fastify) {
  fastify.get("/i/*", { schema: { hide: true } }, async (request, reply) => {
    const wildcard = request.params["*"] ?? "";
    const segments = wildcard.split("/").filter(Boolean);

    if (segments.length < 3) {
      return reply.code(404).send({ error: "Not found" });
    }

    const category = segments[0];
    const filename = segments.at(-1);
    const type = segments.slice(1, -1).join("/");

    const normalizedCategory = fastify.normalizeCategory(category);
    const normalizedType = fastify.normalizeTypeParam(type);

    if (!normalizedCategory || !normalizedType) {
      return reply.code(404).send({ error: "Not found" });
    }

    const filePath = fastify.mediaCatalog.getImagePath(
      normalizedCategory,
      normalizedType,
      filename,
    );

    if (!filePath) {
      return reply.code(404).send({ error: "Not found" });
    }

    const ext = path.extname(filename).toLowerCase();
    let contentType = "application/octet-stream";
    if (ext === ".gif") contentType = "image/gif";
    else if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
    else if (ext === ".png") contentType = "image/png";
    else if (ext === ".webp") contentType = "image/webp";

    reply.header("Cache-Control", "public, max-age=86400");
    return reply.type(contentType).send(createReadStream(filePath));
  });
}
