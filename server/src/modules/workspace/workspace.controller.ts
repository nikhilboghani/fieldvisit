import type { RequestHandler } from "express";
import { currentUser, int } from "../../http.js";
import * as workspace from "./workspace.service.js";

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
  res.json(await workspace.settings(currentUser(req), req.body));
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
