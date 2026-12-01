import { Router } from "express";
import * as controller from "./directory.controller.js";

export const directoryRoutes = Router();
directoryRoutes.post("/customers/import", controller.customerImport);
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
