import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
export const intent = "Something spicy under ₹300 in 30 minutes";
async function send(p: Page, text: string) {
  await expect(p.getByRole("button", { name: "Send message" })).toBeEnabled();
  const input = p.getByLabel("Message Genie");
  const response = p.waitForResponse((r) => r.url().endsWith("/api/genie"));
  await input.fill(text);
  await input.press("Enter");
  await (await response).finished();
  await expect(p.getByRole("button", { name: "Send message" })).toBeEnabled();
}
let previous = 0;
async function signup(p: Page) {
  const wait = 14000 - (Date.now() - previous);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  previous = Date.now();
  await p.goto("/settings/tokens");
  await p.getByRole("button", { name: "Create an account" }).click();
  await p.locator("[name=name]").fill("Veda");
  await p.locator("[name=email]").fill(randomUUID() + "@example.com");
  await p.locator("[name=password]").fill(randomUUID());
  await p.locator("[name=city]").selectOption("Bengaluru");
  await p.locator("[name=diet]").selectOption("veg");
  await p.locator("[value=peanut]").check();
  await p.getByRole("button", { name: "Create account" }).click();
  // Sign-up goes straight back to Genie: the preferences were just entered.
  await p.waitForURL((u) => new URL(u).pathname === "/");
  await expect(p.getByLabel("Edit preferences", { exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "Send message" })).toBeEnabled();
}
test("landing hero renders without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Talk to Genie.");
  await page.close();
});
test("checkout with an intervening refusal", async ({ page: p }) => {
  await p.goto("/");
  await expect(p.getByText(/Talk to Genie/)).toBeVisible();
  await p.getByRole("button", { name: "A little heat under ₹300" }).click();
  await expect(p.getByLabel("Message Genie")).toHaveValue(intent);
  await p.getByRole("button", { name: "Send message" }).click();
  await p.waitForURL("**/settings/tokens");

  await signup(p);
  await expect(p.getByLabel("Message Genie")).toHaveValue(intent);
  await expect(p.getByLabel("Edit preferences", { exact: true })).toBeVisible();
  await send(p, intent);
  await expect(
    p.getByText("Mysore Masala Dosa", { exact: true }),
  ).toBeVisible();

  const r = await p.request.post("/api/commerce/add_to_cart", {
    headers: { Origin: new URL(p.url()).origin },
    data: { dish_id: "D2103" },
  });
  expect((await r.json()).error.code).toBe("ALLERGEN_CONFLICT");
  await p.getByRole("button", { name: "Review order" }).click();
  await p.getByRole("button", { name: /Place order/ }).click();
  await expect(p.locator("article").getByText(/Order placed at/)).toBeVisible();
  await send(p, "track order");
  await expect(
    p.locator("article").getByText(/Your latest order is/),
  ).toBeVisible();
});

async function checkFollowUps(p: Page) {
  const buttons = p.locator(".thread .actions button");
  expect(await buttons.count()).toBeGreaterThan(0);
  for (const button of await buttons.all()) {
    await expect
      .poll(() =>
        button.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return (
            document
              .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
              ?.closest("button") === el
          );
        }),
      )
      .toBe(true);
  }
}
async function shoot(p: Page, name: string) {
  await p.evaluate(() => {
    if (document.activeElement instanceof HTMLInputElement)
      document.activeElement.blur();
    return document.fonts.ready;
  });
  await p.screenshot({
    path: "docs/qa/" + name + ".png",
    animations: "disabled",
    fullPage: true,
  });
}
async function checkAxe(p: Page, label: string) {
  await p.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const { violations } = await new AxeBuilder({ page: p }).analyze();
  expect
    .soft(
      violations
        .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
        .map((v) => [v.id, v.nodes.map((n) => n.target)]),
      label,
    )
    .toEqual([]);
}
for (const mobile of [false, true]) {
  const prefix = mobile ? "mobile-" : "desktop-";
  test(
    prefix + "ordering, privacy, safety and approvals",
    async ({ page: p }) => {
      await p.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1050 },
      );
      const shots = (name: string) => shoot(p, prefix + name);
      await p.goto("/");
      await expect(p.getByText(/Talk to Genie/)).toBeVisible();
      await shots("landing");
      await checkAxe(p, "landing");
      await signup(p);
      await expect(
        p.getByLabel("Edit preferences", { exact: true }),
      ).toBeVisible();
      await shots("empty");
      // Read a copy of each streaming response before Chromium releases its network buffer.
      await p.evaluate(() => {
        const responses: Promise<string>[] = [];
        const original = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await original(...args);
          if (response.url.endsWith("/api/genie"))
            responses.push(response.clone().text());
          return response;
        };
        Object.assign(window, { readGenie: () => Promise.all(responses) });
      });
      await send(p, intent);
      await expect(
        p.getByText("Mysore Masala Dosa", { exact: true }),
      ).toBeVisible();
      await expect(p.locator(".dish")).toContainText(["Sweet Corner 85"]);
      for (const label of [
        "✓ ₹28 under budget",
        "✓ 5 min under your limit",
        "✓ Peanut not listed",
      ])
        await expect(p.getByText(label, { exact: true })).toBeVisible();
      await expect(
        p.getByRole("img", { name: "Representative photo of dosa" }),
      ).toBeVisible();
      await checkAxe(p, "ordering");
      if (mobile) await checkFollowUps(p);
      await shots("ordering");
      const thread = p.locator(".thread");
      const before = await thread.evaluate((el) => [
        el.textContent,
        el.scrollTop,
      ]);
      await p.getByRole("button", { name: "MCP X-Ray", exact: true }).click();
      expect(
        await thread.evaluate((el) => [el.textContent, el.scrollTop]),
      ).toEqual(before);
      if (mobile) await p.locator(".strip").click();
      await expect(p.locator(".pass:visible")).toContainText(
        "MCP execution time:",
      );
      await shots("xray");
      if (mobile) await p.keyboard.press("Escape");
      await send(p, "Add a lemon rice too");
      await expect(p.locator(".safety")).toContainText("lists peanut");
      await expect(p.locator(".safety")).toContainText("unchanged");
      await shots("allergen");
      if (mobile) await p.locator(".strip").click();
      await expect(p.locator(".ticket.blocked:visible")).toContainText(
        "ALLERGEN_CONFLICT",
      );
      if (mobile) await p.keyboard.press("Escape");
      await p.getByRole("button", { name: "Customer", exact: true }).click();
      const review = mobile
        ? p.locator(".bar")
        : p.getByRole("button", { name: "Review order", exact: true });
      await expect(review).toBeEnabled();
      await review.click();
      const dialog = p.getByRole("dialog");
      await expect(dialog).toContainText("₹272");
      await dialog.getByLabel(/Add one/).click();
      await expect(dialog).toContainText("₹544");
      await expect(
        dialog.getByRole("button", { name: /Place order/ }),
      ).toHaveCount(0);
      await p.keyboard.press("Escape");
      await expect(review).toBeFocused();
      await expect(
        p.getByRole("button", { name: /remove.*peanut/i }),
      ).toHaveCount(0);
      await p.getByRole("button", { name: /Remove 30 minute/ }).click();
      await expect(p.getByText("Within 30 min")).toHaveCount(0);
      await expect(p.getByText("₹300 max")).toBeVisible();
      await p.getByRole("button", { name: /Remove ₹300/ }).click();
      await expect(p.getByText("₹300 max")).toHaveCount(0);
      await expect(p.locator(".limitNote")).toHaveText([
        "Time limit removed.",
        "Budget limit removed.",
      ]);
      await review.click();
      await dialog.getByText("Review updated order").click();
      const place = dialog.getByRole("button", { name: /Place order/ });
      await expect(place).toContainText("544");
      await expect(dialog).toContainText("Vegetarian · Peanut excluded");
      await checkAxe(p, "review");
      await shots("review");
      await p.keyboard.press("Tab");
      expect(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
      ).toBe(true);
      await place.click();
      await expect(p.locator(".timeline")).toContainText("Live");
      await shots("timeline");
      await p
        .getByRole("button", { name: "Cancel order", exact: true })
        .click();
      await expect(p.locator(".timeline")).toContainText("Cancelled");
      await send(p, "Order 10 masala dosa");
      const pick = p.locator("article").last();
      await expect(pick.locator(".dish .dishSummary")).toContainText("₹2,720");
      await expect(pick.locator(".reply")).toHaveCount(0);
      await expect(pick).not.toContainText("· veg · spice");
      await review.click();
      await place.click();
      await expect(p.locator(".ticket.awaiting").first()).toContainText(
        "Awaiting your second confirmation",
      );
      await expect(p.locator("article").last().locator(".safety")).toHaveCount(
        0,
      );
      await review.click();
      await expect(dialog).toContainText("Above ₹2,000");
      await expect(dialog.locator(".warning")).toHaveCSS(
        "background-color",
        "rgb(253, 241, 220)",
      );
      await shots("high-value");
      await dialog.getByRole("button", { name: /Confirm ₹.* again/ }).click();
      await expect(p.locator(".timeline")).toContainText("Placed");
      const bodies = await p.evaluate(() =>
        (
          window as Window &
            typeof globalThis & { readGenie: () => Promise<string[]> }
        ).readGenie(),
      );
      expect(bodies.length).toBeGreaterThan(5);
      const events = bodies.flatMap((body) =>
        body
          .trim()
          .split("\n")
          .map((s) => JSON.parse(s)),
      );
      expect(JSON.stringify(events)).not.toMatch(
        /cnf_|tg_|confirmation_id|acknowledge/,
      );
      for (const e of events) {
        if (e.approval)
          expect(
            JSON.stringify(events.filter((x) => !x.approval)),
          ).not.toContain(e.approval);
        if (e.trace)
          expect(JSON.stringify(e)).not.toMatch(
            /MG Road|address|secret|description|token/i,
          );
      }
      for (const route of ["playground", "evals"]) {
        await p.goto("/" + route);
        await shots(route);
      }
    },
  );
}
test("responsive widths and keyboard viewport", async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: "reduce" });
  await signup(p);
  await p.clock.install();
  await send(p, intent);
  for (const width of [360, 390, 430, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 840 });
    await expect(p.locator(".compose")).toBeInViewport();
    expect(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    expect(await p.evaluate(() => document.getAnimations().length)).toBe(0);
    if (width > 430) await shoot(p, "width-" + width);
    await expect(p.getByLabel("Message Genie")).toHaveAttribute(
      "placeholder",
      width < 400 ? "Ask Genie…" : "Ask Genie in English or Hinglish",
    );
    if (width <= 430) {
      await checkFollowUps(p);
      await shoot(p, "width-" + width);
      if (width !== 430) await shoot(p, "mobile-ordering-" + width);
    }
  }
  await p.setViewportSize({ width: 390, height: 460 });
  await p.getByLabel("Message Genie").focus();
  await expect(p.locator(".compose")).toBeInViewport({ ratio: 1 });
  await p.locator(".bar").click();
  await p.clock.fastForward("01:00:00");
  const modal = p.getByRole("dialog");
  await expect(modal).toContainText("Preview expired");
  await expect(modal.getByText(/Place order/)).toHaveCount(0);
  await p.clock.setSystemTime(new Date());
  await modal.getByText("Review updated order").click();
  await expect(modal.getByText(/Place order/)).toBeEnabled();
});

test("tray loading and connection failure", async ({ page: p }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await signup(p);
  await expect(p.getByText(/Your tray is empty/)).toBeVisible();
  await p.route("**/api/commerce/view_cart", async (route) => {
    await gate;
    await route.fulfill({ status: 503 });
  });
  await p.goto("/", { waitUntil: "domcontentloaded" });
  await expect(p.getByText(/Loading your tray/)).toBeVisible();
  release();
  await expect(
    p.getByRole("alert").filter({ hasText: "Refresh to reconnect" }),
  ).toBeVisible();
});

test("anonymous profile reads are public and edits remain protected", async ({
  request,
}) => {
  const res = await request.get("/api/profile");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ signedIn: false });
  expect(
    (
      await request.put("/api/profile", {
        headers: { origin: "http://localhost:3000" },
        data: {},
      })
    ).status(),
  ).toBe(401);
});
