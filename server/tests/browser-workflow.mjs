import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { chromium } from "playwright-core";

export async function verifyBrowserWorkflow({ createApp, config, ownerCookie, technicianCookie, reference, visitId }) {
  const server = http.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const originalOrigin = config.appOrigin;
  let browser;
  try {
    config.appOrigin = origin;
    server.on("request", createApp());
    config.appOrigin = originalOrigin;
    const executablePath = process.env.FIELDVISIT_BROWSER_EXECUTABLE;
    browser = await chromium.launch(executablePath ? { executablePath }
      : process.platform === "win32" ? { channel: "msedge" } : {});
    const errors = [];
    async function signedInPage(cookie, options) {
      const context = await browser.newContext(options);
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        return url.origin === origin ? route.continue() : route.abort();
      });
      const separator = cookie.indexOf("=");
      await context.addCookies([{
        name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: origin, httpOnly: true,
      }]);
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", message => {
        if (message.text().startsWith("FieldVisit encountered")) errors.push(message.text());
      });
      return { page, context };
    }

    const { page: owner } = await signedInPage(ownerCookie);
    await owner.goto(origin + "/dashboard");
    const tour = owner.locator("dialog.tour-card");
    await tour.waitFor();
    assert.equal(await tour.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
    await tour.getByText("Start tour").click();
    await owner.waitForURL(origin + "/settings/company");
    await owner.locator(".tour-focus").waitFor();
    await tour.getByText("Next").click();
    await owner.waitForURL(origin + "/settings/branches");
    await tour.getByText("Back").click();
    await owner.waitForURL(origin + "/settings/company");
    await tour.getByText("Skip tour").click();
    await owner.waitForURL(origin + "/dashboard");
    await owner.reload();
    await owner.getByRole("button", { name: "Guide", exact: true }).click();
    await tour.getByText("Start tour").click();
    const nextStep = tour.getByRole("button", { name: "Next", exact: true });
    for (let i = 0; i < 15 && await nextStep.isVisible(); i++) {
      await nextStep.click();
    }
    await owner.waitForURL(origin + "/reports");
    await tour.getByRole("button", { name: "Finish" }).click().catch(error => {
      assert.deepEqual(errors, []);
      throw error;
    });
    await owner.waitForURL(origin + "/dashboard");
    await owner.goto(origin + "/settings/company");
    async function checkGrid(grid, columns) {
      await grid.waitFor();
      const layout = await grid.evaluate(node => {
        const container = node.closest("dialog") ?? node;
        const bounds = node.getBoundingClientRect();
        return {
          columns: getComputedStyle(node).gridTemplateColumns.split(" ").length,
          overflow: container.scrollWidth - container.clientWidth,
          clipped: [...node.querySelectorAll(".form-field")].some(field => {
            const rect = field.getBoundingClientRect();
            return !rect.width || !rect.height || rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
          }),
        };
      });
      assert.equal(layout.columns, columns, grid.toString());
      assert.ok(layout.overflow <= 1, grid.toString() + " overflows");
      assert.equal(layout.clipped, false, grid.toString());
    }
    const profileGrid = owner.locator(".settings-profile-group:visible .form-grid");
    for (const [width, count] of [[1536, 4], [1024, 2], [390, 1]]) {
      await owner.setViewportSize({ width, height: 844 });
      await checkGrid(profileGrid, count);
      assert.deepEqual(await profileGrid.locator("input:visible").evaluateAll(inputs => inputs.map(input => input.name)),
        ["name", "legal_name", "industry", "timezone"]);
    }
    await owner.setViewportSize({ width: 1536, height: 844 });
    for (const [tab, count] of [["Contacts", 3], ["Address", 4], ["Registration", 2], ["Identity", 4]]) {
      await owner.getByRole("tab", { name: tab }).click();
      await checkGrid(profileGrid, count);
    }
    const privacy = owner.locator(".privacy-panel");
    await privacy.getByText("Evidence preservation holds", { exact: true }).click();
    await privacy.locator("summary.danger").click();
    for (const width of [1280, 390]) {
      await owner.setViewportSize({ width, height: 844 });
      assert.ok(await privacy.evaluate(panel => {
        const bounds = panel.getBoundingClientRect();
        const profile = document.querySelector(".settings-profile").getBoundingClientRect();
        return bounds.top - profile.bottom >= 12 &&
          panel.querySelector(".section-head").clientHeight < 200 &&
          [...panel.querySelectorAll("summary, .form-field, .form-actions button, a")].every(el => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.left >= bounds.left + 12 && rect.right <= bounds.right - 12;
          });
      }), "Privacy controls need consistent insets at " + width);
    }
    for (const path of ["/dashboard", "/customers", "/employees", "/visit-types", "/visits", "/calendar", "/follow-ups", "/reports", "/settings/company", "/settings/branches", "/settings/team-access", "/settings/account", "/settings/billing", "/settings/visit-policies", "/settings/roles-and-permissions"]) {
      await owner.goto(origin + path);
      await owner.locator(".page h1").first().waitFor();
      const overflow = await owner.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, path + " overflows mobile width by " + overflow);
    }
    await owner.setViewportSize({ width: 1280, height: 844 });
    for (const [path, count] of [["customers", 4], ["employees", 3], ["visit-types", 3]]) {
      await owner.goto(origin + "/" + path);
      await owner.locator(".page-title .primary").click();
      const grid = owner.locator("dialog[open] .modal-content > form");
      await checkGrid(grid, count);
      await owner.setViewportSize({ width: 390, height: 844 });
      await checkGrid(grid, 1);
      await owner.keyboard.press("Escape");
      await owner.setViewportSize({ width: 1280, height: 844 });
    }
    await owner.goto(origin + "/settings/billing");
    await owner.getByRole("button", { name: "Manage paid subscription", exact: true }).waitFor();
    assert.equal(await owner.getByRole("button", { name: "Continue to secure checkout" }).count(), 0);
    await owner.goto(origin + "/settings/visit-policies");
    await owner.getByRole("heading", { name: "Workspace defaults" }).waitFor();
    await owner.getByRole("combobox", { name: "Visit approval", exact: true }).click();
    await owner.getByRole("option", { name: "Manager reviews all visits" }).click();
    const settingsSaved = owner.waitForResponse((response) =>
      response.url() === origin + "/api/organization" && response.request().method() === "PATCH");
    await owner.getByRole("button", { name: "Save workspace defaults" }).click();
    assert.equal((await settingsSaved).status(), 200);
    await owner.getByText("Changes saved.", { exact: true }).waitFor();
    await owner.reload();
    await owner.getByText("Manager reviews all visits", { exact: true }).filter({ visible: true }).waitFor();

    await owner.goto(origin + "/visits");
    await owner.getByRole("button", { name: "New visit", exact: true }).click();
    const scheduler = owner.getByRole("dialog", { name: "Schedule a visit" });
    const additional = scheduler.getByRole("group", { name: "Additional employees (optional)" });
    await scheduler.getByRole("button", { name: "Add customer", exact: true }).click();
    const customerForm = owner.getByRole("dialog", { name: "Add customer", exact: true });
    await customerForm.locator('input[name="name"]').fill("Two site company");
    for (const [i, name] of ["West office", "Temporary", "East office"].entries()) {
      await customerForm.getByRole("button", { name: i ? "Add another location" : "Add location" }).click();
      await customerForm.locator(`[name="locations.${i}.name"]`).fill(name);
      await customerForm.locator(`[name="locations.${i}.address"]`).fill(name + " Road");
    }
    await customerForm.getByRole("button", { name: "Remove location 2" }).click();
    assert.equal(await customerForm.locator('[name="locations.1.name"]').inputValue(), "East office");
    assert.equal(await customerForm.locator('[name="locations.1.address"]').inputValue(), "East office Road");
    await owner.setViewportSize({ width: 390, height: 844 });
    assert.ok(await customerForm.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth + 1));
    await customerForm.getByRole("button", { name: "Save customer" }).click();
    await customerForm.waitFor({ state: "hidden" });
    const sitePicker = scheduler.getByRole("combobox", { name: "Location", exact: true });
    assert.match(await sitePicker.innerText(), /West office/);
    await sitePicker.click();
    await scheduler.getByRole("option", { name: "East office" }).click();
    for (const [width, columns] of [[390, 1], [800, 2], [1280, 4]]) {
      await owner.setViewportSize({ width, height: 844 });
      await checkGrid(scheduler.locator("form"), columns);
      assert.ok(await additional.isVisible());
      assert.ok(await scheduler.getByLabel("Work order or ticket reference (optional)").isVisible());
    }
    for (const [label, option] of [
      ["Customer", /^Factory/], ["Location", /^Main office$/],
      ["Assigned employee", /^Browser Technician$/], ["Visit type", /^Workspace default timing$/],
    ]) {
      await scheduler.getByRole("combobox", { name: label, exact: true }).click();
      await scheduler.getByRole("option", { name: option }).click();
    }
    assert.ok(await additional.isVisible());
    await scheduler.getByLabel(/^Arrival time/).fill("2027-04-05T03:00");
    await scheduler.getByRole("checkbox", { name: "Repeat this visit" }).check();
    await scheduler.getByLabel("Total visits (including the first)").fill("2");
    await scheduler.getByLabel("Repeat every (days)").fill("1");
    assert.equal(await scheduler.getByText(/Outside configured working hours.*You can still save/).count(), 2);
    await scheduler.getByRole("button", { name: "Schedule visit", exact: true }).click();
    await owner.getByText(/Saved with warning: Outside configured working hours/).waitFor();

    const { page: technician, context } = await signedInPage(technicianCookie, {
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      geolocation: { latitude: 19.076, longitude: 72.8777, accuracy: 12 }, permissions: ["geolocation"],
    });
    await technician.goto(origin + "/my-visits");
    const mobileTour = technician.locator("dialog.tour-card");
    await mobileTour.getByText("Start tour").click();
    await technician.locator(".assignment-filters.tour-focus").waitFor();
    assert.ok(await mobileTour.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight));
    await technician.keyboard.press("Escape");
    await mobileTour.waitFor({ state: "hidden" });
    await technician.getByRole("heading", { name: "My visits" }).waitFor();
    const card = technician.locator("details.assignment-card").filter({ hasText: "Main office" })
      .filter({ has: technician.getByText("Work order " + reference, { exact: true }) });
    await card.locator("summary").click();
    const reschedule = card.locator("section.visit-reschedule-request").filter({ hasText: "Need a different time?" });
    await reschedule.getByLabel("Suggested date and time").fill("2027-04-05T06:00");
    await reschedule.getByLabel("Reason").fill("Customer requested a later appointment.");
    await reschedule.getByRole("button", { name: "Request reschedule", exact: true }).click();
    await card.getByText("Your reschedule request is waiting for manager review.", { exact: true }).waitFor();
    await owner.goto(origin + "/visits");
    await owner.getByRole("heading", { name: "Reschedule requests", exact: true }).waitFor();
    const requestRow = owner.getByRole("row").filter({ hasText: "Main office" });
    await requestRow.getByRole("button", { name: "Reject", exact: true }).click();
    const approval = owner.getByRole("dialog", { name: "Reject request" });
    const rescheduleApproval = owner.waitForResponse((response) =>
      response.url().includes("/api/reschedule-requests/") && response.request().method() === "PATCH");
    await approval.getByLabel("Reason for rejection").fill("The current dispatch plan is still required.");
    await approval.getByRole("button", { name: "Reject request", exact: true }).click();
    const rescheduleApprovalResponse = await rescheduleApproval;
    const rescheduleApprovalBody = await rescheduleApprovalResponse.text();
    assert.equal(rescheduleApprovalResponse.status(), 200, rescheduleApprovalBody);
    await card.getByRole("button", { name: "I’m here", exact: true }).waitFor();
    await card.getByRole("button", { name: "I’m here", exact: true }).click();
    await card.getByText("Arrival verified", { exact: true }).waitFor();
    assert.equal(await technician.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await context.setOffline(true);
    await card.getByRole("button", { name: "Record work start" }).click();
    await card.getByText(/waiting to synchronize/).waitFor();
    await context.setOffline(false);
    await card.getByText("Work started", { exact: true }).waitFor();
    await card.getByText(/waiting to synchronize/).waitFor({ state: "hidden" });
    const photo = {
      name: "work.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEOcAAAAASUVORK5CYII=", "base64"),
    };
    await context.setOffline(true);
    await card.getByLabel("Choose a photo", { exact: true }).setInputFiles(photo);
    await card.getByText(/evidence waiting to synchronize/).waitFor();
    await context.setOffline(false);
    await card.getByRole("img", { name: "Visit photo 1" }).waitFor();
    await card.getByText(/waiting to synchronize/).waitFor({ state: "hidden" });

    // Deliver the upload to the app, then lose its response at the browser.
    await technician.route((url) => url.pathname === `/api/assignments/${visitId}/photos`, async (route) => {
      const response = await route.fetch();
      const status = response.status();
      await response.dispose();
      if (status !== 201) {
        await route.fulfill({ status, json: { error: "Fixture upload failed." } });
        return;
      }
      await route.abort("connectionreset");
    }, { times: 1 });
    await card.getByLabel("Take a photo", { exact: true }).setInputFiles(photo);
    await card.getByText(/evidence waiting to synchronize/).waitFor();
    await card.getByRole("button", { name: "Retry evidence sync" }).click();
    await card.getByRole("img", { name: "Visit photo 2" }).waitFor();
    await card.getByText(/waiting to synchronize/).waitFor({ state: "hidden" });
    assert.equal(await card.getByRole("img", { name: /^Visit photo/ }).count(), 2);
    await context.setOffline(true);
    await card.getByLabel("Choose a photo", { exact: true }).setInputFiles({
      ...photo, name: "broken.png", buffer: Buffer.from("Invalid image fixture."),
    });
    await card.getByText(/evidence waiting to synchronize/).waitFor();
    await context.setOffline(false);
    await card.getByText(/does not match a supported photo format/).waitFor();
    technician.once("dialog", (dialog) => void dialog.accept());
    await card.getByRole("button", { name: "Discard queued file" }).click();
    await card.getByText(/waiting to synchronize/).waitFor({ state: "hidden" });
    assert.equal(await card.getByRole("img", { name: /^Visit photo/ }).count(), 2);
    await card.getByRole("button", { name: "Finish work" }).click();
    await card.getByText("Departure verified", { exact: true }).waitFor();
    await card.getByLabel("Work notes").fill("Completed the equipment service.");
    await card.getByRole("combobox", { name: "Visit outcome" }).click();
    await technician.getByRole("option", { name: "Successfully completed", exact: true }).click();
    await card.getByRole("checkbox", { name: "Request a follow-up from the manager" }).check();
    await card.getByLabel("Follow-up action").fill("Replace the worn connector and confirm the repair.");
    await card.getByLabel("Suggested follow-up due date").fill("2027-04-10");
    await card.getByRole("textbox", { name: "Customer name" }).fill("Site supervisor");
    await card.getByRole("button", { name: "Submit visit", exact: true }).click();
    await card.getByText("Pending review", { exact: true }).waitFor();

    await owner.goto(origin + "/visits/" + visitId);
    await owner.getByRole("button", { name: "Review visit", exact: true }).click();
    const approvalSaved = owner.waitForResponse((response) =>
      response.url() === origin + "/api/visits/" + visitId && response.request().method() === "PATCH");
    await owner.getByRole("button", { name: "Save decision", exact: true }).click();
    assert.equal((await approvalSaved).status(), 200);
    await owner.getByRole("button", { name: "Service report", exact: true }).waitFor();
    await owner.getByRole("button", { name: "Create requested follow-up", exact: true }).click();
    const followup = owner.getByRole("dialog", { name: "Add follow-up" });
    await followup.getByRole("button", { name: "Add follow-up", exact: true }).click();
    await owner.getByText("Requested follow-up created", { exact: true }).waitFor();
    await owner.getByRole("button", { name: "Schedule return visit", exact: true }).click();
    const returnVisit = owner.getByRole("dialog", { name: "Schedule a return visit" });
    for (const [label, option] of [
      ["Assigned employee", /^Browser Technician$/], ["Visit type", /^Workspace default timing$/],
    ]) {
      await returnVisit.getByRole("combobox", { name: label, exact: true }).click();
      await returnVisit.getByRole("option", { name: option }).click();
    }
    await returnVisit.getByLabel(/^Arrival time/).fill("2027-04-10T03:00");
    await returnVisit.getByRole("button", { name: "Schedule return visit", exact: true }).click();
    await owner.getByText(/Changes saved\./, { exact: true }).waitFor();
    await owner.goto(origin + "/follow-ups");
    const linkedFollowup = owner.getByRole("row").filter({ hasText: "Replace the worn connector" });
    await linkedFollowup.getByText("Assigned", { exact: true }).waitFor();
    await technician.goto(origin + "/settings/visit-policies");
    await technician.getByRole("heading", { name: "Access restricted" }).waitFor();
    assert.deepEqual(errors, []);
    console.log("Passed browser workflow: settings save, mobile GPS, offline work and photo replay, upload response loss, checkout, submission, approval, and role restrictions.");
  } finally {
    config.appOrigin = originalOrigin;
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
