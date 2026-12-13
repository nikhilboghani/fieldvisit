import { Router } from "express";
import * as controller from "./directory.controller.js";
import { pinFromLink, searchAddress } from "./site-map.js";

export const directoryRoutes = Router();
directoryRoutes.get("/locations/pin-search", searchAddress);
directoryRoutes.get("/locations/pin-from-link", pinFromLink);
directoryRoutes.post("/customers/import", controller.customerImport);
directoryRoutes.get("/customers/imports", controller.customerImportHistory);
directoryRoutes.get("/employees/:id/history", controller.history);
for (const kind of [
  "branches",
  "employees",
  "customers",
  "locations",
  "workflows",
] as const) {
  directoryRoutes.post("/" + kind, controller.create(kind));
  directoryRoutes.patch("/" + kind + "/:id", controller.update(kind));
}
