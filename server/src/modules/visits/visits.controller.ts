import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as visits from "./visits.service.js";
import { executeVisit, reviewSitePin } from "./execution.service.js";
import * as rescheduling from "./rescheduling.js";
import * as scheduledReports from "./scheduled-reports.js";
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
export const reportExports: RequestHandler = async (req, res) => {
  res.json(await scheduledReports.list(currentUser(req)));
};
export const createReportSchedule: RequestHandler = async (req, res) => {
  res.status(201).json(await scheduledReports.createSchedule(currentUser(req), req.body));
};
export const cancelReportSchedule: RequestHandler = async (req, res) => {
  res.json(await scheduledReports.cancelSchedule(currentUser(req), int(req.params.id, "Report schedule")));
};
export const downloadReportExport: RequestHandler = async (req, res) => {
  res.type("text/csv").send(await scheduledReports.download(currentUser(req), int(req.params.id, "Report export")));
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
export const requestReschedule: RequestHandler = async (req, res) => {
  res.status(201).json(await rescheduling.requestReschedule(currentUser(req), int(req.params.id, "Visit"), req.body));
};
export const rescheduleRequests: RequestHandler = async (req, res) => {
  res.json(await rescheduling.listRescheduleRequests(currentUser(req)));
};
export const decideReschedule: RequestHandler = async (req, res) => {
  res.json(await rescheduling.decideReschedule(currentUser(req), int(req.params.id, "Reschedule request"), req.body));
};
  export const respondToSuggestion: RequestHandler = async (req, res) => {
    res.json(await rescheduling.respondToSuggestion(currentUser(req), int(req.params.id, "Visit"), int(req.params.request, "Reschedule request"), req.body));
  };
export const schedule: RequestHandler = async (req, res) => {
  res.status(201).json(await visits.schedule(currentUser(req), req.body));
};
export const bulkReassign: RequestHandler = async (req, res) => {
  res.json(await visits.bulkReassign(currentUser(req), req.body));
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
