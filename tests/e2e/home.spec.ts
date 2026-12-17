import { expect, test } from "@playwright/test";

test("loads the first-screen chat workspace", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A private room for the things you share." })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Create a room" })).toBeVisible();
  await expect(page.getByLabel("Start with a file")).toBeAttached();
  await expect(page.getByLabel("Room code")).toBeVisible();
  await expect(page.getByRole("button", { name: "Join room" })).toBeVisible();
});

test("switches between light and dark themes and remembers the choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 26, 23)");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(244, 244, 239)");
});

test("keeps room entry usable without horizontal scrolling on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByLabel("Room code")).toBeVisible();
  await expect(page.getByRole("button", { name: "Join room" })).toBeVisible();
  const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(documentWidth).toBeLessThanOrEqual(390);
});

test("shows the game library and room setup flow", async ({ page }) => {
  await page.route("**/api/games/public", (route) => route.fulfill({ json: { rooms: [] } }));
  await page.goto("/games");
  await expect(
    page.getByRole("heading", { name: "Pick a game. Invite your people." })
  ).toBeVisible();
  await page.getByRole("button", { name: /Chess Classic strategy/ }).click();
  await expect(page.getByRole("heading", { name: "Create Chess" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create game room" })).toBeVisible();
});

test("creates a room, connects a peer, and delivers a chat message", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[A-Z0-9]{6}$/);
  await expect(page.getByRole("textbox", { name: "Chat message" })).toBeDisabled();
  const roomUrl = page.url();
  const peerPage = await context.newPage();

  try {
    await peerPage.goto(roomUrl);
    await expect(page.getByRole("textbox", { name: "Chat message" })).toBeEnabled({
      timeout: 20_000
    });
    await expect(peerPage.getByRole("textbox", { name: "Chat message" })).toBeEnabled({
      timeout: 20_000
    });

    await peerPage.getByRole("textbox", { name: "Chat message" }).fill("Hello from the second peer");
    const sendButton = peerPage.getByRole("button", { name: "Send", exact: true });
    await expect(sendButton).toBeEnabled({ timeout: 5_000 });
    await sendButton.click({ timeout: 5_000 });
    await expect(page.getByRole("log", { name: "Chat messages" })).toContainText(
      "Hello from the second peer"
    );
  } finally {
    await peerPage.close();
    if (page.url().includes("/r/")) {
      const transfersToggle = page.getByRole("button", { name: "Transfers" });
      if ((await transfersToggle.getAttribute("aria-pressed")) !== "true") {
        await transfersToggle.click();
      }
      await page.getByRole("button", { name: "Leave room" }).click();
    }
  }
});
