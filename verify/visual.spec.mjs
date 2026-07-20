// Regression visuelle POC Roster - etat zero-interaction (mode navigateur).
// Baselines : verify/__baselines__/ (generees sous WSL2, commitees).
import { test, expect } from "/home/matteo_linux/projets/.claude/verify-kit/test.mjs";
import { settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

test("chat zero-interaction", async ({ page }) => {
  await page.goto("/");
  // supervisor connecte + agent Main pret (etat stable)
  await page.waitForFunction(
    () =>
      document.body.innerText.includes("AgentDesk") &&
      document.body.innerText.includes("pret"),
    { timeout: 30_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("chat-idle.png", {
    fullPage: false,
    // zones machine-dependantes : chemin workspace + ligne session
    mask: [
      page.locator("aside > p:last-child"),
      page.locator("aside .text-muted-foreground", { hasText: "session" }),
    ],
  });
});
