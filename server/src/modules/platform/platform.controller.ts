import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as platform from "./platform.service.js";

export const organizations: RequestHandler = async (req, res) => {
  res.json(await platform.organizations(currentUser(req)));
};
export const organization: RequestHandler = async (req, res) => {
  res.json(
    await platform.organization(
      currentUser(req),
      int(req.params.id, "Workspace"),
    ),
  );
};
