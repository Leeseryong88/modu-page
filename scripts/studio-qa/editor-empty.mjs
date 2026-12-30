// Read-only check for an emulator instance reserved for this suite.
import assert from "node:assert/strict";
import { db, auth, bucket, closeQA } from "./editor-fixtures.mjs";
try {
  const [{ users }, [files], collections] = await Promise.all([
    auth.listUsers(1),
    bucket.getFiles({ maxResults: 1, autoPaginate: false }),
    db.listCollections(),
  ]);
  const documents = await Promise.all(collections.map((c) => c.limit(1).get()));
  // Orphaned subcollections can survive deletion of a parent document.
  for (const id of ["media", "versions", "events", "messages", "tickets", "reservations", "claims", "senders"])
    documents.push(await db.collectionGroup(id).limit(1).get());
  assert.equal(users.length, 0, "Auth records remain");
  assert.equal(files.length, 0, "Storage objects remain");
  assert.ok(
    documents.every((q) => q.empty),
    "Firestore documents remain",
  );
  console.log("Empty Firebase Auth, Firestore and Storage emulators");
} finally {
  await closeQA();
}
