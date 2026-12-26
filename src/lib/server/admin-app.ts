// Node only. Both the visitor SSR route and the owner API must initialize
// the default app with the same project, credentials and storage bucket.
import { env } from "node:process";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export function adminApp() {
  const emulator = env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
  if (emulator && env.VERCEL)
    throw new AppError(503, "서비스 연결 설정을 확인하고 있어요. 잠시 후 다시 시도해주세요.");
  const projectId = env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket = env.FIREBASE_STORAGE_BUCKET || env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!projectId || !storageBucket)
    throw new AppError(503, "서비스 연결 설정이 필요해요. 관리자에게 문의해주세요.");
  if (emulator) {
    env.FIREBASE_AUTH_EMULATOR_HOST ||= "127.0.0.1:9099";
    env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8080";
    env.FIREBASE_STORAGE_EMULATOR_HOST ||= "127.0.0.1:9199";
  }
  return (
    getApps()[0] ||
    initializeApp({
      projectId,
      storageBucket,
      ...(emulator
        ? {}
        : {
            credential:
              env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
                ? cert({
                    projectId,
                    clientEmail: env.FIREBASE_CLIENT_EMAIL,
                    privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
                  })
                : applicationDefault(),
          }),
    })
  );
}
