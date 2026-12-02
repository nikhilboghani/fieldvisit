import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as visits from "./visits.service.js";
import { executeVisit, reviewSitePin } from "./execution.service.js";
import { visitQuery } from "./visit-list.js";

export const assignments: RequestHandler = async (req, res) => {
  const query = Object.keys(req.query).length ? visitQuery(req.query) : undefined;
  res.json(await visits.assignments(currentUser(req), query));
};
export const list: RequestHandler = async (req, res) => {
  res.json(await visits.list(currentUser(req), visitQuery(req.query)));
};
export const report: RequestHandler = async (req, res) => {
  res.json(await visits.report(currentUser(req)));
};
export const execute: RequestHandler = async (req, res) => {
  res.json(await executeVisit(currentUser(req), int(req.params.id, "Visit"), req.body));
};
export const detail: RequestHandler = async (req, res) => {
  res.json(await visits.detail(currentUser(req), int(req.params.id, "Visit")));
};
export const decideSitePin: RequestHandler = async (req, res) => {
  res.json(await reviewSitePin(currentUser(req), int(req.params.id, "Visit"), req.body));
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
