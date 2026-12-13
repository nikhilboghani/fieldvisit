import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as workspace from "./workspace.service.js";
import { updatePermissions, updateSettings } from "./settings.service.js";
import * as subscriptions from "./subscription.service.js";

export const snapshot: RequestHandler = async (req, res) => {
  res.json(await workspace.snapshot(currentUser(req)));
};
export const invite: RequestHandler = async (req, res) => {
  res.status(201).json(await workspace.invite(currentUser(req), req.body));
};
export const renew: RequestHandler = async (req, res) => {
  res.json(
    await workspace.invite(currentUser(req), {}, int(req.params.id, "Account")),
  );
};
export const settings: RequestHandler = async (req, res) => {
  res.json(await updateSettings(currentUser(req), req.body));
};
export const billing: RequestHandler = async (req, res) => {
  res.json(await subscriptions.billing(currentUser(req)));
};
export const cancelBilling: RequestHandler = async (req, res) => {
  res.json(await subscriptions.requestCancellation(currentUser(req), req.body));
};
export const resumeBilling: RequestHandler = async (req, res) => {
  res.json(await subscriptions.resumeSubscription(currentUser(req)));
};
export const checkoutBilling: RequestHandler = async (req, res) => {
  res.json(await subscriptions.createCheckout(currentUser(req), req.body));
};
export const billingPortal: RequestHandler = async (req, res) => {
  res.json(await subscriptions.createBillingPortal(currentUser(req)));
};
export const dataRequests: RequestHandler = async (req, res) => {
  res.json(await workspace.listDataRequests(currentUser(req)));
};
export const preservationHolds: RequestHandler = async (req, res) => {
  res.json(await workspace.listPreservationHolds(currentUser(req)));
};
export const createPreservationHold: RequestHandler = async (req, res) => {
  res.status(201).json(await workspace.createPreservationHold(currentUser(req), req.body));
};
export const releasePreservationHold: RequestHandler = async (req, res) => {
  res.json(await workspace.releasePreservationHold(currentUser(req), int(req.params.id, "Preservation hold")));
};
export const createDataRequest: RequestHandler = async (req, res) => {
  res.status(201).json(await workspace.createDataRequest(currentUser(req), req.body));
};
export const cancelDataRequest: RequestHandler = async (req, res) => {
  res.json(await workspace.cancelDataRequest(currentUser(req), int(req.params.id, "Data request")));
};
export const scheduleDataDeletion: RequestHandler = async (req, res) => {
  res.json(await workspace.scheduleDataDeletion(currentUser(req), int(req.params.id, "Data request"), req.body));
};
export const executeDataDeletion: RequestHandler = async (req, res) => {
  res.json(await workspace.executeDataDeletion(currentUser(req), int(req.params.id, "Data request"), req.body));
};
export const exportWorkspace: RequestHandler = async (req, res) => {
  res.json(await workspace.exportWorkspace(currentUser(req)));
};
export const permissions: RequestHandler = async (req, res) => {
  res.json(await updatePermissions(currentUser(req), req.params.role, req.body));
};
export const changeMember: RequestHandler = async (req, res) => {
  res.json(
    await workspace.changeMember(
      currentUser(req),
      int(req.params.id, "Account"),
      req.body,
    ),
  );
};
export const createFollowup: RequestHandler = async (req, res) => {
  res
    .status(201)
    .json(await workspace.createFollowup(currentUser(req), req.body));
};
export const changeFollowup: RequestHandler = async (req, res) => {
  res.json(
    await workspace.changeFollowup(
      currentUser(req),
      int(req.params.id, "Follow-up"),
      req.body,
    ),
  );
};
