import { Router } from "express";
import * as visits from "./visits.controller.js";
import { fieldPhoto, photoBody, removePhoto, uploadPhoto, workspacePhoto } from "./photos.js";

export const visitRoutes = Router();
export const assignmentRoutes = Router();
assignmentRoutes.get("/assignments", visits.assignments);
assignmentRoutes.patch("/assignments/:id", visits.execute);
assignmentRoutes.post("/assignments/:id/photos", photoBody, uploadPhoto);
assignmentRoutes.get("/assignments/:id/photos/:photo", fieldPhoto);
assignmentRoutes.delete("/assignments/:id/photos/:photo", removePhoto);

visitRoutes.get("/visits/:id", visits.detail);
visitRoutes.get("/visits/:id/photos/:photo", workspacePhoto);
visitRoutes.get("/visits", visits.list);
visitRoutes.get("/reports/visits", visits.report);
visitRoutes.post("/visits", visits.schedule);
visitRoutes.patch("/visits/:id", visits.change);
visitRoutes.patch("/visits/:id/site-pin", visits.decideSitePin);
