import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { ArrowRight, HelpCircle, X } from "lucide-react";
import type { SessionUser } from "@fieldvisit/contracts";
import { hasSection } from "@fieldvisit/contracts/permissions";
import { canOpenPage, canOpenSetting, pagePaths, settingPaths } from "../app/navigation";

type Step = { title: string; description: string; path?: string; target?: string };
const action = ".page-title .primary";
const tab = ".settings-nav-link[aria-current]";
const assignments = pagePaths["my-visits"];

function walkthrough(user: SessionUser): Step[] {
  const steps: Step[] = [];
  function add(title: string, description: string, path: string, target?: string) {
    steps.push({ title, description, path, target });
  }
  if (user.role !== "technician") {
    if (canOpenSetting(user, "company"))
      add("Check your company details", "Start with the company name and time zone. The time zone determines when visits appear on the calendar.", settingPaths.company, tab);
    if (canOpenSetting(user, "branches"))
      add("Choose a branch", "Use your existing branch for your first visit. Each branch groups the customers and people who work together.", settingPaths.branches, tab);
    if (hasSection(user, "employees", "add"))
      add("Add a technician", "Select Add employee and choose the branch. To give someone access, enter their email, create a sign-in invitation and share the link.", pagePaths.employees, action);
    if (canOpenSetting(user, "team"))
      add("Invite your team", "Use Invite team member to add a manager or give an existing field employee access. Share the link with the person you invited.", settingPaths.team, ".settings-content .section-head .primary");
    if (hasSection(user, "customers", "add"))
      add("Add a customer and site", "Choose the technician’s branch in Add customer. Use Add location to enter one or more service addresses before saving.", pagePaths.customers, action);
    if (hasSection(user, "workflows", "add"))
      add("Define the work", "Create a visit type such as Site inspection. Add the checklist and decide whether photos or a signature are required.", pagePaths.workflows, action);
    if (canOpenPage(user, "visits")) {
      if (hasSection(user, "visits", "add") && canOpenPage(user, "customers") && canOpenPage(user, "employees") && canOpenPage(user, "workflows"))
        add("Schedule a visit", "Select New visit, choose the site, technician and visit type, then set the arrival time. The technician will see it in My visits.", pagePaths.visits, action);
      else add("Find a visit", "Search by customer or filter by date and status. Open a visit to see its details and activity.", pagePaths.visits);
      add("Check the schedule", "Use the calendar to see when visits are due. Open a booking to check the assignment.", pagePaths.calendar);
    }
  }
  if (canOpenPage(user, "my-visits")) {
    add("Find your assignment", "Choose the visit date or select All dates. Open an assignment to check the address and arrival instructions.", assignments, ".assignment-filters");
    add("Check in at the site", "Allow location access when you arrive. Check in and start work. If GPS can’t verify the site, record the reason for review.", assignments, ".assignment-card summary");
    add("Submit your work", "Answer the checklist, attach required evidence and record the customer’s acknowledgement. Check out and submit. Reopen the visit here if a correction is requested.", assignments, ".assignment-card summary");
  }
  if (user.role !== "technician") {
    if (hasSection(user, "visits", "review"))
      add("Review submitted work", "Select Needs review and open a submission. Check the answers, location and evidence before approving or requesting a correction.", pagePaths.visits + "?review=true", "[data-tour-review]");
    if (canOpenPage(user, "followups"))
      add("Track follow-ups", "Check who owns the next action and when it’s due. A linked return visit keeps the original visit history together.", pagePaths.followups);
    if (canOpenPage(user, "reports"))
      add("Read your reports", "Filter by date to compare completed visits with missed work and investigate exceptions.", pagePaths.reports);
  }
  if (!steps.length) add("Your account", "Manage your profile and sign-in settings here. Ask your workspace owner about access to other sections.", settingPaths.account);
  return steps;
}

export function ProductTour({ user }: { user: SessionUser }) {
  const key = `fieldvisit.product-tour.${user.org_id}.${user.id}`;
  return <Guide key={key} storageKey={key} steps={walkthrough(user)} />;
}

function Guide({ storageKey, steps }: { storageKey: string; steps: Step[] }) {
  const go = useNavigate();
  const location = useLocation();
  const origin = useRef(location);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(() => {
    try { return localStorage.getItem(storageKey) ? -1 : 0; }
    catch { return 0; }
  });
  const current = steps[index - 1];
  const open = index >= 0;
  const last = index >= steps.length;

  useLayoutEffect(() => {
    const card = dialog.current;
    if (!open || !card) return;
    card.showModal();
    return () => card.close();
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    dialog.current?.querySelector("h2")?.focus({ preventScroll: true });
    if (!current) return;
    const target = (current.target && document.querySelector(current.target)) || document.querySelector(".page-title h1");
    if (!target) return;
    target.classList.add("tour-focus");
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (target.getBoundingClientRect().bottom > (dialog.current?.getBoundingClientRect().top ?? innerHeight) - 12)
      target.scrollIntoView({ block: "start" });
    return () => target.classList.remove("tour-focus");
  }, [open, index, current?.target, location.key]);

  function move(next: number) {
    setIndex(next);
    const destination = steps[next - 1]?.path;
    if (destination) void go(destination, { replace: true });
    else if (index > 0) void go(origin.current, { replace: true, state: origin.current.state });
  }

  function close(finished = false) {
    try { localStorage.setItem(storageKey, finished ? "completed" : "skipped"); } catch { /* Storage may be disabled. */ }
    move(-1);
  }

  return <>
    <button className="guide-button" type="button" onClick={() => { origin.current = location; setIndex(0); }}>
      <HelpCircle size={17} aria-hidden="true" /> Guide
    </button>
    {open && createPortal(
      <dialog ref={dialog} className="tour-card" data-step={Boolean(current)} aria-labelledby="tour-title"
        aria-describedby="tour-description" onCancel={event => { event.preventDefault(); close(); }}>
        <div className="tour-card-top">
          <span>{current ? `Step ${index} of ${steps.length}` : "Getting started"}</span>
          <button className="icon-button" type="button" aria-label="Close guide" onClick={() => close()}><X size={18} /></button>
        </div>
        {current && <progress aria-label="Tour progress" value={index} max={steps.length} />}
        <h2 id="tour-title" tabIndex={-1}>{current?.title ?? "Welcome to FieldVisit"}</h2>
        <p id="tour-description">{current?.description ?? "Take a quick tour of the screens you’ll use for field work. You can skip now and reopen Guide anytime."}</p>
        <div className="tour-actions">
          <button className="link-button" type="button" onClick={() => close()}>Skip tour</button>
          {current && <button className="secondary" type="button" onClick={() => move(index - 1)}>Back</button>}
          <button className="primary" type="button" onClick={() => last ? close(true) : move(index + 1)}>
            {last ? "Finish" : current ? "Next" : "Start tour"} {!last && <ArrowRight size={16} />}
          </button>
        </div>
      </dialog>, document.body)}
  </>;
}
