// For the release immediately preceding the guided editor, in a demo-only build.
import { browser, pageFor, screen } from "./session.mjs";
import { start, field } from "./actions.mjs";
const p = await pageFor();
try {
  const id = "prior-" + Date.now().toString(36);
  await p.goto("/");
  await p.locator(".mp-designs button").nth(5).click();
  await p.locator(".mp-intro .mp-cta").click();
  const form = p.locator(".quick-dialog form");
  await form.locator("input").nth(0).fill("새봄 플라워");
  await form.locator("input").nth(1).fill("동네 꽃집");
  await form.locator("input").nth(2).fill("한 송이씩 골라 선물하는 계절의 꽃");
  await screen(p, "prior-start");
  await p.setViewportSize({ width: 390, height: 844 });
  await screen(p, "prior-start-mobile");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1440, height: 900 });
  await start(p, id, 5);
  await screen(p, "prior-editor");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".pc-live .pc-name").click();
  await field(p, "name").fill("새봄 플라워");
  await screen(p, "prior-field");
  await p.locator(".sidebar-close").click();
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.locator(".studio-publish").click();
  await p.locator(".publish-dialog").waitFor();
  await screen(p, "prior-publish");
} finally {
  await browser.close();
}
