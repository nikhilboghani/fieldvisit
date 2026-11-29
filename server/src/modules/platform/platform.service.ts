import { database, transaction } from "../../db.js";
import { HttpError, type User } from "../../http.js";
import * as platform from "./platform.repository.js";

function requirePlatformAdmin(user: User) {
  if (!user.platform_admin)
    throw new HttpError(403, "Platform administrator access is required.");
}
export function organizations(user: User) {
  requirePlatformAdmin(user);
  return platform.listOrganizations(database());
}
export function organization(user: User, id: number) {
  requirePlatformAdmin(user);
  return transaction(async (db) => {
    const workspace = await platform.getOrganization(db, id);
    if (!workspace) throw new HttpError(404, "Workspace not found.");
    const usage = await platform.usage(db, id);
    const visits = await platform.visitStatuses(db, id);
    const members = await platform.members(db, id);
    const recent_visits = await platform.recentVisits(db, id);
    await platform.recordAccess(db, user.id, id);
    return { workspace, usage, visits, members, recent_visits };
  }, id);
}
