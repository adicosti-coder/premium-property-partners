import { expect, test } from "bun:test";
import { ADMIN_LEAD_EMAIL_TEMPLATES, resolveAdminLeadEmailMessage } from "./emailTemplates.ts";

test("admin lead email uses only server-owned message templates", () => {
  for (const [id, template] of Object.entries(ADMIN_LEAD_EMAIL_TEMPLATES)) {
    expect(resolveAdminLeadEmailMessage(id)).toBe(template.message);
  }
});

test("legacy admin clients get the fixed follow-up instead of caller-written email content", () => {
  expect(resolveAdminLeadEmailMessage(undefined)).toBe(ADMIN_LEAD_EMAIL_TEMPLATES.followup.message);
});

test("unknown admin email templates are rejected", () => {
  expect(resolveAdminLeadEmailMessage("caller_written_content")).toBeNull();
  expect(resolveAdminLeadEmailMessage({ message: "free text" })).toBeNull();
});
