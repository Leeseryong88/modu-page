import assert from "node:assert/strict";
import { browser, pageFor, screen } from "./session.mjs";
import { action, button, field, order, start, stored, record, widths } from "./actions.mjs";
const p = await pageFor(1440,900);
const slug = "canvas-" + Date.now().toString(36);
const site = p.locator(".work-canvas");
const done = async () => button(p.locator(".writing-tools, .layout-tray"), "완료").click();
const open = async (selector, path) => {
  await site.locator(selector).first().click();
  await field(p,path).waitFor();
  assert.equal(await p.locator(".sidebar-body").count(),0);
  assert.equal(await field(p,path).evaluate(el=>document.activeElement===el),true);
};
const sizes = [];
async function check(label,w) {
  const extra = await p.evaluate(()=>{
    const issues = [...document.querySelectorAll(".assembly-main,.work-bar,.sidebar-tabs,.writing-tools,.work-canvas,.work-canvas .fo-page,.layout-tray,.canvas-writing textarea")]
      .filter(el=>el.clientWidth && el.scrollWidth-el.clientWidth>2).map(el=>[el.className,el.scrollWidth-el.clientWidth]);
    if(document.documentElement.scrollWidth>innerWidth) issues.push("horizontal");
    return issues;
  });
  if ([320,390,1024,1440].includes(w)) await screen(p, "canvas-"+label+"-"+w);
  assert.deepEqual(extra,[],label+" "+w+" overflow: "+JSON.stringify(extra));
  sizes.push([label,w]);
}
try {
  await start(p,slug,4);
  const oldName=await site.locator(".pc-name").textContent();
  const originalOrder=await order(p);
  for(const w of widths){
    await p.setViewportSize({width:w,height:w<=430?790:900});
    await p.mouse.move(2,2);
    await check("editor",w);
    await open(".pc-name","name");
    await field(p,"name").fill("나의 카페");
    await check("title",w);
    await p.keyboard.press("Escape");
    assert.equal(await site.locator(".pc-name").textContent(),oldName);
    await open(".pc-tagline","tagline");
    await field(p,"tagline").fill("제주에서 쉬어가는 시간, 향이 깊은 커피와 매일 구운 빵.");
    await check("tagline",w);
    await done();
    await action(p,"배치");
    await p.locator(".tray-cover").first().waitFor();
    assert.equal(await p.locator(".tray-cover").count(),8);
    await check("covers",w);
    await done();
  }
  await p.setViewportSize({width:1440,height:900});
  await action(p,"배치");
  const covers = [];
  for (const card of await p.locator(".tray-cover").all()){
    await card.click();
    assert.equal(await card.getAttribute("aria-pressed"),"true");
    assert.equal(await site.locator(".pc-name").textContent(),oldName);
    covers.push(await site.locator(".profile-cover").getAttribute("class"));
    assert.deepEqual(await order(p),originalOrder);
  }
  assert.equal(new Set(covers).size,8);
  await button(p,"프레스 표지").click();
  await done();
  await open(".fo-services h3","services.0.title");
  await field(p,"services.0.title").fill("제주 라테");
  await p.keyboard.press("Enter");
  const item=site.locator(".fo-services h3").first();
  assert.equal(await item.textContent(),"제주 라테");
  await button(p,"실행 취소").click();
  assert.notEqual(await item.textContent(),"제주 라테");
  await button(p,"다시 실행").click();
  assert.equal(await item.textContent(),"제주 라테");
  await open(".fo-services strong","services.0.meta");
  await field(p,"services.0.meta").fill("");
  await field(p,"services.0.meta").fill("6,500원");
  await done();
  await open(".fo-section-about .fo-title h2","headings.aboutTitle");
  await field(p,"headings.aboutTitle").fill("우리 카페 이야기");
  await done();
  await open(".fo-bio","about");
  await field(p,"about").fill("");
  await field(p,"about").fill("바다 곁 작은 카페입니다.\n산책하다 들러 주세요.");
  await done();
  await action(p,"배치");
  await button(p.locator(".layout-tray"),"글 중심").click();
  assert.equal(await site.locator(".fo-story").getAttribute("data-layout"),"text");
  await check("about-layout",1440);
  await done();
  await stored(p);
  await p.reload();
  await item.waitFor();
  assert.equal(await item.textContent(),"제주 라테");
  assert.equal(await site.locator(".fo-services strong").first().textContent(),"6,500원");
  assert.equal(await site.locator(".fo-story").getAttribute("data-layout"),"text");
  assert.equal(await site.locator(".fo-bio").first().textContent(),"바다 곁 작은 카페입니다.\n산책하다 들러 주세요.");
  assert.equal(await site.locator(".fo-section-about .fo-title h2").textContent(),"우리 카페 이야기");
  await action(p,"글과 사진");
  await p.locator(".content-panel").waitFor();
  await p.locator(".sidebar-close").click();
  await action(p,"전체 보기");
  await p.locator(".map-dialog").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".map-dialog").waitFor({state:"detached"});
  await p.setViewportSize({width:375,height:800});
  const photo=site.locator(".pc-image").first();
  const original=await photo.getAttribute("src");
  await p.route("**/api/media/upload",route=>route.fulfill({status:503,json:{error:"사진을 다시 올려 주세요."}}),{times:1});
  await site.locator(".pc-visual").click();
  await p.locator(".photo-tools input").setInputFiles("public/images/examples-expanded/cafe-bar.webp");
  await p.locator(".photo-tools [role=alert]").waitFor();
  assert.equal(await photo.getAttribute("src"),original);
  await button(p.locator(".photo-tools"),"다시 시도").click();
  await p.waitForFunction(src=>document.querySelector(".work-canvas .pc-image")?.getAttribute("src")!==src,original);
  const replaced=await photo.getAttribute("src");
  await button(p.locator(".photo-tools"),"보관함").click();
  await p.locator(".library-grid button").first().waitFor();
  const dest = p.locator(".library-grid button").filter({has:p.locator('img[src*="'+original.split("/").at(-1).split("?")[0]+'"]')}).first();
  await dest.click();
  assert.equal(await photo.getAttribute("src"),original);
  assert.notEqual(replaced,original);
  await p.locator(".sidebar-close").click();
  await stored(p);
  await record("canvas-direct",{sizes,covers,originalOrder,persistence:true,undo:true,photoRetry:true,reuse:true});
} catch(err){
  await screen(p,"_canvas-fail");
  throw err;
} finally {await browser.close();}
