import { Router } from "express";
import * as workspace from "./workspace.controller.js";

export const workspaceRoutes = Router();
workspaceRoutes.get("/workspace", workspace.snapshot);
workspaceRoutes.patch("/organization", workspace.settings);
workspaceRoutes.patch("/organization/permissions/:role", workspace.permissions);
workspaceRoutes.post("/users", workspace.invite);
workspaceRoutes.post("/users/:id/invitation", workspace.renew);
workspaceRoutes.patch("/users/:id", workspace.changeMember);
workspaceRoutes.post("/followups", workspace.createFollowup);
workspaceRoutes.patch("/followups/:id", workspace.changeFollowup);
