/**
 * The deployed site opens as it was built on every new visit. What a visitor changes there (decks, projects, titles
 * and descriptions, pasted files, Motions values and files) stays while they work and through a reload or a step
 * back, and is cleared when they open the address again. Display settings (mode, rail, Projects view) stay.
 * Localhost keeps everything: there the browser holds the working copy that 기본값 세팅 saves.
 */
import { DB_NAME as MOTION_FILES_DB } from "./motion-assets.ts";
import { STORE_NAME as MOTION_CLIP_DB } from "./motion-clip.ts";
import { MOTIONS_KEY } from "./motions-store.ts";
import { PROJECTS_KEY } from "./projects-store.ts";
import { presentationProjectEnabled } from "./shared/presentation-files.ts";
import { LEGACY_DECK_KEY, PROJECT_DECK_PREFIX } from "./shared/presentation.ts";
import { DB_NAME as UPLOADS_DB } from "./studio-uploads.ts";

/** A visit starts when the address is opened; a reload or a step back to the page continues it. */
export function isNewVisit(): boolean {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return !entry || (entry.type !== "reload" && entry.type !== "back_forward");
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      // Another tab still has it open: it goes once that tab lets go.
      request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** On the deployed site, a new visit drops what earlier visits changed. Runs before anything reads it. */
export async function startFreshVisit(): Promise<void> {
  if (presentationProjectEnabled() || !isNewVisit()) return;
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === PROJECTS_KEY || key === MOTIONS_KEY || key === LEGACY_DECK_KEY || key.startsWith(PROJECT_DECK_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    /* No storage to clear. */
  }
  await Promise.all([UPLOADS_DB, MOTION_FILES_DB, MOTION_CLIP_DB].map(deleteDatabase));
}
