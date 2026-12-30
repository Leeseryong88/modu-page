import { beforeAll, afterAll, describe, it } from "vitest";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
let env: RulesTestEnvironment;
beforeAll(async () => {
  const port = process.env.MODU_CLOUD_EMULATORS === "1" ? 8180 : 8080;
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:" + port) throw new Error("에뮬레이터 전용 테스트입니다.");
  env = await initializeTestEnvironment({ projectId: "demo-woori", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port }, storage: { rules: readFileSync("storage.rules", "utf8"), host: "127.0.0.1", port: 9199 } });
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "sites/owner"), { draft: { name: "비공개" } }); await setDoc(doc(ctx.firestore(), "publicSites/rules-public"), { content: { name: "공개" } }); await uploadBytes(ref(ctx.storage(), "users/owner/media/test"), new Uint8Array([1]), { contentType: "image/webp" }); });
});
afterAll(async () => { if (env) { await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), "publicSites/rules-public")); }); await env.cleanup(); } });
describe("Firestore·Storage 보안 규칙", () => {
  it("예약자와 남은 자리의 원본 문서는 소유자도 전용 서버를 통해서만 조회한다",async()=>{
    const owner = env.authenticatedContext("owner",{firebase:{sign_in_provider:"google.com",identities:{"google.com":["linked"]}}});
    for(const ctx of [env.unauthenticatedContext(),owner,env.authenticatedContext("other")]) {
      const db=ctx.firestore();
      for(const path of ["bookingBoxes/owner","bookingBoxes/owner/reservations/item","bookingBoxes/owner/claims/phone","bookingBoxes/owner/senders/contact"]) {
        await assertFails(getDoc(doc(db,path)));
        await assertFails(setDoc(doc(db,path),{status:"confirmed"}));
      }
    }
  });
  it("문의와 집계·접수 제한 정보는 소유자를 포함한 모든 직접 접근을 차단한다", async () => {
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "inboxes/owner"), { total: 1 }); await setDoc(doc(ctx.firestore(), "inboxes/owner/messages/private"), { phone: "01000000000" }); });
    for (const context of [env.unauthenticatedContext(), env.authenticatedContext("owner"), env.authenticatedContext("other")]) {
      for (const path of ["inboxes/owner", "inboxes/owner/messages/private", "inquiryLimits/private", "siteStats/owner", "siteRevisions/owner", "supportTickets/private", "supportInboxes/owner", "supportInboxes/owner/tickets/private"]) { await assertFails(getDoc(doc(context.firestore(), path))); await assertFails(setDoc(doc(context.firestore(), path), { forged: true })); }
    }
  });
  it("만료된 공개본·결제·동의·권한 기록은 직접 열거나 수정할 수 없다",async()=>{
    await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),"publicSites/expired-test"),{accessUntil:1})});
    const db=env.authenticatedContext("owner").firestore();
    for(const key of ["publicSites/expired-test","subscriptions/owner","agreements/owner","refundRequests/owner","subscriptions/owner/events/e","tossTestRuns/owner","tossTestSystem/cron","memberTestCheckouts/owner","quoteRequests/owner","quoteLimits/owner","contentReports/owner","reportLimits/owner"]){
      await assertFails(getDoc(doc(db,key)));await assertFails(setDoc(doc(db,key),{plan:"paid"}));
    }
  });
  it("이전 버전은 전용 서버 경로로만 확인하고 수정한다",async()=>{
    for(const ctx of [env.unauthenticatedContext(),env.authenticatedContext("owner"),env.authenticatedContext("other")]){
      const ref=doc(ctx.firestore(),"sites/owner/versions/test");
      await assertFails(getDoc(ref));
      await assertFails(setDoc(ref,{draft:{}}));
    }
  });
  it("Google 로그인 소유자만 자신의 초안과 사진 정보를 읽고 직접 쓰기는 차단", async () => {
    const account = (uid: string, provider: "google.com" | "password") => env.authenticatedContext(uid, {
      firebase: { sign_in_provider: provider, identities: { "google.com": ["linked"] } },
    }).firestore();
    const owner = account("owner", "google.com");
    const other = account("other", "google.com");
    const legacy = account("owner", "password");
    const missing = env.authenticatedContext("owner").firestore();
    for (const path of ["sites/owner", "sites/owner/media/photo"]) {
      await assertSucceeds(getDoc(doc(owner, path)));
      for (const db of [legacy, other, missing]) await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(owner, path), { draft: "tamper" }));
    }
  });
  it("비로그인은 공개본만 읽고 공개·주소 직접 쓰기 차단", async () => { const db = env.unauthenticatedContext().firestore(); await assertSucceeds(getDoc(doc(db, "publicSites/rules-public"))); await assertFails(getDoc(doc(db, "sites/owner"))); await assertFails(setDoc(doc(db, "publicSites/forged"), {})); await assertFails(getDoc(doc(db, "slugs/rules-public"))); });
  it("Storage 직접 업로드는 크기·경로·유형·다운로드 토큰 지정 여부와 관계없이 차단", async () => {
    const storage = env.authenticatedContext("owner").storage(), file = new Uint8Array([1, 2, 3]);
    const path = () => `users/owner/uploads/${crypto.randomUUID()}`;
    await assertFails(uploadBytes(ref(storage, path()), file, { contentType: "image/jpeg", customMetadata: {} }));
    await assertFails(uploadBytes(ref(storage, `users/other/uploads/${crypto.randomUUID()}`), file, { contentType: "image/jpeg" }));
    await assertFails(uploadBytes(ref(storage, path()), file, { contentType: "image/svg+xml" }));
    await assertFails(uploadBytes(ref(storage, path()), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(storage, path()), file, { contentType: "image/png", customMetadata: { firebaseStorageDownloadTokens: "known-token" } }));
  });
  it("Storage 이미지 직접 다운로드는 익명·소유자 모두 차단 (인증 프록시만 사용)", async () => { await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), "users/owner/media/test"))); await assertFails(getBytes(ref(env.authenticatedContext("owner").storage(), "users/owner/media/test"))); });
});
