import { test, expect } from "@playwright/test";
test("participant can join, chat safely, report, restore identity and see rankings", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "CYBERSHIELD", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-landing.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Enter the Arena" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(
    page.getByRole("textbox", { name: "Test the filter" }),
  ).toBeVisible();
  const input = page.getByRole("textbox", { name: "Test the filter" });
  const text =
    'മലയാളം <img src=x onerror="window.injected=true"> fictional example ' +
    Date.now();
  await input.fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.querySelector("article img")),
  ).toBeNull();
  const id = await page.locator("article strong").first().textContent();
  await page.reload();
  await expect(page.locator("article strong").first()).toHaveText(id!);
  await page
    .getByRole("button", { name: /Report message from/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(
    page.getByText("Report submitted for human review."),
  ).toBeVisible();
  await expect(page.getByText("Pending review", { exact: true })).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-chat.png`,
    fullPage: true,
  });
  await page.getByRole("link", { name: "Rankings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Rank Hierarchy" }),
  ).toBeVisible();
  await expect(page.getByText("0 XP total", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "All-Time", exact: true }).click();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-rankings.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("moderator can authenticate, approve a sample, reclassify it and logout", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter the Arena" }).click();
  const text =
    "Unique fictional moderator review sample " +
    testInfo.project.name +
    " " +
    Date.now();
  await page.getByRole("textbox", { name: "Test the filter" }).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel("Access Passkey").fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Authorize Access" }).click();
  await expect(
    page.getByRole("heading", { name: "Moderation Overview" }),
  ).toBeVisible();
  const card = page
    .locator("article")
    .filter({ has: page.getByText(text, { exact: true }) });
  await card.getByRole("combobox").selectOption("Offensive_Untargetede");
  await card.getByRole("checkbox").check();
  await card.getByRole("button", { name: "Approve training sample" }).click();
  await expect(
    card.getByText("Dataset approved", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Dataset", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: text, exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-dataset.png`,
    fullPage: true,
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export UTF-8 CSV" }).click();
  expect((await download).suggestedFilename()).toBe("cybershield-training.csv");
  await page
    .getByRole("button", { name: "Live Messages", exact: true })
    .click();
  await card.getByRole("button", { name: "Mark non-offensive" }).click();
  await expect(
    card.getByText("Human: Non-offensive", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-dashboard.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Lock Terminal" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/admin$/);
});
