import { Router } from "express";
import * as visits from "./visits.controller.js";

export const visitRoutes = Router();
visitRoutes.get("/visits/:id", visits.detail);
visitRoutes.post("/visits", visits.schedule);
visitRoutes.patch("/visits/:id", visits.change);
