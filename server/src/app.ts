import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { databaseReady } from "./database-readiness.js";
import { handleError, HttpError, requireUser, requireWorkspace } from "./http.js";
import { loadSession } from "./modules/auth/auth.controller.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { directoryRoutes } from "./modules/directory/directory.routes.js";
import { platformRoutes } from "./modules/platform/platform.routes.js";
import { assignmentRoutes, visitRoutes } from "./modules/visits/visits.routes.js";
import { notificationRoutes } from "./modules/visits/notifications.js";
import { workspaceRoutes } from "./modules/workspace/workspace.routes.js";
import { webhook as billingWebhook } from "./modules/platform/billing-webhook.js";

const webDist = fileURLToPath(new URL("../../web/dist/", import.meta.url));
const webIndex = fileURLToPath(
  new URL("../../web/dist/index.html", import.meta.url),
);

export function createApp() {
  const app = express();
  const api = express.Router();
  const appUrl = new URL(config.appOrigin);
  const allowedOrigins = new Set([appUrl.origin]);
  const localHosts = ["127.0.0.1", "localhost"];
  if (
    !config.secure &&
    appUrl.protocol === "http:" &&
    localHosts.includes(appUrl.hostname)
  ) {
    // Vite uses the same port when opened with either local hostname.
    for (const hostname of localHosts) {
      const localUrl = new URL(appUrl);
      localUrl.hostname = hostname;
      allowedOrigins.add(localUrl.origin);
    }
  }
  app.disable("x-powered-by");
  if (config.proxy) app.set("trust proxy", 1);
  app.use("/api", api);
  api.post("/billing/webhook", express.raw({ type: "application/json", limit: "1mb" }), billingWebhook);
  api.use(express.json({ limit: "100kb" }));
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    if (["POST", "PATCH", "DELETE"].includes(req.method)) {
      const origin = req.get("Origin");
      if (origin && !allowedOrigins.has(origin))
        throw new HttpError(403, "Invalid request origin.");
      if (
        !(req.method === "POST" && /^\/assignments\/\d+\/(photos|attachments)\/?$/.test(req.path)) &&
        (!req.is("application/json") || req.body === null || typeof req.body !== "object" || Array.isArray(req.body))
      )
        throw new HttpError(415, "Send a JSON object.");
    }
    next();
  });
  api.get("/health", (_req, res) => {
    res.json({ ok: true });
  });
  api.get("/ready", async (_req, res) => {
    const configured = Boolean(config.supabaseUrl && config.supabaseKey);
    const ready = configured && await databaseReady().catch(() => false);
    res.status(ready ? 200 : 503).json({ ok: ready });
  });
  api.use(loadSession, authRoutes);
  api.use(requireUser, assignmentRoutes, notificationRoutes);
  api.use(
    requireWorkspace,
    directoryRoutes,
    visitRoutes,
    workspaceRoutes,
    platformRoutes,
  );
  api.use((_req, res) => {
    res.status(404).json({ error: "Endpoint not found." });
  });
  if (existsSync(webIndex)) {
    app.use(express.static(webDist));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(webIndex);
    });
  }
  app.use(handleError);
  return app;
}
