import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as visits from "./visits.service.js";

export const detail: RequestHandler = async (req, res) => {
  res.json(await visits.detail(currentUser(req), int(req.params.id, "Visit")));
};
export const schedule: RequestHandler = async (req, res) => {
  res.status(201).json(await visits.schedule(currentUser(req), req.body));
};
export const change: RequestHandler = async (req, res) => {
  res.json(
    await visits.change(
      currentUser(req),
      int(req.params.id, "Visit"),
      req.body,
    ),
  );
};
