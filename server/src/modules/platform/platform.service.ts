import { database, transaction } from "../../db.js";
import { HttpError, type User } from "../../http.js";
import * as platform from "./platform.repository.js";
import * as directory from "../directory/directory.repository.js";
import { followups } from "../workspace/workspace.repository.js";
import { loadVisitDetails } from "../visits/visits.service.js";
import { readPhoto } from "../visits/photos.js";

function requirePlatformAdmin(user: User) {
  if (!user.platform_admin)
    throw new HttpError(403, "Platform administrator access is required.");
}
export function organizations(user: User) {
  requirePlatformAdmin(user);
  return platform.listOrganizations(database());
}
export function organization(user: User, id: number, page: number) {
  requirePlatformAdmin(user);
  return transaction(async (db) => {
    const workspace = await platform.getOrganization(db, id);
    if (!workspace) throw new HttpError(404, "Workspace not found.");
    const usage = await platform.usage(db, id);
    const visits = await platform.visitStatuses(db, id);
    const members = await platform.members(db, id);
    const scope = { ...user, org_id: id, branch_id: null };
    const recent_visits = await platform.recentVisits(db, id, page);
    const records = {
      branches: await directory.list(db, "branches", scope),
      employees: await directory.list(db, "employees", scope),
      customers: await directory.list(db, "customers", scope),
      locations: await directory.list(db, "locations", scope),
      workflows: await directory.list(db, "workflows", scope),
      followups: await followups(db, scope),
    };
    await platform.recordAccess(db, user.id, id);
    return { workspace, usage, visits, members, recent_visits, records };
  }, id);
}
export function visit(user: User, orgId: number, visitId: number) {
  requirePlatformAdmin(user);
  return transaction(async (db) => {
    const scope = { ...user, org_id: orgId, branch_id: null };
    const result = await loadVisitDetails(db, scope, visitId);
    await platform.recordAccess(db, user.id, orgId);
    return result;
  }, orgId);
}
export function photo(user: User, orgId: number, visitId: number, photoId: number) {
  requirePlatformAdmin(user);
  return transaction(async (db) => {
    const result = await readPhoto(db, orgId, visitId, photoId);
    await platform.recordAccess(db, user.id, orgId);
    return result;
  }, orgId);
}
