import Fastify from "fastify";
import multipart from "@fastify/multipart";
import { getConfig } from "./config.js";
import { registerRoutes } from "./routes.js";

const config = getConfig();

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    redact: ["req.headers.authorization", "req.headers.x-api-key"]
  },
  bodyLimit: 6 * 1024 * 1024
});

await app.register(multipart, {
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 2,
    fields: 4,
    fieldSize: 512
  }
});

await registerRoutes(app);

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
