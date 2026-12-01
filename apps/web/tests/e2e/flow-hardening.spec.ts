import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { addCalendarDays, getApplicationDate } from "../../src/features/engagement/calendar";
import { scheduleWeek } from "../../src/features/scheduling/calendar";
import type { Database } from "../../src/types/database";

test.beforeAll(() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (
    process.env.FITSYNC_E2E_LOCAL_DB !== "true" ||
    !url ||
    !["127.0.0.1", "localhost"].includes(new URL(url).hostname)
  ) {
    throw new Error("Flow hardening tests require explicit FITSYNC_E2E_LOCAL_DB=true.");
  }
});

test("admin redirect, invite session guard, billing prefill, and calendar grid modal work end-to-end", async ({
  browser,
}) => {
  test.slow();
  const run = Date.now();
  const password = "Flow-Hardening-2026-Strong!";
  const setup = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const ptEmail = `hardening-pt-${run}@example.test`;
  const learnerEmail = `hardening-learner-${run}@example.test`;
  const adminEmail = `hardening-admin-${run}@example.test`;

  const admin = await setup.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    user_metadata: { display_name: "Hardening Admin", synthetic: true },
  });
  expect(admin.error).toBeNull();
  expect((await setup.from("profiles").update({ role: "admin" }).eq("id", admin.data.user!.id)).error).toBeNull();

  const ptContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ptPage = await ptContext.newPage();
  const adminPage = await adminContext.newPage();

  try {
    // 1. Admin visiting /workspace redirects to /admin (not "Vai trò chưa được hỗ trợ")
    await adminPage.goto("/login");
    await adminPage.getByLabel("Email", { exact: true }).fill(adminEmail);
    await adminPage.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await adminPage.getByRole("button", { name: "Vào workspace", exact: true }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);
    await adminPage.goto("/workspace");
    await expect(adminPage).toHaveURL(/\/admin$/);

    // 2. PT registers, creates an upgrade request, sees copyable FITSYNC- code, Admin prefills from /admin
    await ptPage.goto("/register");
    await ptPage.getByLabel("Tên hiển thị").fill("Hardening PT");
    await ptPage.getByLabel("Email", { exact: true }).fill(ptEmail);
    await ptPage.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await ptPage.getByRole("button", { name: "Tạo workspace PT", exact: true }).click();
    await expect(ptPage).toHaveURL(/\/workspace$/);

    await ptPage.goto("/workspace/billing");
    await ptPage.getByRole("form", { name: "Yêu cầu nâng cấp" }).getByRole("checkbox").check();
    await ptPage.getByRole("button", { name: "Gửi yêu cầu nâng cấp", exact: true }).click();
    await expect(ptPage.getByRole("button", { name: "Sao chép mã CK", exact: true }).first()).toBeVisible();

    await adminPage.reload();
    await adminPage.getByRole("link", { name: "Đối soát", exact: true }).first().click();
    await expect(adminPage).toHaveURL(/\/admin\/transactions\?customer=.*&request=/);
    const financeForm = adminPage.getByRole("form", { name: "Ghi sổ tài chính" });
    await expect(financeForm).toBeVisible();
    await expect(financeForm.locator('input[name="note"]')).toHaveValue(/FITSYNC-/);

    // 3. PT creates trainee, clicks appointment on calendar grid modal, and tests invite session guard
    await ptPage.goto("/workspace");
    await ptPage.getByLabel("Tên hiển thị").fill("Hardening Learner");
    await ptPage.getByLabel("Email nhận lời mời").fill(learnerEmail);
    await ptPage.getByLabel("Mục tiêu chính").selectOption("recomp");
    await ptPage.getByLabel("Tổng số buổi").fill("6");
    await ptPage.getByLabel("Số buổi còn lại").fill("6");
    await ptPage.getByRole("button", { name: "Tạo học viên & link mời", exact: true }).click();
    const invitationUrl = await ptPage.getByTestId("invitation-link").inputValue();

    // Open invite while still signed in as PT -> should warn & allow sign-out right back to invite
    await ptPage.goto(invitationUrl);
    await expect(ptPage.locator(".auth-alert").filter({ hasText: "Trình duyệt đang đăng nhập bằng tài khoản" })).toBeVisible();
    await ptPage.getByRole("button", { name: "Đăng xuất phiên hiện tại", exact: true }).click();
    await expect(ptPage).toHaveURL(new RegExp(invitationUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await expect(ptPage.getByRole("button", { name: "Đăng xuất phiên hiện tại", exact: true })).toHaveCount(0);

    // Accept invite as learner, then PT signs back in & verifies calendar grid modal
    await ptPage.getByLabel("Tạo mật khẩu").fill(password);
    await ptPage.getByRole("button", { name: "Chấp nhận lời mời", exact: true }).click();
    await expect(ptPage).toHaveURL(/\/workspace$/);

    const api = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const ptLogin = await api.auth.signInWithPassword({ email: ptEmail, password });
    expect(ptLogin.error).toBeNull();
    const rel = await api
      .from("trainee_profiles")
      .select("id,profile_id")
      .eq("assigned_pt_id", ptLogin.data.user!.id)
      .single();
    const day = addCalendarDays(getApplicationDate(), 1);
    const week = scheduleWeek(day)!;
    const apptTitle = `Grid Modal ${run}`;
    const ins = await api.from("coaching_appointments").insert({
      trainee_id: rel.data!.id,
      pt_id: ptLogin.data.user!.id,
      learner_id: rel.data!.profile_id!,
      client_request_id: randomUUID(),
      title: apptTitle,
      kind: "training",
      starts_at: `${day}T09:00:00+07:00`,
      ends_at: `${day}T10:00:00+07:00`,
    });
    expect(ins.error).toBeNull();

    await ptPage.goto(`/workspace/calendar?week=${week.monday}`);
    await ptPage.locator(".gcal-event", { hasText: apptTitle }).click();
    const dialog = ptPage.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(apptTitle);
    await expect(dialog.getByRole("link", { name: "Trao đổi", exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Đổi / hủy / xác nhận buổi", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await Promise.allSettled([ptContext.close(), adminContext.close()]);
  }
});
