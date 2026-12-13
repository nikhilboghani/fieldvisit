import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as platform from "./platform.service.js";

export const organizations: RequestHandler = async (req, res) => {
  res.json(await platform.organizations(currentUser(req)));
};
export const metrics: RequestHandler = async (req, res) => {
  res.json(await platform.metrics(currentUser(req)));
};
export const organization: RequestHandler = async (req, res) => {
  res.json(
    await platform.organization(
      currentUser(req),
      int(req.params.id, "Workspace"),
      int(req.query.page ?? 1, "Page", 1, 100_000),
    ),
  );
};
export const visit: RequestHandler = async (req, res) => {
  res.json(await platform.visit(
    currentUser(req), int(req.params.id, "Workspace"), int(req.params.visit, "Visit"),
  ));
};
export const photo: RequestHandler = async (req, res) => {
  const result = await platform.photo(currentUser(req), int(req.params.id, "Workspace"), int(req.params.visit, "Visit"), int(req.params.photo, "Photo"));
  res.type(result.mime).send(Buffer.from(result.content));
};
export const subscription: RequestHandler = async (req, res) => {
  res.json(await platform.changeSubscription(currentUser(req), int(req.params.id, "Workspace"), req.body));
};
