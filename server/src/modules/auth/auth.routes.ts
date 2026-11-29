import { Router } from "express";
import * as auth from "./auth.controller.js";

export const authRoutes = Router();
authRoutes.get("/session", auth.session);
authRoutes.post("/auth/google", auth.signIn("google"));
authRoutes.post("/auth/email", auth.signIn("email"));
authRoutes.post("/auth/logout", auth.logout);
authRoutes.post("/auth/logout-everywhere", auth.logoutEverywhere);
authRoutes.patch("/auth/profile", auth.profile);
