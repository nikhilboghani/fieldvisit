import type { RequestHandler } from "express";
import type { EntityKind } from "@fieldvisit/contracts";
import { currentUser, int } from "../../http.js";
import { employeeHistory, save } from "./directory.service.js";
import { importCustomers, listCustomerImports } from "./customer-import.js";

export const customerImport: RequestHandler = async (req, res) => {
  const result = await importCustomers(currentUser(req), req.body);
  res.status(result.imported ? 201 : 200).json(result);
};
export const customerImportHistory: RequestHandler = async (req, res) => {
  res.json(await listCustomerImports(currentUser(req)));
};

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
export const history: RequestHandler = async (req, res) => {
  res.json(await employeeHistory(currentUser(req), int(req.params.id, "Employee")));
};
