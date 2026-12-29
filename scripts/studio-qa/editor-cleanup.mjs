// Simulate the emulator losing the delete request or its acknowledgement.
// This runs in a separate process. No other browser test shares the override.
import assert from "node:assert/strict";
import { auth, bucket, cleanup, closeQA, db, identity } from "./editor-fixtures.mjs";

async function check(mode, expectedAttempts) {
  const user = identity();
  const { uid } = await auth.createUser(user);
  const ref = db.doc("sites/" + uid);
  const photo = bucket.file("users/" + uid + "/media/" + crypto.randomUUID());
  const prototype = Object.getPrototypeOf(photo);
  const original = prototype.delete;
  let attempts = 0;
  try {
    await ref.set({ ownerId: uid });
    await photo.save(Buffer.from("local cleanup test"), { resumable: false });
    prototype.delete = async function (...args) {
      if (this.name !== photo.name) return original.apply(this, args);
      attempts++;
      if (mode === "after" && attempts === 1) await original.apply(this, args);
      if (mode === "denied") throw Object.assign(new Error("Rejected"), { code: 403 });
      if (mode === "persistent" || attempts === 1)
        throw Object.assign(new Error("Connection lost"), { code: "ECONNRESET" });
      return original.apply(this, args);
    };
    if (mode === "persistent" || mode === "denied") {
      await assert.rejects(cleanup(user), { code: mode === "persistent" ? "ECONNRESET" : 403 });
      assert.equal((await auth.getUser(uid)).uid, uid);
      assert.ok((await ref.get()).exists);
      assert.ok((await photo.exists())[0]);
    } else {
      await cleanup(user);
      assert.equal((await photo.exists())[0], false);
      assert.equal((await ref.get()).exists, false);
      await assert.rejects(auth.getUser(uid), { code: "auth/user-not-found" });
    }
    assert.equal(attempts, expectedAttempts);
  } finally {
    prototype.delete = original;
    await cleanup(user);
  }
  console.log("PASS emulator cleanup", mode, attempts);
}

try {
  await check("before", 2);
  await check("after", 2);
  await check("persistent", 3);
  await check("denied", 1);
} finally {
  await closeQA();
}
