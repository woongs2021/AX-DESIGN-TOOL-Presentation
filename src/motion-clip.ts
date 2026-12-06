/**
 * The app's own clipboard for one motion, as a video or a GIF. The system clipboard cannot hold a video file, so
 * 영상 복사 and GIF 복사 put it here and the Presentation editor's ⌘V reads it. It is also kept in this browser
 * (IndexedDB), so it still pastes after a reload, and another tab of the same browser hears about a new copy.
 */
export type MotionClip = {
  blob: Blob;
  /** A video's PNG of the settled frame, used where a still picture is needed (PDF, PPTX, thumbnails). A GIF has none: its middle frame is its still. */
  poster: Blob | null;
  ext: "webm" | "mp4" | "gif";
  type: string;
  presetId: string;
  name: string;
  size: number;
  seconds: number;
  loop: boolean;
  transparent: boolean;
};

export const STORE_NAME = "ax-motion-clip";
const CLIP_KEY = "last";
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(STORE_NAME);

let clip: MotionClip | null = null;

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB"));
      return;
    }
    const open = indexedDB.open(STORE_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE_NAME);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE_NAME, mode);
      const request = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export function setMotionClip(next: MotionClip): void {
  clip = next;
  // A browser that cannot keep it still pastes it from memory until a reload.
  void withStore("readwrite", (store) => store.put(next, CLIP_KEY))
    .then(() => channel?.postMessage("copied"))
    .catch(() => undefined);
}

export function getMotionClip(): MotionClip | null {
  return clip;
}

/** Loads the motion this browser kept, after a reload or another tab's copy. Resolves to the clip now held. */
export async function restoreMotionClip(): Promise<MotionClip | null> {
  try {
    const stored = await withStore<MotionClip | undefined>("readonly", (store) => store.get(CLIP_KEY));
    if (stored?.blob instanceof Blob) clip = stored;
  } catch {
    /* Storage is off: only copies made in this tab paste. */
  }
  return clip;
}

/** Calls `listener` with the new clip when another tab of this browser copies a motion. */
export function onMotionClipCopied(listener: (next: MotionClip | null) => void): void {
  channel?.addEventListener("message", () => void restoreMotionClip().then(listener));
}

export function motionClipLabel(value: MotionClip | null = clip): string {
  if (!value) return "복사한 영상·GIF 없음";
  return `복사한 ${value.ext === "gif" ? "GIF" : "영상"}: ${value.name} · ${value.size} · ${value.seconds.toFixed(1)}초 · ${value.transparent ? "투명" : "단색"}`;
}
