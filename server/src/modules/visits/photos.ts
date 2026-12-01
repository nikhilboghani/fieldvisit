import express, { type RequestHandler } from "express";
import { transaction, type Database } from "../../db.js";
import { choose, currentUser, HttpError, int, type User } from "../../http.js";
import { lockAssignedVisit, requireFieldAccess } from "./execution.service.js";
import * as visits from "./visits.repository.js";
import { hasField } from "@fieldvisit/contracts/permissions";
import { requireSection } from "../workspace/access.js";

const formats = ["image/jpeg", "image/png", "image/webp"] as const;
const maxBytes = 5 * 1024 * 1024;
export const photoBody = express.raw({ type: [...formats], limit: maxBytes, inflate: false });

function imageMime(body: unknown, contentType: string | false | null) {
  if (!Buffer.isBuffer(body))
    throw new HttpError(415, "Choose a JPEG, PNG, or WebP photo.");
  const jpeg = body.length > 4 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  const png = body.length >= 33 && body.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) && body.toString("ascii", 12, 16) === "IHDR";
  const webp = body.length >= 20 && body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP";
  const mime = jpeg ? formats[0] : png ? formats[1] : webp ? formats[2] : undefined;
  if (!mime || mime !== contentType) throw new HttpError(415, "The file does not match a supported photo format.");
  return { mime, content: new Uint8Array(body) };
}

export const uploadPhoto: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  requireFieldAccess(user, "edit");
  const id = int(req.params.id, "Visit");
  const source = choose(req.query.source ?? "gallery", ["camera", "gallery", "signature"], "Photo source");
  const upload = imageMime(req.body, req.is([...formats]));
  const signature = source === "signature";
  if (signature && upload.mime !== "image/png") throw new HttpError(415, "Use the signature pad to capture the signature.");
  const photo = await transaction(async (db) => {
    const visit = await lockAssignedVisit(db, user, id);
    if (visit.status !== "In progress" && !(visit.status === "Completed" && visit.review === "Correction requested"))
      throw new HttpError(409, "Photos can be added after check-in or when a correction is requested.");
    const where = { org_id: user.org_id, visit_id: id };
    const count = await db.visitPhoto.count({ where: { ...where, source: signature ? "signature" : { not: "signature" } } });
    if (count >= (signature ? 5 : 8)) throw new HttpError(409, signature ? "A visit can have up to five captured signatures." : "A visit can have up to eight photos.");
    const row = await db.visitPhoto.create({ data: { ...where, source, ...upload }, select: visits.photoMetadata });
    await visits.audit(db, user, id, signature ? "Customer signature captured" : "Visit photo added", `Attachment #${row.id}`);
    return visits.toPhoto(row);
  }, user.org_id);
  res.status(201).json(photo);
};

export const removePhoto: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  requireFieldAccess(user, "delete");
  const id = int(req.params.id, "Visit");
  const photo = int(req.params.photo, "Photo");
  await transaction(async (db) => {
    const visit = await lockAssignedVisit(db, user, id);
    if (visit.status !== "In progress" || visit.review)
      throw new HttpError(409, "Only photos on an unsubmitted visit can be removed.");
    const { count } = await db.visitPhoto.deleteMany({
      where: { org_id: user.org_id, visit_id: id, id: photo, source: { not: "signature" } },
    });
    if (!count) throw new HttpError(404, "Photo not found.");
    await visits.audit(db, user, id, "Visit photo removed", `Photo #${photo}`);
  }, user.org_id);
  res.json({ ok: true });
};

export async function readPhoto(db: Database, org_id: number, visit_id: number, id: number) {
  const photo = await db.visitPhoto.findFirst({ where: { org_id, visit_id, id }, select: { mime: true, content: true, source: true } });
  if (!photo) throw new HttpError(404, "Photo not found.");
  return photo;
}

export const fieldPhoto: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  requireFieldAccess(user);
  const id = int(req.params.id, "Visit");
  const photo = await transaction(async (db) => {
    const visit = await db.visit.findFirst({
      where: { id, org_id: user.org_id, employee: { status: "Active", account: { id: user.id, disabled_at: null } } },
      select: { id: true },
    });
    if (!visit) throw new HttpError(404, "Assigned visit not found.");
    return readPhoto(db, user.org_id, id, int(req.params.photo, "Photo"));
  }, user.org_id);
  res.type(photo.mime).send(Buffer.from(photo.content));
};

export const workspacePhoto: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  requireSection(user, "visits");
  const id = int(req.params.id, "Visit");
  const photo = await transaction(async (db) => {
    await visits.find(db, user, id);
    const item = await readPhoto(db, user.org_id, id, int(req.params.photo, "Photo"));
    if (!hasField(user, item.source === "signature" ? "visitSignatures" : "visitPhotos"))
      throw new HttpError(403, "Your role cannot view this attachment.");
    return item;
  }, user.org_id);
  res.type(photo.mime).send(Buffer.from(photo.content));
};
