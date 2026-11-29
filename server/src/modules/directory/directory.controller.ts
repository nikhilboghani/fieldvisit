import type { RequestHandler } from "express";
import type { EntityKind } from "@fieldvisit/contracts";
import { currentUser, int } from "../../http.js";
import { save } from "./directory.service.js";

export const create =
  (kind: EntityKind): RequestHandler =>
  async (req, res) => {
    res.status(201).json(await save(kind, req.body, currentUser(req)));
  };
export const update =
  (kind: EntityKind): RequestHandler =>
  async (req, res) => {
    res.json(
      await save(
        kind,
        req.body,
        currentUser(req),
        int(req.params.id, "Record"),
      ),
    );
  };
