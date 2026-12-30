import { firebaseClient } from "./firebase-client";
import { prepareImage } from "./image-client";
import type { SiteImage } from "./schema";

// Uploads can overlap but only one full-resolution bitmap is held at a time.
let processing = Promise.resolve();

export async function uploadLibraryImage(
  file: File,
  onProgress: (status: string) => void,
  expectedOwner?: string,
): Promise<SiteImage> {
  const task = processing.then(() => prepareImage(file, onProgress));
  processing = task.then(
    () => {},
    () => {},
  );
  const prepared = await task;
  return uploadPreparedImage(prepared, onProgress, expectedOwner);
}

export async function uploadPreparedImage(
  prepared: Blob,
  onProgress: (status: string) => void,
  expectedOwner?: string,
): Promise<SiteImage> {
  onProgress("전송 준비 중");
  const auth = firebaseClient().auth;
  const user = auth.currentUser;
  if (!user || (expectedOwner && user.uid !== expectedOwner)) throw new Error("로그인을 다시 확인해주세요.");
  const token = await user.getIdToken();
  if (!token || auth.currentUser !== user) throw new Error("로그인을 다시 확인해주세요.");
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media/upload");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", prepared.type);
    xhr.setRequestHeader("X-Image-Id", crypto.randomUUID());
    xhr.timeout = 90000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress("전송 중 " + Math.min(99, Math.round((event.loaded / event.total) * 100)) + "%");
    };
    xhr.upload.onload = () => onProgress("저장 중");
    xhr.onerror = () => reject(new Error("인터넷 연결을 확인하고 다시 올려주세요."));
    xhr.ontimeout = () => reject(new Error("등록 시간이 초과됐어요. 다시 올려주세요."));
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || "사진을 등록하지 못했어요."));
      } catch {
        reject(new Error("사진을 등록하지 못했어요. 다시 올려주세요."));
      }
    };
    xhr.send(prepared);
  });
}
