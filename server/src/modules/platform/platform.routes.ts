import { Router } from "express";
import * as platform from "./platform.controller.js";

export const platformRoutes = Router();
platformRoutes.get("/platform/organizations", platform.organizations);
platformRoutes.get("/platform/metrics", platform.metrics);
platformRoutes.get("/platform/organizations/:id", platform.organization);
platformRoutes.patch("/platform/organizations/:id/subscription", platform.subscription);
platformRoutes.get("/platform/organizations/:id/visits/:visit", platform.visit);
platformRoutes.get("/platform/organizations/:id/visits/:visit/photos/:photo", platform.photo);
