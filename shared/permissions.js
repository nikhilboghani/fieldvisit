export const configurableRoles = ["manager", "viewer", "technician"];

const view = ["view"];
const maintain = ["view", "add", "edit"];
const dispatch = [...maintain, "cancel", "review"];
const customerAccess = [...maintain, "import"];
const followups = [...maintain, "cancel"];
const notifications = ["view", "markRead"];
const assignments = ["view", "edit", "delete"];

// Each role's available actions are also its defaults.
export const sections = {
  visits: { label: "Visits and calendar", owner: dispatch, manager: dispatch, viewer: view },
  customers: { label: "Customers and sites", owner: customerAccess, manager: customerAccess, viewer: view },
  employees: { label: "Employee directory", owner: maintain, manager: view, viewer: view },
  workflows: { label: "Visit types", owner: maintain, manager: view, viewer: view },
  followups: { label: "Follow-ups", owner: followups, manager: followups, viewer: view },
  reports: { label: "Reports", owner: view, manager: view, viewer: view },
  company: { label: "Company profile", owner: ["view", "edit"], manager: view, viewer: view },
  branches: { label: "Branches", owner: maintain, manager: view, viewer: view },
  notifications: { label: "In-app notifications", owner: notifications, manager: notifications, viewer: notifications, technician: notifications },
  assignments: { label: "Assigned field visits", owner: assignments, technician: assignments },
};

export const fields = {
  customerContact: { label: "Customer contact name", section: "customers", manager: 2, viewer: 1 },
  customerEmail: { label: "Customer email", section: "customers", manager: 2, viewer: 1 },
  customerPhone: { label: "Customer phone", section: "customers", manager: 2, viewer: 1 },
  siteContact: { label: "On-site contact name", section: "customers", manager: 2, viewer: 1, technician: 1 },
  sitePhone: { label: "On-site phone", section: "customers", manager: 2, viewer: 1, technician: 1 },
  siteGeofence: { label: "Site coordinates and radius", section: "customers", manager: 2, viewer: 1 },
  employeeEmail: { label: "Employee email", section: "employees", manager: 1, viewer: 1 },
  employeePhone: { label: "Employee phone", section: "employees", manager: 1, viewer: 1 },
  dispatchContact: { label: "Dispatch contact name", section: "branches", manager: 1, viewer: 1, technician: 1 },
  dispatchPhone: { label: "Dispatch phone", section: "branches", manager: 1, viewer: 1, technician: 1 },
  visitGps: { label: "Recorded check-in and checkout GPS", section: "visits", manager: 1, viewer: 1 },
  visitPhotos: { label: "Visit photo attachments", section: "visits", manager: 1, viewer: 1 },
  visitSignatures: { label: "Customer signature images", section: "visits", manager: 1, viewer: 1 },
};

export const permissionLabels = {
  view: "View", add: "Add", edit: "Edit", delete: "Delete", cancel: "Cancel",
  review: "Review", import: "Import", markRead: "Mark as read",
};

export function requiredAction(action) {
  if (action === "view") return undefined;
  if (action === "import") return "add";
  if (action === "delete") return "edit";
  return "view";
}

export function normalizeActions(allowed, stored) {
  if (Array.isArray(stored)) {
    if (!stored.includes("view")) return [];
    return allowed.filter((action) => {
      const required = requiredAction(action);
      return stored.includes(action) && (!required || stored.includes(required));
    });
  }
  if (stored === 1) return allowed.filter((action) => action === "view" || action === "markRead");
  return stored === undefined || stored === 2 ? [...allowed] : [];
}

function fieldActions(role, definition) {
  const level = role === "owner" ? (definition.section === "visits" ? 1 : 2) : definition[role] ?? 0;
  return level === 2 ? maintain : level === 1 ? view : [];
}

export function resolvePermissions(role, stored) {
  const configured = role !== "owner" && Object.hasOwn(stored ?? {}, role) ? stored[role] : undefined;
  return {
    sections: Object.fromEntries(Object.entries(sections).map(([key, definition]) =>
      [key, normalizeActions(definition[role] ?? [], configured?.sections?.[key])])),
    fields: Object.fromEntries(Object.entries(fields).map(([key, definition]) =>
      [key, normalizeActions(fieldActions(role, definition), configured?.fields?.[key])])),
  };
}

export function hasSection(user, section, action = "view") {
  return normalizeActions(sections[section][user.role] ?? [], user.permissions?.sections?.[section]).includes(action);
}

export function hasField(user, field, action = "view") {
  return hasSection(user, user.role === "technician" ? "assignments" : fields[field].section, action)
    && normalizeActions(fieldActions(user.role, fields[field]), user.permissions?.fields?.[field]).includes(action);
}
