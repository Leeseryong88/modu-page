import "server-only";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { adminApp } from "./admin-app";

export { AppError } from "./admin-app";

export function admin() {
  const app = adminApp();
  return { auth: getAuth(app), db: getFirestore(app), bucket: getStorage(app).bucket() };
}
