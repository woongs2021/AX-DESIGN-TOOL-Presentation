import { assetUrl, escapeHtml } from "../lib/dom.ts";
import { PAGE_ENTER_EVENT, PAGE_FILES_EVENT, PRESENT_LAYOUT_EVENT, parsePresentationFile, presentationFileUrl, presentationProjectEnabled } from "../shared/presentation-files.ts";
import { carryPageFiles, isPageMedia, removePageFile, uploadPageFiles, type PageFileSource } from "./presentation-project.ts";
import type { CaptureRecord } from "../shared/index-types.ts";
import { sortCaptures } from "../shared/filter.ts";
import {
  BUILTIN_FONTS,
  CARD_MAX,
  CARD_MIN,
  clampCardSize,
  clampControlsWidth,
  clampFontSize,
  clampImageOffset,
  clampImageWidth,
  clampRadius,
  clampTextOffset,
  CONTROLS_MIN,
  coverRect,
  cropFromBox,
  bareCardColor,
  cardIsBare,
  designToCode,
  ensureLayer,
  firstLayer,
  placeholderLayer,
  isMotionSrc,
  isUploadSrc,
  isVideoSrc,
  mediaPlayOf,
  TEXT_ALIGNS,
  alignOffsets,
  assignStudio,
  canGroupLayers,
  canLockLayers,
  canUngroupLayers,
  canUnlockLayers,
  copiedGroups,
  groupedIds,
  groupLayers,
  isLayerLocked,
  lockLayers,
  pruneGroups,
  unlockLayers,
  selectionBounds,
  selectionOutlines,
  shiftAxisDelta,
  shiftAxisPoint,
  ungroupLayers,
  LAYER_ALIGNS,
  LAYER_DISTRIBUTES,
  type LayerAlign,
  BOLD_WEIGHT,
  isBold,
  REGULAR_WEIGHT,
  TEXT_WEIGHTS,
  fontLabelFromPath,
  fontStack,
  FONT_MIN,
  FONT_SIDE_MARGIN,
  IMAGE_MAX,
  IMAGE_RADIUS_DEFAULT,
  imageLayerHeight,
  IMAGE_MIN,
  inkHex,
  imageAdjust,
  imageAdjustFilter,
  imageBlend,
  imageBlur,
  IMAGE_HUE_LIMIT,
  IMAGE_TONE_LIMIT,
  clampSigned,
  layerOpacity,
  isTextLayer,
  textBlend,
  maxFontSize,
  moveCropBox,
  newLayerId,
  normalizeHex,
  rgbToHex,
  PREVIEW_MIN,
  SPLITTER_WIDTH,
  RADIUS_MAX,
  RADIUS_MIN,
  resizeCropBox,
  roundOffset,
  scaleCardSize,
  scaleFontSizes,
  scaleImageAround,
  studioFragment,
  studioSrcdoc,
  uncroppedRect,
  wrapText,
  type ImageLayer,
  type LayerKind,
  type MediaPlay,
  type ShiftAxis,
  type StudioDocumentInput,
  type StudioLayer,
  type StudioPreset,
  type StudioRect,
  type StudioState,
  type TextAlign,
  type TextKind,
  type TextLayer,
  normalizeLink,
} from "../shared/studio.ts";
import { kit } from "../motions/kit.ts";
import { findMotionPreset } from "../motions/index.ts";
import { imageSquare, layerMotionValues, textLayout, textSquare } from "../motions/layer.ts";
import type { MotionKind, MotionPrepared, MotionPreset, MotionValues } from "../shared/motions.ts";
import { closeLayerMotion, openLayerMotion, type LayerMotionSetup } from "./layer-motion.ts";
import {
  CONFERENCE_PRESETS,
  conferenceSrc,
  videoExportSizes,
  type ConferenceBackground,
  type ConferenceIndex,
} from "../shared/conference.ts";
import { cardPdf } from "../shared/card-pdf.ts";
import type { SceneColor, SceneGeometry, SceneItem, SceneMotion, ScenePathCmd, SceneVideo, SlideScene } from "../shared/slides-pptx.ts";
import { GIF_LONG_EDGE, createGifEncoder, gifFrameDelays, gifSize } from "../shared/card-gif.ts";
import {
  BLEND_LABELS,
  LAYER_BLUR_MAX,
  LINE_WIDTH_DEFAULT,
  LINE_WIDTH_MAX,
  LINE_WIDTH_MIN,
  PEN_CLOSE,
  SHADOW_BLUR_MAX,
  SHADOW_DISTANCE_MAX,
  SHADOW_SIZE_MAX,
  SHAPE_BLENDS,
  SHAPE_MAX,
  SHAPE_MIN,
  clampShapeSize,
  arrowLength,
  arrowPolygon,
  clampUnit,
  layerBlurBottom,
  emptyShadow,
  emptyStroke,
  lineBounds,
  lineContains,
  lineFade,
  lineFadeStops,
  lineSegment,
  penBounds,
  nodeBounds,
  penContains,
  penPointIndex,
  resizeShape,
  restartPenAt,
  scaleShapeBox,
  shadowOffset,
  shapeBlend,
  shapeContains,
  radiusHandlePoints,
  shapeNodes,
  shapeShadow,
  shapeStroke,
  starInner,
  starPoints,
  tracePen,
  trianglePoints,
  traceShape,
  transformNodes,
  type DrawPath,
  type LayerEnter,
  type LineLayer,
  type LinearGradient,
  type PenAnchor,
  type PenLayer,
  type ShapeBlend,
  type ShapeHandle,
  type ShapeLayer,
  type ShapeName,
} from "../shared/studio-shapes.ts";
import { confirmProceed, FIGMA_PAGE_URL_KEY, openFigmaMcpDialog, showToast } from "../feedback.ts";
import { FIGMA_IMAGE_MAX, FIGMA_NOT_CONNECTED, figmaBridgeReady, parseFigmaPageUrl, sendCardToFigma } from "../shared/figma-bridge.ts";
import { addMotionUpload, uploadBySrc, uploadPosterUrl } from "../studio-uploads.ts";
import { getMotionClip } from "../motion-clip.ts";
import { motionFileName, posterNameFor, posterUrlFor } from "../shared/motions.ts";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
/** Pixels of the card that stay on screen at the end of a space pan. */
const PAN_KEEP = 64;
const NUDGE_STEP = 0.5;
const NUDGE_SHIFT_STEP = 10;
const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const HISTORY_LIMIT = 40;
let previewZoom = 1;
let undoStack: StudioState[] = [];
let redoStack: StudioState[] = [];
let undoZoom: number[] = [];
let redoZoom: number[] = [];
let gesture: StudioState | null = null;
let gestureZoom = 1;
/** Commits a text edit that is still open when the editor is torn down to switch tabs. */
let commitOpenGesture: (() => void) | null = null;
/** Online Studio and Conference each keep their own undo history. */
let historyOwner = "";
const histories = new Map<string, { undo: StudioState[]; redo: StudioState[]; undoZoom: number[]; redoZoom: number[] }>();

function useHistory(owner: string): void {
  if (owner === historyOwner) return;
  if (historyOwner) histories.set(historyOwner, { undo: undoStack, redo: redoStack, undoZoom, redoZoom });
  const next = histories.get(owner) ?? { undo: [], redo: [], undoZoom: [], redoZoom: [] };
  undoStack = next.undo;
  redoStack = next.redo;
  undoZoom = next.undoZoom;
  redoZoom = next.redoZoom;
  gesture = null;
  historyOwner = owner;
}

/** Forgets one owner's undo steps, so ⌘Z falls through to the deck history. */
export function dropStudioHistory(owner: string): void {
  histories.delete(owner);
  if (owner !== historyOwner) return;
  undoStack = [];
  redoStack = [];
  undoZoom = [];
  redoZoom = [];
  gesture = null;
}

const videoCache = new Map<string, HTMLVideoElement>();
let videoPaused = false;
let stopVideoLoop: (() => void) | null = null;
let stopPageFiles: (() => void) | null = null;
let stopPageEnter: (() => void) | null = null;
const enterSkip = new Set<string>();
let enterRun = 0;
let enterHost: HTMLElement | null = null;
/** Layers whose motion is playing over them; the canvas skips their still meanwhile. */
const layerMotionSkip = new Set<string>();
let layerMotionHost: HTMLElement | null = null;
let layerMotionRun = 0;
let layerMotionRaf = 0;
/** Stops the layer motions and repaints the stills (set while an editor is bound). */
let settleLayerMotionsNow: (() => void) | null = null;

function stopLayerMotions(): void {
  layerMotionRun += 1;
  cancelAnimationFrame(layerMotionRaf);
  layerMotionHost?.remove();
  layerMotionHost = null;
  layerMotionSkip.clear();
}

/** The link of the linked text or picture under a point of the bound editor (presentation mode), or null. */
let layerLinkAtNow: ((clientX: number, clientY: number) => string | null) | null = null;

export function layerLinkAt(clientX: number, clientY: number): string | null {
  return layerLinkAtNow?.(clientX, clientY) ?? null;
}

/** Before the editor canvas is read as a still (a page thumbnail), the layers under a playing motion are painted again. */
export function settleLayerMotions(): void {
  settleLayerMotionsNow?.();
}

function stopEnter(): void {
  enterRun += 1;
  enterHost?.remove();
  enterHost = null;
  enterSkip.clear();
}

const blurUrl = new URL("../../presentation/progressive-blur.js", import.meta.url).href;
let blurApi: ProgressiveBlurApi | null = null;

export function loadBlur(): Promise<ProgressiveBlurApi> {
  if (blurApi) return Promise.resolve(blurApi);
  if (window.ProgressiveBlur) {
    blurApi = window.ProgressiveBlur;
    return Promise.resolve(blurApi);
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = blurUrl;
    script.onload = () => {
      if (!window.ProgressiveBlur) {
        reject(new Error("blur"));
        return;
      }
      blurApi = window.ProgressiveBlur;
      resolve(blurApi);
    };
    script.onerror = () => reject(new Error("blur"));
    document.head.append(script);
  });
}

const hearing = new Set<HTMLVideoElement>();
const hearToken = new WeakMap<HTMLVideoElement, number>();
const soundWatched = new WeakSet<HTMLVideoElement>();
let soundButton: HTMLButtonElement | null = null;
let soundButtonOn: boolean | null = null;
/** The viewer turned sound off with the sound button. Clips start muted until they turn it back on. */
let soundOff = false;

const speakerOnIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
const speakerOffIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6"/><path d="m21 9-5 6"/></svg>`;

/** True once the browser shows the clip has a sound track. Silent clips get no sound button. */
function hasAudio(video: HTMLVideoElement): boolean {
  const clip = video as HTMLVideoElement & { audioTracks?: { length: number }; mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number };
  return (clip.audioTracks?.length ?? 0) > 0 || clip.mozHasAudio === true || (clip.webkitAudioDecodedByteCount ?? 0) > 0;
}

/** A speaker button while a playing clip has sound. It shows whether sound is on and turns it on or off. */
function syncSoundButton(): void {
  const audible = [...hearing].filter((video) => !video.paused && hasAudio(video));
  if (audible.length === 0) {
    soundButton?.remove();
    soundButton = null;
    soundButtonOn = null;
    return;
  }
  if (!soundButton) {
    // In body: present mode puts the whole page in full screen, so the button shows there too.
    soundButton = document.createElement("button");
    soundButton.type = "button";
    soundButton.className = "sound-toggle";
    soundButton.addEventListener("click", () => {
      soundOff = [...hearing].some((video) => !video.paused && !video.muted && hasAudio(video));
      for (const video of hearing) video.muted = soundOff;
      syncSoundButton();
    });
    document.body.append(soundButton);
  }
  const on = audible.some((video) => !video.muted);
  if (on === soundButtonOn) return;
  soundButtonOn = on;
  const label = on ? "소리 끄기" : "소리 켜기";
  soundButton.innerHTML = on ? speakerOnIcon : speakerOffIcon;
  soundButton.setAttribute("aria-label", label);
  soundButton.title = label;
}

/** Plays with sound unless the viewer turned it off. A browser that blocks autoplay keeps the picture muted until the next click. */
function playClip(video: HTMLVideoElement): void {
  hearing.add(video);
  if (!soundWatched.has(video)) {
    soundWatched.add(video);
    for (const type of ["play", "pause", "volumechange", "timeupdate"]) video.addEventListener(type, syncSoundButton);
  }
  const token = (hearToken.get(video) ?? 0) + 1;
  hearToken.set(video, token);
  video.muted = soundOff;
  void video.play().catch(() => {
    if (hearToken.get(video) !== token) return;
    video.muted = true;
    void video.play().catch(() => {});
  });
}

function stopClip(video: HTMLVideoElement): void {
  hearing.delete(video);
  hearToken.set(video, (hearToken.get(video) ?? 0) + 1);
  syncSoundButton();
}

if (typeof document !== "undefined") {
  const unlock = (event: Event) => {
    // The sound button decides for itself; unmuting here first would make its click read "on" and turn sound off.
    if (event.target instanceof Element && event.target.closest(".sound-toggle")) return;
    // Unmuting outside a gesture (a lone Shift, say) makes the browser pause the clip instead.
    if (soundOff || (navigator.userActivation && !navigator.userActivation.isActive)) return;
    for (const video of hearing) {
      if (video.paused || !video.muted) continue;
      video.muted = false;
    }
  };
  // Window capture runs first, so present mode's key handling and stage pans cannot swallow the gesture.
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

/** The Media Source type a WebM's header names. Null when the bytes are not a WebM with VP8 or VP9 video. */
function webmType(head: Uint8Array): string | null {
  if (head[0] !== 0x1a || head[1] !== 0x45 || head[2] !== 0xdf || head[3] !== 0xa3) return null;
  const text = new TextDecoder("latin1").decode(head);
  const video = text.includes("V_VP9") ? "vp9" : text.includes("V_VP8") ? "vp8" : null;
  const audio = text.includes("A_OPUS") ? "opus" : text.includes("A_VORBIS") ? "vorbis" : null;
  return video ? `video/webm; codecs="${audio ? `${video},${audio}` : video}"` : null;
}

/**
 * VS Code's built-in browser cannot open a WebM file (its FFmpeg has no WebM demuxer), so a transparent motion
 * pasted from Motions showed nothing there. Media Source parses WebM on its own, alpha included, so the file is read
 * and fed through it instead.
 */
async function playThroughMediaSource(video: HTMLVideoElement, url: string): Promise<void> {
  if (typeof MediaSource === "undefined" || video.getAttribute("src") !== url) return;
  let bytes: ArrayBuffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    bytes = await response.arrayBuffer();
  } catch {
    return;
  }
  const type = webmType(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 65536)));
  // The player may have stopped or moved on to another file while the bytes came.
  if (!type || !MediaSource.isTypeSupported(type) || video.getAttribute("src") !== url) return;
  const source = new MediaSource();
  const objectUrl = URL.createObjectURL(source);
  source.addEventListener(
    "sourceopen",
    () => {
      URL.revokeObjectURL(objectUrl);
      const buffer = source.addSourceBuffer(type);
      buffer.addEventListener("updateend", () => {
        if (source.readyState === "open") source.endOfStream();
      }, { once: true });
      buffer.appendBuffer(bytes);
    },
    { once: true },
  );
  video.src = objectUrl;
  // Its play() failed with the file; a clip still meant to play starts again.
  if (hearing.has(video)) playClip(video);
}

/** Sets a video's file. A WebM this browser cannot open plays through Media Source. */
function setVideoSource(video: HTMLVideoElement, url: string): void {
  video.addEventListener("error", () => void playThroughMediaSource(video, url), { once: true });
  video.src = url;
}

/** One element per URL, kept across renders so the file loads once. Looping follows the page. */
function backgroundVideo(url: string): HTMLVideoElement {
  const cached = videoCache.get(url);
  if (cached) return cached;
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  setVideoSource(video, url);
  videoCache.set(url, video);
  return video;
}

type GifImage = CanvasImageSource & {
  displayWidth?: number;
  codedWidth?: number;
  displayHeight?: number;
  codedHeight?: number;
  duration?: number;
  close?: () => void;
};
type GifDecoder = {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
  completed?: Promise<void>;
  decode(options: { frameIndex: number }): Promise<{ image: GifImage }>;
  close?: () => void;
};
/** A GIF open for playing. Its frames are decoded one at a time as they are shown, so a large GIF does not fill memory. */
type GifStream = { decoder: GifDecoder; count: number };
type MotionPlayer = {
  id: string;
  url: string;
  once: boolean;
  el: HTMLCanvasElement | HTMLVideoElement;
  stop: () => void;
  restart: () => void;
  setOnce: (once: boolean) => void;
};

const motionPlayers = new Map<string, MotionPlayer>();
const motionSkip = new Set<string>();
let motionHost: HTMLDivElement | null = null;
let motionEpoch = 1;
let videoEpoch = 0;
let overlayEpoch = 0;

async function openGif(url: string): Promise<GifStream | null> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => GifDecoder }).ImageDecoder;
  if (!Decoder) return null;
  const response = await fetch(url);
  if (!response.ok) return null;
  const decoder = new Decoder({ data: await response.arrayBuffer(), type: "image/gif" });
  try {
    await decoder.tracks.ready;
    await decoder.completed;
  } catch {
    decoder.close?.();
    return null;
  }
  const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
  if (count < 2) {
    decoder.close?.();
    return null;
  }
  return { decoder, count };
}

function stopMotion(): void {
  motionEpoch += 1;
  motionHost?.remove();
  motionHost = null;
  for (const player of motionPlayers.values()) player.stop();
  motionPlayers.clear();
  motionSkip.clear();
}

const TABLET_QUERY = "(min-width: 768px)";
const DESKTOP_QUERY = "(min-width: 1025px)";
const PRESENTATION_CONTROLS_KEY = "ax-presentation-controls";

function presentationControlsOpen(): boolean {
  try {
    return localStorage.getItem(PRESENTATION_CONTROLS_KEY) !== "closed";
  } catch {
    return true;
  }
}
let stopDeviceWatch: (() => void) | null = null;
let stopHistoryShortcut: (() => void) | null = null;
let stopStudioKeys: (() => void) | null = null;
let layerClipboard: StudioLayer[] = [];
let clipboardGroups: string[][] = [];
let layerClipboardOwner: StudioState | null = null;
/** Project (media) whose page files the copied objects point at, so a paste into another project copies them. */
let layerClipboardMedia = "";
/** Which copy happened last, so a page paste does not swallow an object paste (or a video copied in Motions). */
let clipKind: "page" | "layer" | "motion" | null = null;
let layerMenu: HTMLElement | null = null;
let sourceMenu: HTMLElement | null = null;
let closeSourceMenu: (() => void) | null = null;

export function notePageClip(): void {
  clipKind = "page";
}

export function pageClipIsCurrent(): boolean {
  return clipKind === "page";
}

/**
 * A motion kept in this browser: restored after a reload (`latest` false: a copy made here since still wins), or
 * copied in another tab (`latest` true). The system clipboard is left alone, since this tab did not copy.
 */
export function noteStoredMotionClip(latest: boolean): void {
  if (latest || clipKind === null) clipKind = "motion";
}

/** Motions copied a video or GIF, so the next ⌘V in the editor pastes it. */
export function noteMotionClip(): void {
  clipKind = "motion";
  // Drop any picture still on the system clipboard, so the next paste is this video.
  void navigator.clipboard?.writeText("\u200b").catch(() => undefined);
}
const LONG_PRESS_MS = 500;
const PASTE_OFFSET = 20;

function cloneStudio(state: StudioState): StudioState {
  return structuredClone(state);
}

function sameStudio(a: StudioState, b: StudioState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const imageCache = new Map<string, HTMLImageElement>();
const imageWaiters = new Map<string, Promise<HTMLImageElement>>();
const dataUrlCache = new Map<string, Promise<string>>();

/**
 * A video's still (대표 화면), stored like a picture: what PDF, PPTX, PNG, and thumbnails show, and what sizes a dropped
 * clip. A video pasted from Motions has a poster beside it (its settled frame); any other video gives the frame in the
 * middle of the clip, since its first frame is often black or still fading in.
 */
async function captureVideoPoster(url: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(url);
  if (cached?.complete && cached.naturalWidth > 0) return cached;
  const posterUrl = uploadPosterUrl(url) ?? posterUrlFor(url);
  const poster = posterUrl ? await loadImage(posterUrl).catch(() => null) : null;
  if (poster) {
    imageCache.set(url, poster);
    return poster;
  }
  return middleVideoFrame(url);
}

const gifStills = new Map<string, Promise<HTMLImageElement | null>>();
/** How long a failed gif still waits before it may be tried again. A large gif is fetched whole for it. */
const GIF_STILL_RETRY_MS = 5000;

/**
 * A gif's still (대표 화면), as a video's: its middle frame, kept as its picture in imageCache, so PDF, PPTX, PNG, and
 * thumbnails show it. Without ImageDecoder it is the first frame.
 */
function captureGifStill(url: string): Promise<HTMLImageElement | null> {
  let pending = gifStills.get(url);
  if (!pending) {
    const attempt: Promise<HTMLImageElement | null> = middleGifFrame(url)
      .catch(() => null)
      .then((image) => {
        if (!image) return loadImage(url).catch(() => null);
        imageCache.set(url, image);
        return image;
      })
      .then((image) => {
        // A failure (a file not fully there yet, a decoder that gave up) is kept only briefly, so a later still tries again.
        if (!image) window.setTimeout(() => {
          if (gifStills.get(url) === attempt) gifStills.delete(url);
        }, GIF_STILL_RETRY_MS);
        return image;
      });
    pending = attempt;
    gifStills.set(url, pending);
  }
  return pending;
}

/** Decodes only the middle frame, whole (ImageDecoder composes the frames before it). */
async function middleGifFrame(url: string): Promise<HTMLImageElement | null> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => GifDecoder }).ImageDecoder;
  if (!Decoder) return null;
  const response = await fetch(url);
  if (!response.ok) return null;
  const decoder = new Decoder({ data: await response.arrayBuffer(), type: "image/gif" });
  try {
    await decoder.tracks.ready;
    await decoder.completed;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    const { image } = await decoder.decode({ frameIndex: Math.floor(count / 2) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, image.displayWidth || image.codedWidth || 1);
    canvas.height = Math.max(1, image.displayHeight || image.codedHeight || 1);
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    image.close?.();
    return await new Promise((resolve) => {
      const still = new Image();
      still.onload = () => resolve(still);
      still.onerror = () => resolve(null);
      // A gif can have transparent pixels; keep them.
      still.src = canvas.toDataURL("image/png");
    });
  } finally {
    decoder.close?.();
  }
}

/** The frame in the middle of the clip, or the first one when the clip has no length to seek in (or seeking stalls). */
function middleVideoFrame(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let settled = false;
    let capturing = false;
    const finish = (image: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      resolve(image);
    };
    const capture = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (capturing || !width || !height) {
        if (!capturing) finish(null);
        return;
      }
      capturing = true;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        finish(null);
        return;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const image = new Image();
      image.onload = () => {
        imageCache.set(url, image);
        finish(image);
      };
      image.onerror = () => finish(null);
      // WebM can carry transparency; keep it.
      image.src = /\.webm(\?|#|$)/i.test(url) ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9);
    };
    // A stalled seek still gives whatever frame is there.
    const timer = window.setTimeout(() => (video.readyState >= 2 ? capture() : finish(null)), 12000);
    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      const middle = Number.isFinite(video.duration) && video.duration > 0.2 ? video.duration / 2 : 0;
      if (middle > 0) {
        video.onseeked = capture;
        video.currentTime = middle;
      } else video.onloadeddata = capture;
    };
    video.src = url;
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached?.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
  const pending = imageWaiters.get(url);
  if (pending) return pending;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = cached ?? new Image();
    const finish = () => {
      imageWaiters.delete(url);
      if (image.naturalWidth > 0) resolve(image);
      else reject(new Error(`Image failed: ${url}`));
    };
    image.onload = finish;
    image.onerror = finish;
    if (!cached) {
      imageCache.set(url, image);
      // Graphic-library images come from another origin; CORS keeps the export canvas untainted.
      image.crossOrigin = "anonymous";
      image.src = url;
    } else if (image.complete) {
      finish();
    }
  });
  imageWaiters.set(url, promise);
  return promise;
}

function themeDataUrl(url: string): Promise<string> {
  const cached = dataUrlCache.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Theme image HTTP ${response.status}`);
      return response.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error ?? new Error("data url failed"));
          reader.readAsDataURL(blob);
        }),
    );
  dataUrlCache.set(url, pending);
  return pending;
}

const localFontUrls = import.meta.glob("../../fonts/*.{woff2,woff,ttf,otf}", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

type FontChoice = { id: string; label: string; stack: string };

const LAYER_LINK_ICON =
  '<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
const LAYER_MOTION_ICON =
  '<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 13.9 9 19.5 10.9 13.9 12.8 12 18.5 10.1 12.8 4.5 10.9 10.1 9Z"/><path d="M18.5 3.5v3M17 5h3"/></svg>';

function textFont(layer: TextLayer, size: number, extras: FontChoice[]): string {
  return `${layer.italic ? "italic " : ""}${layer.weight} ${size}px ${fontStack(layer.fontId, extras)}`;
}

/** The preset a layer motion names, when it fits the layer (typography on text, image on a still picture). */
function layerMotionPreset(layer: StudioLayer): MotionPreset | null {
  const motion = layer.kind === "image" ? (isMotionSrc(layer.src) ? undefined : layer.motion) : isTextLayer(layer) ? layer.motion : undefined;
  const preset = motion ? findMotionPreset(motion.preset) : undefined;
  if (!preset) return null;
  return preset.kind === (layer.kind === "image" ? "image" : "typography") ? preset : null;
}

/**
 * What a motion plays on a layer: the effect values with what the layer sets, and the square around the layer. Text keeps
 * the editor's own lines, font, and color; a picture is its cropped, adjusted still at its box. Null until the picture loads.
 */
function layerMotionSetup(layer: TextLayer | ImageLayer, state: StudioState, effect: MotionValues, image: HTMLImageElement | null): LayerMotionSetup | null {
  if (isTextLayer(layer)) {
    const text = layer.text.trim();
    const probe = document.createElement("canvas").getContext("2d");
    if (!text || !probe) return null;
    const extras = extraFonts();
    probe.font = textFont(layer, layer.size, extras);
    probe.textBaseline = "top";
    const measure = (value: string) => probe.measureText(value).width;
    const lines = wrapText(text, Math.max(1, state.cardWidth - FONT_SIDE_MARGIN * 2), measure);
    const lineHeight = Math.round(layer.size * 1.25);
    const widths = lines.map(measure);
    const widest = Math.max(0, ...widths);
    const box = { x: layer.x, y: layer.y, w: Math.max(widest, layer.size), h: Math.max(lines.length, 1) * lineHeight };
    const placed = lines.map((line, index) => {
      const width = widths[index] ?? 0;
      return { text: line, x: layer.x + (layer.align === "center" ? (widest - width) / 2 : layer.align === "right" ? widest - width : 0), y: layer.y + index * lineHeight };
    });
    const ascent = -(probe.measureText("Hg").alphabeticBaseline ?? -layer.size * 0.8);
    const square = textSquare(box, layer.size);
    return {
      values: { ...effect, font: fontStack(layer.fontId, extras), weight: layer.weight, strongWeight: layer.weight, italic: layer.italic, color: layer.color },
      layout: textLayout(placed, layer.size, lineHeight, ascent, measure, square),
      images: [],
      square,
      text,
    };
  }
  if (!image || image.naturalWidth <= 0) return null;
  const height = imageLayerHeight(layer, image.naturalHeight / image.naturalWidth);
  const crop = layer.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sw = crop.w * image.naturalWidth;
  const sh = crop.h * image.naturalHeight;
  const fit = Math.min(1, 1600 / Math.max(sw, sh, 1));
  const still = document.createElement("canvas");
  still.width = Math.max(1, Math.round(sw * fit));
  still.height = Math.max(1, Math.round(sh * fit));
  const ctx = still.getContext("2d");
  if (!ctx) return null;
  ctx.filter = imageAdjustFilter(imageAdjust(layer)) || "none";
  ctx.drawImage(image, crop.x * image.naturalWidth, crop.y * image.naturalHeight, sw, sh, 0, 0, still.width, still.height);
  ctx.filter = "none";
  if (layer.tint) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = layer.tint;
    ctx.fillRect(0, 0, still.width, still.height);
  }
  const square = imageSquare({ x: layer.x, y: layer.y, w: layer.width, h: height }, kit.num(effect, "imageSize", 72));
  const unit = 1080 / square.side;
  return { values: { ...effect, ratio: "original", fit: "cover", radius: Math.min(layer.radius, layer.width / 2, height / 2) * unit }, layout: null, images: [still], square, text: "" };
}

/** A layer's motion, ready to draw: its preset and setup. */
function layerMotionPlan(layer: StudioLayer, state: StudioState, image: HTMLImageElement | null): { preset: MotionPreset; setup: LayerMotionSetup } | null {
  const preset = layerMotionPreset(layer);
  if (!preset || (layer.kind !== "image" && !isTextLayer(layer)) || !layer.motion) return null;
  const setup = layerMotionSetup(layer, state, layerMotionValues(preset, layer.motion.values, {}), layer.kind === "image" ? image : null);
  return setup ? { preset, setup } : null;
}
type HitBox = { id: string; kind: LayerKind; x: number; y: number; w: number; h: number };

const installedFonts = new Set<string>();

function fontFormat(url: string): string {
  if (url.includes(".woff2")) return "woff2";
  if (url.includes(".woff")) return "woff";
  if (url.includes(".otf")) return "opentype";
  return "truetype";
}

function extraFonts(): FontChoice[] {
  const builtins = new Set(BUILTIN_FONTS.map((font) => font.label.toLowerCase()));
  const extras: FontChoice[] = [];
  for (const [path, url] of Object.entries(localFontUrls)) {
    const label = fontLabelFromPath(path);
    if (!label || builtins.has(label.toLowerCase())) continue;
    const id = `local:${label}`;
    if (extras.some((font) => font.id === id)) continue;
    if (!installedFonts.has(label)) {
      installedFonts.add(label);
      const style = document.createElement("style");
      style.textContent = `@font-face{font-family:${JSON.stringify(label)};src:url("${url}") format("${fontFormat(url)}");font-display:swap;}`;
      document.head.append(style);
    }
    extras.push({
      id,
      label,
      stack: `${JSON.stringify(label)}, system-ui, sans-serif`,
    });
  }
  return extras;
}

function fontChoices(): FontChoice[] {
  return [...BUILTIN_FONTS, ...extraFonts()];
}

function roundedPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, r);
}

function documentInput(
  state: StudioState,
  themeImage: string,
  images: Record<string, string>,
  aspect: (layer: ImageLayer) => number,
): StudioDocumentInput {
  const title = firstLayer(state, "title") ?? { ...placeholderLayer(state, "title"), text: "" };
  const body = firstLayer(state, "body") ?? { ...placeholderLayer(state, "body"), text: "" };
  const image = firstLayer(state, "image") ?? { ...placeholderLayer(state, "image"), src: "" };
  const extras = extraFonts();
  return {
    title: title.text,
    body: body.text,
    themeImage,
    images,
    design: designToCode(state, aspect, extras),
    color: state.color,
    radius: state.radius,
    width: state.cardWidth,
    height: state.cardHeight,
    code: state.code,
    titleFontStack: fontStack(title.fontId, extras),
    bodyFontStack: fontStack(body.fontId, extras),
    titleSize: title.size,
    bodySize: body.size,
    titleX: title.x,
    titleY: title.y,
    bodyX: body.x,
    bodyY: body.y,
    imageWidth: image.width,
    imageX: image.x,
    imageY: image.y,
    titleColor: title.color,
    bodyColor: body.color,
  };
}

const effectBuffers: HTMLCanvasElement[] = [];
const BLUR_STEPS = 8;

function effectBuffer(index: number, width: number, height: number): HTMLCanvasElement {
  const canvas = effectBuffers[index] ?? document.createElement("canvas");
  effectBuffers[index] = canvas;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
  }
  canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function boxGradient(
  ctx: CanvasRenderingContext2D,
  gradient: LinearGradient,
  x: number,
  y: number,
  w: number,
  h: number,
): CanvasGradient {
  const rad = (gradient.angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const paint = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  paint.addColorStop(0, gradient.from);
  paint.addColorStop(1, gradient.to);
  return paint;
}

function blurMask(index: number, steps: number): Array<[number, number]> {
  const at = (step: number) => Math.min(1, Math.max(0, step / (steps - 1)));
  if (index <= 0) return [[0, 1], [at(1), 0]];
  if (index >= steps - 1) return [[at(steps - 2), 0], [1, 1]];
  return [[at(index - 1), 0], [at(index), 1], [at(index + 1), 0]];
}

/** Draws a sharp layer, then covers it with blur that ramps from `from` to `to` along one axis. */
function paintFadedBlur(
  ctx: CanvasRenderingContext2D,
  sharp: HTMLCanvasElement,
  destX: number,
  destY: number,
  origin: number,
  span: number,
  from: number,
  to: number,
  axis: "x" | "y",
  scratchIndex: number,
): void {
  const bw = sharp.width;
  const bh = sharp.height;
  ctx.drawImage(sharp, destX, destY);
  for (let index = 0; index < BLUR_STEPS; index += 1) {
    const t = index / (BLUR_STEPS - 1);
    const radius = from + (to - from) * t;
    if (radius < 0.5) continue;
    const blurred = effectBuffer(scratchIndex, bw, bh);
    const blurredCtx = blurred.getContext("2d");
    if (!blurredCtx) continue;
    blurredCtx.filter = "none";
    blurredCtx.globalCompositeOperation = "source-over";
    blurredCtx.clearRect(0, 0, bw, bh);
    blurredCtx.filter = `blur(${radius}px)`;
    blurredCtx.drawImage(sharp, 0, 0);
    blurredCtx.filter = "none";
    blurredCtx.globalCompositeOperation = "destination-in";
    const mask = axis === "y"
      ? blurredCtx.createLinearGradient(0, origin, 0, origin + span)
      : blurredCtx.createLinearGradient(origin, 0, origin + span, 0);
    for (const [at, alpha] of blurMask(index, BLUR_STEPS)) mask.addColorStop(at, `rgba(0, 0, 0, ${alpha})`);
    blurredCtx.fillStyle = mask;
    blurredCtx.fillRect(0, 0, bw, bh);
    blurredCtx.globalCompositeOperation = "source-over";
    ctx.drawImage(blurred, destX, destY);
  }
}

function compositeFor(blend: ShapeBlend): GlobalCompositeOperation {
  return blend === "normal" ? "source-over" : blend;
}

type BackgroundPaint = { source: CanvasImageSource; width: number; height: number };
const tintBuffer = document.createElement("canvas");

function drawCard(
  canvas: HTMLCanvasElement,
  state: StudioState,
  imageOf: (layer: ImageLayer) => HTMLImageElement | null,
  hiddenId?: string,
  background: BackgroundPaint | null = null,
  scale = 1,
  skip?: ReadonlySet<string>,
  settled = false,
): HitBox[] {
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  canvas.width = Math.max(1, Math.round(state.cardWidth * scale));
  canvas.height = Math.max(1, Math.round(state.cardHeight * scale));
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return paintCard(ctx, state, imageOf, hiddenId, background, skip, settled);
}

/** Graphic-library captures shared with Conference and Presentation. */
let graphicLibrary: StudioSource[] = [];

export function syncGraphicLibrary(captures: CaptureRecord[]): void {
  graphicLibrary = sortCaptures(captures).map((capture) => ({
    src: capture.slug,
    url: assetUrl(capture.asset.path),
    thumb: assetUrl(capture.asset.thumbPath ?? capture.asset.path),
    label: capture.title,
    kind: "theme",
  }));
}

/** The graphic library as editor sources (Motions picks pictures from it too). */
export function graphicLibraryItems(): readonly StudioSource[] {
  return graphicLibrary;
}

function libraryHit(src: string): StudioSource | undefined {
  return graphicLibrary.find((item) => item.src === src);
}

function studioSources(state: StudioState, config: StudioConfig): { srcUrl: (src: string) => string; still: string; videoUrl: string } {
  const sources = config.groups.flatMap((group) => group.items);
  const srcUrl = (src: string): string => {
    const upload = uploadBySrc(src);
    if (upload) return upload.url;
    const media = presentationFileUrl(src, config.project);
    if (media) return media;
    const source =
      sources.find((item) => item.src === src) ??
      libraryHit(src) ??
      sources.find((item) => item.src === state.themeSlug) ??
      sources[0];
    return source?.url ?? "";
  };
  const record =
    (state.background && config.conference?.backgrounds.find((item) => item.id === state.background?.id)) || null;
  const fileUrl = state.background?.file ? presentationFileUrl(state.background.file, config.project) : null;
  // The page's own picture: the background in 이미지, the still of its video in 동영상.
  const picture = state.background?.mode === "video" ? state.background.pair : state.background?.file;
  const pictureUrl = picture ? presentationFileUrl(picture, config.project) : null;
  const still = pictureUrl || (record?.image?.path ? assetUrl(record.image.path) : "");
  const videoUrl = state.background?.mode === "video" ? fileUrl || (record?.video?.path ? assetUrl(record.video.path) : "") : "";
  return { srcUrl, still, videoUrl };
}

function studioImageUrls(state: StudioState, config: StudioConfig): string[] {
  const { srcUrl, still } = studioSources(state, config);
  return [
    ...new Set(
      state.layers.flatMap((layer) => (layer.kind === "image" ? [srcUrl(layer.src)] : [])).concat(still).filter(Boolean),
    ),
  ];
}

/** True once the photos this card paints are in the same cache the editor uses. */
export function studioImagesReady(state: StudioState, config: StudioConfig): boolean {
  return studioImageUrls(state, config).every((url) => {
    const image = imageCache.get(url);
    return Boolean(image?.complete && image.naturalWidth > 0);
  });
}

/** Paints a page the way the editor canvas does, then returns a preview image. */
/** Whether every video and gif layer's still is ready. A still drawn before it is complete leaves the clip out. */
export function mediaStillsReady(state: StudioState, config: StudioConfig): boolean {
  const { srcUrl } = studioSources(state, config);
  return state.layers.every((layer) => {
    if (layer.kind !== "image" || !isMotionSrc(layer.src)) return true;
    const image = imageCache.get(srcUrl(layer.src));
    return !!image?.complete && image.naturalWidth > 0;
  });
}

export async function renderStudioStill(state: StudioState, config: StudioConfig, type = "image/jpeg"): Promise<string> {
  const canvas = await paintStill(state, config, 960);
  return canvas.toDataURL(type, 0.9);
}

/** Design-system tokens offered beside every color field. bg and fg differ between light and dark mode. */
const DESIGN_COLORS: readonly { token: string; label: string }[] = [
  { token: "bg", label: "배경 (bg)" },
  { token: "fg", label: "텍스트 (fg)" },
  { token: "primary", label: "Primary" },
  { token: "soft", label: "Soft" },
  { token: "mid", label: "Mid" },
  { token: "deep", label: "Deep" },
  { token: "tint", label: "Tint" },
  { token: "accent", label: "Accent" },
  { token: "mute", label: "Mute" },
  { token: "warning", label: "Warning" },
];

const hasShadow = (shadow: { size: number; blur: number; distance: number; opacity: number }) =>
  shadow.opacity > 0 && (shadow.size > 0 || shadow.blur > 0 || shadow.distance > 0);

/**
 * The page as editable parts. Text, shapes, lines, and pen paths become native items.
 * Images, and any layer whose effect has no native equivalent (blur, blend, shadow, fade, gradient text), become cut-out pictures.
 */
function enterGroupKey(state: StudioState, id: string): string | null {
  const members = groupedIds(state, id);
  if (members.length < 2) return null;
  const index = state.groups?.findIndex((group) => group.includes(id)) ?? -1;
  return index >= 0 ? `g${index}` : null;
}

export async function renderStudioScene(state: StudioState, config: StudioConfig): Promise<SlideScene> {
  const { srcUrl, videoUrl } = studioSources(state, config);
  const { imageOf, background } = await prepareStill(state, config);
  const width = state.cardWidth;
  const height = state.cardHeight;
  const canvas = document.createElement("canvas");
  const encode = async (source: HTMLCanvasElement, type: string): Promise<Uint8Array> => {
    const blob = await new Promise<Blob | null>((resolve) => source.toBlob(resolve, type, 0.92));
    if (!blob) throw new Error(type);
    return new Uint8Array(await blob.arrayBuffer());
  };
  drawCard(canvas, { ...state, layers: [] }, imageOf, undefined, background, 1);
  const backgroundJpeg = await encode(canvas, "image/jpeg");
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) throw new Error("canvas");
  const color = (value: string, alpha = 1): SceneColor => {
    probe.fillStyle = "black";
    probe.fillStyle = value;
    const parsed = String(probe.fillStyle);
    if (parsed.startsWith("#")) return { hex: parsed.slice(1, 7).toUpperCase(), alpha };
    const match = parsed.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?/);
    const r = Number(match?.[1] ?? 0);
    const g = Number(match?.[2] ?? 0);
    const b = Number(match?.[3] ?? 0);
    return { hex: rgbToHex(r, g, b).slice(1).toUpperCase(), alpha: alpha * Number(match?.[4] ?? 1) };
  };
  const extras = extraFonts();
  const fonts = fontChoices();
  const maxText = Math.max(1, width - FONT_SIDE_MARGIN * 2);
  const record = (trace: (path: DrawPath) => void): SceneGeometry => {
    const commands: ScenePathCmd[] = [];
    let primitive: SceneGeometry | null = null;
    trace({
      moveTo: (x, y) => commands.push({ op: "M", x, y }),
      lineTo: (x, y) => commands.push({ op: "L", x, y }),
      quadraticCurveTo: (cx, cy, x, y) => commands.push({ op: "Q", cx, cy, x, y }),
      bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => commands.push({ op: "C", c1x, c1y, c2x, c2y, x, y }),
      closePath: () => commands.push({ op: "Z" }),
      ellipse: () => {
        primitive = { type: "ellipse" };
      },
      rect: (_x, _y, _w, _h, radius) => {
        primitive = { type: "rect", radius };
      },
    });
    return primitive ?? { type: "path", commands };
  };
  const native = (layer: StudioLayer): SceneItem | null | "skip" => {
    if (isTextLayer(layer)) {
      if (!layer.text.trim()) return "skip";
      if (layer.gradient || textBlend(layer) !== "normal" || hasShadow(shapeShadow(layer))) return null;
      probe.font = textFont(layer, layer.size, extras);
      probe.textBaseline = "top";
      const lines = wrapText(layer.text.trim(), maxText, (value) => probe.measureText(value).width);
      const lineHeight = Math.round(layer.size * 1.25);
      const widths = lines.map((line) => probe.measureText(line).width);
      const widest = Math.max(0, ...widths);
      const xs = lines.map((line, index) => {
        const lineWidth = widths[index] ?? 0;
        const left = layer.align === "center" ? (widest - lineWidth) / 2 : layer.align === "right" ? widest - lineWidth : 0;
        const points = Array.from(line);
        return [...points.map((_, at) => left + probe.measureText(points.slice(0, at).join("")).width), left + lineWidth];
      });
      const baseline = -(probe.measureText(lines[0] ?? "").alphabeticBaseline ?? -layer.size * 0.8);
      return {
        kind: "text",
        name: layer.id,
        x: layer.x,
        y: layer.y,
        w: Math.max(widest, layer.size),
        h: Math.max(lines.length, 1) * lineHeight,
        lines,
        size: layer.size,
        lineHeight,
        baseline,
        xs,
        font: fonts.find((font) => font.id === layer.fontId)?.label ?? BUILTIN_FONTS[0].label,
        weight: layer.weight,
        bold: layer.weight >= BOLD_WEIGHT,
        italic: layer.italic,
        underline: layer.underline,
        align: layer.align,
        color: color(layer.color),
      };
    }
    if (layer.kind === "shape") {
      const stroke = shapeStroke(layer);
      const blurred = (layer.blurFrom ?? 0) > 0 || (layer.blurTo ?? 0) > 0 || layerBlurBottom(layer) > 0;
      if (shapeBlend(layer) !== "normal" || hasShadow(shapeShadow(layer)) || blurred || stroke.gradient) return null;
      const geometry = record((path) => traceShape(path, layer));
      if (geometry.type === "path" && geometry.commands.length === 0) return "skip";
      const opacity = layerOpacity(layer) / 100;
      return {
        kind: "shape",
        name: layer.id,
        x: layer.x,
        y: layer.y,
        w: layer.width,
        h: layer.height,
        geometry,
        fill: layer.gradient
          ? { kind: "gradient", angle: layer.gradient.angle, from: color(layer.gradient.from, opacity), to: color(layer.gradient.to, opacity) }
          : { kind: "solid", color: color(layer.color, opacity) },
        stroke: stroke.width > 0 && stroke.opacity > 0 ? { width: stroke.width, color: color(stroke.color, (stroke.opacity / 100) * opacity) } : null,
      };
    }
    if (layer.kind === "line") {
      const fade = lineFade(layer);
      if (fade.start > 0 || fade.end > 0) return null;
      return {
        kind: "line",
        name: layer.id,
        x1: layer.x,
        y1: layer.y,
        x2: layer.x2,
        y2: layer.y2,
        width: layer.stroke,
        color: color(layer.color, layerOpacity(layer) / 100),
        round: layer.cap === "round",
        start: layer.start,
        end: layer.end,
        segment: lineSegment(layer),
        heads: [
          layer.start ? arrowPolygon({ x: layer.x, y: layer.y }, { x: layer.x2, y: layer.y2 }, arrowLength(layer)) : null,
          layer.end ? arrowPolygon({ x: layer.x2, y: layer.y2 }, { x: layer.x, y: layer.y }, arrowLength(layer)) : null,
        ].filter((head): head is { x: number; y: number }[] => head !== null),
      };
    }
    if (layer.kind === "pen") {
      if (layer.points.length < 2) return "skip";
      const geometry = record((path) => tracePen(path, layer.points, layer.closed));
      const box = penBounds(layer);
      return {
        kind: "shape",
        name: layer.id,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        geometry,
        fill: layer.fill ? { kind: "solid", color: color(layer.fill) } : null,
        stroke: layer.stroke && layer.strokeWidth > 0 ? { width: layer.strokeWidth, color: color(layer.stroke) } : null,
      };
    }
    return null;
  };
  const cutout = async (layer: StudioLayer): Promise<SceneItem | null> => {
    drawCard(canvas, { ...state, color: "transparent", layers: [layer] }, imageOf, undefined, null, 1, undefined, true);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y += 1) {
      const row = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        if ((pixels[row + x * 4 + 3] ?? 0) === 0) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
    if (right < left || bottom < top) return null;
    const piece = document.createElement("canvas");
    piece.width = right - left + 1;
    piece.height = bottom - top + 1;
    piece.getContext("2d")?.drawImage(canvas, left, top, piece.width, piece.height, 0, 0, piece.width, piece.height);
    const video = layer.kind === "image" ? videoOf(layer) : null;
    const gif = layer.kind === "image" && !video ? gifOf(layer) : null;
    return {
      kind: "picture",
      name: layer.id,
      x: left,
      y: top,
      w: piece.width,
      h: piece.height,
      png: await encode(piece, "image/png"),
      ...(video ? { video } : {}),
      ...(gif ? { gif } : {}),
    };
  };
  /** Same clips the editor plays as video: tinted or blurred ones stay still there too. */
  const videoOf = (layer: ImageLayer): SceneVideo | null => (isVideoSrc(layer.src) ? playedMedia(layer) : null);
  /** An animated gif the editor plays: the HTML shows the gif itself in place. */
  const gifOf = (layer: ImageLayer): SceneVideo | null => (isMotionSrc(layer.src) && !isVideoSrc(layer.src) ? playedMedia(layer) : null);
  const playedMedia = (layer: ImageLayer): SceneVideo | null => {
    if (layer.tint || imageBlur(layer) > 0 || layerBlurBottom(layer) > 0) return null;
    const url = srcUrl(layer.src);
    const poster = imageOf(layer);
    if (!url || !poster) return null;
    const aspect = poster.naturalHeight / poster.naturalWidth;
    const height = imageLayerHeight(layer, aspect);
    return {
      url,
      play: mediaPlayOf(layer),
      box: { x: layer.x, y: layer.y, w: layer.width, h: height },
      full: uncroppedRect(layer, aspect),
      radius: Math.max(0, Math.min(layer.radius, layer.width / 2, height / 2)),
      opacity: layerOpacity(layer) / 100,
    };
  };
  /** A layer's motion for the HTML export: its square, values, and letters or still. */
  const sceneMotion = async (layer: StudioLayer): Promise<SceneMotion | null> => {
    const plan = layerMotionPlan(layer, state, layer.kind === "image" ? imageOf(layer) : null);
    if (!plan) return null;
    const { preset, setup } = plan;
    const still = setup.images[0];
    return {
      preset: preset.id,
      values: setup.values,
      square: setup.square,
      opacity: layer.kind === "image" ? layerOpacity(layer) / 100 : 1,
      ...(setup.layout ? { layout: setup.layout } : {}),
      ...(still instanceof HTMLCanvasElement ? { image: await encode(still, "image/png") } : {}),
      ...(isTextLayer(layer)
        ? { face: { font: fonts.find((font) => font.id === layer.fontId)?.label ?? BUILTIN_FONTS[0].label, weight: layer.weight, italic: layer.italic, text: setup.text } }
        : {}),
    };
  };
  const items: SceneItem[] = [];
  for (const layer of state.layers) {
    const item = native(layer);
    if (item === "skip") continue;
    const cut = item ?? (await cutout(layer));
    if (!cut) continue;
    // A text or picture with a link stays clickable in the exports.
    const link = layer.kind === "image" || isTextLayer(layer) ? layer.link : undefined;
    const placed: SceneItem = link && (cut.kind === "text" || cut.kind === "picture") ? { ...cut, link } : cut;
    const motion = placed.kind === "text" || placed.kind === "picture" ? await sceneMotion(layer) : null;
    if (motion && (placed.kind === "text" || placed.kind === "picture")) {
      // A motion plays in place of the item, so the blur entrance does not.
      items.push({ ...placed, motion });
      continue;
    }
    const mode = layer.enter === "once" || layer.enter === "loop" ? layer.enter : null;
    if (!mode) {
      items.push(placed);
      continue;
    }
    const enterGroup = enterGroupKey(state, layer.id);
    items.push(enterGroup ? { ...placed, enter: mode, enterGroup } : { ...placed, enter: mode });
  }
  const videoPlay = videoUrl && state.background?.play === "once" ? "once" : undefined;
  return { width, height, background: backgroundJpeg, ...(videoUrl ? { video: videoUrl, ...(videoPlay ? { videoPlay } : {}) } : {}), items };
}

async function prepareStill(
  state: StudioState,
  config: StudioConfig,
): Promise<{ imageOf: (layer: ImageLayer) => HTMLImageElement | null; background: BackgroundPaint | null }> {
  const { srcUrl, still, videoUrl } = studioSources(state, config);
  const loadFace = (layer: TextLayer) => {
    const family = fontStack(layer.fontId, extraFonts()).split(",")[0]?.replaceAll('"', "").trim();
    if (!family) return Promise.resolve();
    return document.fonts.load(`${layer.italic ? "italic " : ""}${layer.weight} ${layer.size}px "${family}"`);
  };
  await Promise.all(state.layers.filter(isTextLayer).map((layer) => loadFace(layer).catch(() => undefined)));
  // A video or gif layer's still is its representative frame (a Motions poster, or the middle frame); every still (PNG, PDF, PPTX, thumbnails) uses it.
  const clips = state.layers.filter((layer): layer is ImageLayer => layer.kind === "image" && isVideoSrc(layer.src));
  const gifs = state.layers.filter((layer): layer is ImageLayer => layer.kind === "image" && isMotionSrc(layer.src) && !isVideoSrc(layer.src));
  const media = new Set([...clips, ...gifs].map((layer) => srcUrl(layer.src)));
  await Promise.all([
    ...clips.map((layer) => captureVideoPoster(srcUrl(layer.src))),
    ...gifs.map((layer) => captureGifStill(srcUrl(layer.src))),
    ...studioImageUrls(state, config).filter((url) => !media.has(url)).map((url) => loadImage(url).catch(() => null)),
  ]);
  const imageOf = (layer: ImageLayer): HTMLImageElement | null => {
    const image = imageCache.get(srcUrl(layer.src));
    return image?.complete && image.naturalWidth > 0 ? image : null;
  };
  // A background video from the page folder shows its representative frame, unless the page pairs it with a picture; a Conference background has its own still.
  const pageVideo = state.background?.mode === "video" && state.background.file && !state.background.pair ? presentationFileUrl(state.background.file, config.project) : null;
  const frame = pageVideo ? await captureVideoPoster(pageVideo) : null;
  const video = videoUrl ? videoCache.get(videoUrl) : null;
  const stillImage = still ? imageCache.get(still) : undefined;
  const background =
    frame && frame.naturalWidth > 0
      ? { source: frame, width: frame.naturalWidth, height: frame.naturalHeight }
      : stillImage?.complete && stillImage.naturalWidth > 0
        ? { source: stillImage, width: stillImage.naturalWidth, height: stillImage.naturalHeight }
        : video && video.readyState >= 2 && video.videoWidth > 0
          ? { source: video, width: video.videoWidth, height: video.videoHeight }
          : null;
  return { imageOf, background };
}

async function paintStill(state: StudioState, config: StudioConfig, maxEdge: number): Promise<HTMLCanvasElement> {
  const { imageOf, background } = await prepareStill(state, config);
  const edge = Math.max(state.cardWidth, state.cardHeight);
  const scale = edge > maxEdge ? maxEdge / edge : 1;
  const canvas = document.createElement("canvas");
  drawCard(canvas, state, imageOf, undefined, background, scale, undefined, true);
  return canvas;
}

/** Paints in card coordinates. A transform on ctx scales the whole card (print PNG, video export). */
function paintCard(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  imageOf: (layer: ImageLayer) => HTMLImageElement | null,
  hiddenId: string | undefined,
  background: BackgroundPaint | null,
  skip?: ReadonlySet<string>,
  /** A still or export: layers still in the editor's entrance are painted as they end up. */
  settled = false,
): HitBox[] {
  const width = state.cardWidth;
  const height = state.cardHeight;
  const unit = Math.abs(ctx.getTransform().a) || 1;
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  roundedPath(ctx, width, height, state.radius);
  ctx.clip();
  ctx.fillStyle = state.color;
  ctx.fillRect(0, 0, width, height);
  if (background && background.width > 0 && background.height > 0) {
    const cover = coverRect(background.width, background.height, width, height);
    ctx.drawImage(background.source, cover.x, cover.y, cover.w, cover.h);
  }

  const hits: HitBox[] = [];
  const visible = (id: string) => id !== hiddenId && (settled || !enterSkip.has(id)) && !skip?.has(id);
  const maxText = Math.max(1, width - FONT_SIDE_MARGIN * 2);
  ctx.textBaseline = "top";
  const extras = extraFonts();
  const paintImage = (layer: ImageLayer): void => {
    const source = imageOf(layer);
    if (!source) {
      // A video or gif still has to be selectable before its first frame is decoded.
      if (!isMotionSrc(layer.src)) return;
      const height = imageLayerHeight(layer, 1);
      hits.push({ id: layer.id, kind: "image", x: layer.x, y: layer.y, w: layer.width, h: height });
      return;
    }
    const height = imageLayerHeight(layer, source.naturalHeight / source.naturalWidth);
    if (visible(layer.id)) {
      const radius = Math.max(0, Math.min(layer.radius, layer.width / 2, height / 2));
      const shadow = shapeShadow(layer);
      const blur = imageBlur(layer);
      const blurBottom = layerBlurBottom(layer);
      ctx.save();
      ctx.globalAlpha *= layerOpacity(layer) / 100;
      if (shadow.opacity > 0 && (shadow.size > 0 || shadow.blur > 0 || shadow.distance > 0)) {
        const offset = shadowOffset(shadow.distance);
        const ink = `rgba(0, 0, 0, ${shadow.opacity / 100})`;
        const spread = shadow.size;
        ctx.save();
        // Shadow offsets ignore the canvas transform, so a scaled card scales them by hand.
        ctx.shadowColor = ink;
        ctx.shadowBlur = shadow.blur * unit;
        ctx.shadowOffsetX = offset.x * unit;
        ctx.shadowOffsetY = offset.y * unit;
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.roundRect(layer.x - spread, layer.y - spread, layer.width + spread * 2, height + spread * 2, radius + spread);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = compositeFor(imageBlend(layer));
      const crop = layer.crop;
      const sw = source.naturalWidth;
      const sh = source.naturalHeight;
      const from = crop ? [crop.x * sw, crop.y * sh, crop.w * sw, crop.h * sh] as const : [0, 0, sw, sh] as const;
      const adjustFilter = imageAdjustFilter(imageAdjust(layer));
      const drawPhoto = (target: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
        target.save();
        target.beginPath();
        target.roundRect(x, y, w, h, radius);
        target.clip();
        target.drawImage(source, ...from, x, y, w, h);
        if (layer.tint) {
          target.globalCompositeOperation = "source-in";
          target.fillStyle = layer.tint;
          target.fillRect(x, y, w, h);
        }
        target.restore();
      };
      const drawAdjusted = (target: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
        if (!adjustFilter) {
          drawPhoto(target, x, y, w, h);
          return;
        }
        target.save();
        target.filter = adjustFilter;
        drawPhoto(target, x, y, w, h);
        target.restore();
      };
      if (blur > 0 || blurBottom > 0) {
        const amount = Math.max(blur, blurBottom);
        const pad = Math.ceil(amount * 3);
        const bw = Math.ceil(layer.width + pad * 2);
        const bh = Math.ceil(height + pad * 2);
        const sharp = effectBuffer(2, bw, bh);
        const sharpCtx = sharp.getContext("2d");
        const soft = effectBuffer(3, bw, bh);
        const softCtx = soft.getContext("2d");
        if (sharpCtx && softCtx) {
          drawAdjusted(sharpCtx, pad, pad, layer.width, height);
          if (blurBottom > 0 && blurBottom !== blur) {
            paintFadedBlur(ctx, sharp, layer.x - pad, layer.y - pad, pad, height, blur, blurBottom, "y", 3);
          } else {
            softCtx.filter = `blur(${amount}px)`;
            softCtx.drawImage(sharp, 0, 0);
            softCtx.filter = "none";
            ctx.drawImage(soft, layer.x - pad, layer.y - pad);
          }
        } else drawAdjusted(ctx, layer.x, layer.y, layer.width, height);
      } else if (layer.tint) {
        tintBuffer.width = Math.max(1, Math.ceil(layer.width * unit));
        tintBuffer.height = Math.max(1, Math.ceil(height * unit));
        const tint = tintBuffer.getContext("2d");
        if (tint) {
          tint.save();
          if (adjustFilter) tint.filter = adjustFilter;
          tint.drawImage(source, ...from, 0, 0, tintBuffer.width, tintBuffer.height);
          tint.globalCompositeOperation = "source-in";
          tint.fillStyle = layer.tint;
          tint.fillRect(0, 0, tintBuffer.width, tintBuffer.height);
          tint.restore();
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(layer.x, layer.y, layer.width, height, radius);
          ctx.clip();
          ctx.drawImage(tintBuffer, layer.x, layer.y, layer.width, height);
          ctx.restore();
        }
      } else drawAdjusted(ctx, layer.x, layer.y, layer.width, height);
      ctx.restore();
      ctx.restore();
    }
    hits.push({ id: layer.id, kind: "image", x: layer.x, y: layer.y, w: layer.width, h: height });
  };

  const paintText = (layer: TextLayer): void => {
    if (!layer.text.trim()) return;
    ctx.font = textFont(layer, layer.size, extras);
    const lines = wrapText(layer.text.trim(), maxText, (value) => ctx.measureText(value).width);
    const lineHeight = Math.round(layer.size * 1.25);
    const widths = lines.map((line) => ctx.measureText(line).width);
    const widest = Math.max(0, ...widths);
    const underline = Math.max(1, Math.round(layer.size / 16));
    const blockWidth = Math.max(widest, layer.size);
    const blockHeight = Math.max(lines.length, 1) * lineHeight;
    const glyphs = (target: CanvasRenderingContext2D, spread: number) => {
      target.lineJoin = "round";
      target.lineWidth = spread * 2;
      lines.forEach((line, index) => {
        const lineWidth = widths[index] ?? 0;
        const x = layer.x + (layer.align === "center" ? (widest - lineWidth) / 2 : layer.align === "right" ? widest - lineWidth : 0);
        const y = layer.y + index * lineHeight;
        if (spread > 0) target.strokeText(line, x, y);
        target.fillText(line, x, y);
        if (layer.underline) target.fillRect(x - spread, y + layer.size * 0.98 - spread, lineWidth + spread * 2, underline + spread * 2);
      });
    };
    if (visible(layer.id)) {
      const shadow = shapeShadow(layer);
      if (shadow.opacity > 0 && (shadow.size > 0 || shadow.blur > 0 || shadow.distance > 0)) {
        const offset = shadowOffset(shadow.distance);
        const ink = `rgba(0, 0, 0, ${shadow.opacity / 100})`;
        ctx.save();
        // Shadow offsets ignore the canvas transform, so a scaled card scales them by hand.
        ctx.shadowColor = ink;
        ctx.shadowBlur = shadow.blur * unit;
        ctx.shadowOffsetX = offset.x * unit;
        ctx.shadowOffsetY = offset.y * unit;
        ctx.fillStyle = ink;
        ctx.strokeStyle = ink;
        glyphs(ctx, shadow.size);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = compositeFor(textBlend(layer));
      ctx.fillStyle = layer.gradient ? boxGradient(ctx, layer.gradient, layer.x, layer.y, blockWidth, blockHeight) : layer.color;
      glyphs(ctx, 0);
      ctx.restore();
    }
    hits.push({
      id: layer.id,
      kind: layer.kind,
      x: layer.x,
      y: layer.y,
      w: blockWidth,
      h: blockHeight,
    });
  };

  const pathOf = (target: CanvasRenderingContext2D): DrawPath => ({
    moveTo: (x, y) => target.moveTo(x, y),
    lineTo: (x, y) => target.lineTo(x, y),
    quadraticCurveTo: (cx, cy, x, y) => target.quadraticCurveTo(cx, cy, x, y),
    bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => target.bezierCurveTo(c1x, c1y, c2x, c2y, x, y),
    closePath: () => target.closePath(),
    ellipse: (x, y, rx, ry) => target.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2),
    rect: (x, y, w, h, radius) => target.roundRect(x, y, w, h, radius),
  });
  const paintShape = (layer: ShapeLayer): void => {
    if (visible(layer.id)) {
      ctx.save();
      ctx.globalAlpha *= layerOpacity(layer) / 100;
      const shadow = shapeShadow(layer);
      const stroke = shapeStroke(layer);
      const blurFrom = clampUnit(layer.blurFrom ?? 0, LAYER_BLUR_MAX);
      const blurTo = clampUnit(layer.blurTo ?? 0, LAYER_BLUR_MAX);
      const blurBottom = layerBlurBottom(layer);
      const topBlur = blurFrom === blurTo ? blurFrom : Math.round((blurFrom + blurTo) / 2);
      const fillShape = (target: CanvasRenderingContext2D) => {
        target.beginPath();
        traceShape(pathOf(target), layer);
        target.fillStyle = layer.gradient ? boxGradient(target, layer.gradient, layer.x, layer.y, layer.width, layer.height) : layer.color;
        target.fill();
      };
      const paintStroke = (target: CanvasRenderingContext2D) => {
        if (stroke.width <= 0 || stroke.opacity <= 0) return;
        target.save();
        target.globalAlpha *= stroke.opacity / 100;
        target.lineWidth = stroke.width;
        target.lineJoin = "round";
        target.lineCap = "round";
        target.strokeStyle = stroke.gradient
          ? boxGradient(target, stroke.gradient, layer.x, layer.y, layer.width, layer.height)
          : stroke.color;
        target.beginPath();
        traceShape(pathOf(target), layer);
        target.stroke();
        target.restore();
      };
      if (shadow.opacity > 0 && (shadow.size > 0 || shadow.blur > 0 || shadow.distance > 0)) {
        const offset = shadowOffset(shadow.distance);
        const ink = `rgba(0, 0, 0, ${shadow.opacity / 100})`;
        const spread = shadow.size * 2 + stroke.width;
        ctx.save();
        // Shadows ignore the canvas transform, so a scaled card scales them by hand.
        ctx.shadowColor = ink;
        ctx.shadowBlur = shadow.blur * unit;
        ctx.shadowOffsetX = offset.x * unit;
        ctx.shadowOffsetY = offset.y * unit;
        ctx.fillStyle = ink;
        ctx.strokeStyle = ink;
        ctx.lineJoin = "round";
        ctx.lineWidth = spread;
        ctx.beginPath();
        traceShape(pathOf(ctx), layer);
        if (spread > 0) ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = compositeFor(shapeBlend(layer));
      if (blurBottom > 0 && blurBottom !== topBlur) {
        const amount = Math.max(topBlur, blurBottom);
        const pad = Math.ceil(amount * 3) + 4;
        const left = Math.max(0, Math.floor(layer.x - pad));
        const top = Math.max(0, Math.floor(layer.y - pad));
        const right = Math.min(width, Math.ceil(layer.x + layer.width + pad));
        const bottomEdge = Math.min(height, Math.ceil(layer.y + layer.height + pad));
        const bw = Math.max(1, right - left);
        const bh = Math.max(1, bottomEdge - top);
        const sharp = effectBuffer(0, bw, bh);
        const sharpCtx = sharp.getContext("2d");
        if (!sharpCtx) {
          fillShape(ctx);
          paintStroke(ctx);
        } else {
          sharpCtx.save();
          sharpCtx.translate(-left, -top);
          fillShape(sharpCtx);
          paintStroke(sharpCtx);
          sharpCtx.restore();
          paintFadedBlur(ctx, sharp, left, top, layer.y - top, layer.height, topBlur, blurBottom, "y", 1);
        }
      } else if (blurFrom === 0 && blurTo === 0) {
        fillShape(ctx);
        paintStroke(ctx);
      } else if (blurFrom === blurTo) {
        const pad = Math.ceil(blurFrom * 3) + 4;
        const left = Math.max(0, Math.floor(layer.x - pad));
        const top = Math.max(0, Math.floor(layer.y - pad));
        const right = Math.min(width, Math.ceil(layer.x + layer.width + pad));
        const bottom = Math.min(height, Math.ceil(layer.y + layer.height + pad));
        const bw = Math.max(1, right - left);
        const bh = Math.max(1, bottom - top);
        const sharp = effectBuffer(0, bw, bh);
        const soft = effectBuffer(1, bw, bh);
        const sharpCtx = sharp.getContext("2d");
        const softCtx = soft.getContext("2d");
        if (!sharpCtx || !softCtx) {
          fillShape(ctx);
          paintStroke(ctx);
        } else {
          sharpCtx.save();
          sharpCtx.translate(-left, -top);
          fillShape(sharpCtx);
          paintStroke(sharpCtx);
          sharpCtx.restore();
          softCtx.filter = `blur(${blurFrom}px)`;
          softCtx.drawImage(sharp, 0, 0);
          softCtx.filter = "none";
          ctx.drawImage(soft, left, top);
        }
      } else {
        const pad = Math.ceil(Math.max(blurFrom, blurTo) * 2) + 4;
        const left = Math.max(0, Math.floor(layer.x - pad));
        const top = Math.max(0, Math.floor(layer.y - pad));
        const right = Math.min(width, Math.ceil(layer.x + layer.width + pad));
        const bottom = Math.min(height, Math.ceil(layer.y + layer.height + pad));
        const bw = Math.max(1, right - left);
        const bh = Math.max(1, bottom - top);
        const sharp = effectBuffer(0, bw, bh);
        const sharpCtx = sharp.getContext("2d");
        if (!sharpCtx) fillShape(ctx);
        else {
          sharpCtx.save();
          sharpCtx.translate(-left, -top);
          fillShape(sharpCtx);
          sharpCtx.restore();
          ctx.drawImage(sharp, left, top);
          const localX = layer.x - left;
          for (let index = 0; index < BLUR_STEPS; index += 1) {
            const t = index / (BLUR_STEPS - 1);
            const radius = blurFrom + (blurTo - blurFrom) * t;
            if (radius < 0.5) continue;
            const blurred = effectBuffer(1, bw, bh);
            const blurredCtx = blurred.getContext("2d");
            if (!blurredCtx) continue;
            blurredCtx.filter = `blur(${radius}px)`;
            blurredCtx.drawImage(sharp, 0, 0);
            blurredCtx.filter = "none";
            blurredCtx.globalCompositeOperation = "destination-in";
            const mask = blurredCtx.createLinearGradient(localX, 0, localX + layer.width, 0);
            for (const [at, alpha] of blurMask(index, BLUR_STEPS)) mask.addColorStop(at, `rgba(0, 0, 0, ${alpha})`);
            blurredCtx.fillStyle = mask;
            blurredCtx.fillRect(0, 0, bw, bh);
            blurredCtx.globalCompositeOperation = "source-over";
            ctx.drawImage(blurred, left, top);
          }
        }
        paintStroke(ctx);
      }
      ctx.restore();
      ctx.restore();
    }
    hits.push({ id: layer.id, kind: "shape", x: layer.x, y: layer.y, w: layer.width, h: layer.height });
  };
  const paintLine = (layer: LineLayer): void => {
    if (visible(layer.id)) {
      ctx.save();
      ctx.globalAlpha *= layerOpacity(layer) / 100;
      const drawLine = (target: CanvasRenderingContext2D) => {
        const segment = lineSegment(layer);
        target.beginPath();
        target.strokeStyle = layer.color;
        target.fillStyle = layer.color;
        target.lineWidth = layer.stroke;
        target.lineCap = layer.cap;
        target.moveTo(segment.x1, segment.y1);
        target.lineTo(segment.x2, segment.y2);
        target.stroke();
        const length = arrowLength(layer);
        const heads = [
          layer.start ? arrowPolygon({ x: layer.x, y: layer.y }, { x: layer.x2, y: layer.y2 }, length) : null,
          layer.end ? arrowPolygon({ x: layer.x2, y: layer.y2 }, { x: layer.x, y: layer.y }, length) : null,
        ];
        for (const points of heads) {
          const tip = points?.[0];
          if (!points || !tip) continue;
          target.beginPath();
          target.moveTo(tip.x, tip.y);
          for (const point of points.slice(1)) target.lineTo(point.x, point.y);
          target.closePath();
          target.fill();
        }
      };
      const fade = lineFade(layer);
      const span = Math.hypot(layer.x2 - layer.x, layer.y2 - layer.y);
      if ((fade.start <= 0 && fade.end <= 0) || span < 1) drawLine(ctx);
      else {
        const box = lineBounds(layer);
        const pad = 4;
        const left = Math.floor(box.x - pad);
        const top = Math.floor(box.y - pad);
        const bw = Math.max(1, Math.ceil(box.x + box.w + pad) - left);
        const bh = Math.max(1, Math.ceil(box.y + box.h + pad) - top);
        const buffer = effectBuffer(4, bw, bh);
        const faded = buffer.getContext("2d");
        if (!faded) drawLine(ctx);
        else {
          faded.save();
          faded.translate(-left, -top);
          drawLine(faded);
          faded.restore();
          faded.globalCompositeOperation = "destination-in";
          const mask = faded.createLinearGradient(layer.x - left, layer.y - top, layer.x2 - left, layer.y2 - top);
          for (const stop of lineFadeStops(fade.start, fade.end)) mask.addColorStop(stop.offset, `rgba(0, 0, 0, ${stop.alpha})`);
          faded.fillStyle = mask;
          faded.fillRect(0, 0, bw, bh);
          faded.globalCompositeOperation = "source-over";
          ctx.drawImage(buffer, left, top);
        }
      }
      ctx.restore();
    }
    const box = lineBounds(layer);
    hits.push({ id: layer.id, kind: "line", x: box.x, y: box.y, w: box.w, h: box.h });
  };
  const paintPen = (layer: PenLayer): void => {
    if (visible(layer.id) && layer.points.length > 0) {
      ctx.beginPath();
      tracePen(pathOf(ctx), layer.points, layer.closed);
      if (layer.fill) {
        ctx.fillStyle = layer.fill;
        ctx.fill();
      }
      if (layer.stroke && layer.strokeWidth > 0) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.strokeWidth;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }
    const box = penBounds(layer);
    hits.push({ id: layer.id, kind: "pen", x: box.x, y: box.y, w: box.w, h: box.h });
  };

  for (const layer of state.layers) {
    if (layer.kind === "image") paintImage(layer);
    else if (layer.kind === "shape") paintShape(layer);
    else if (layer.kind === "line") paintLine(layer);
    else if (layer.kind === "pen") paintPen(layer);
    else paintText(layer);
  }
  ctx.restore();
  return hits;
}

function bytesBlob(bytes: Uint8Array, type: string): Blob {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Blob([copy], { type });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Large files are still being read when click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, filename);
  }, "image/png");
}

function pngWithin(canvas: HTMLCanvasElement, maxEdge: number): Promise<Blob> {
  const longest = Math.max(canvas.width, canvas.height);
  const source = longest <= maxEdge ? canvas : scaleCanvas(canvas, maxEdge / longest);
  return new Promise((resolve, reject) => {
    source.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png"))), "image/png");
  });
}

function scaleCanvas(canvas: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const scaled = document.createElement("canvas");
  scaled.width = Math.max(1, Math.round(canvas.width * scale));
  scaled.height = Math.max(1, Math.round(canvas.height * scale));
  scaled.getContext("2d")?.drawImage(canvas, 0, 0, scaled.width, scaled.height);
  return scaled;
}

async function paintForeignObject(
  canvas: HTMLCanvasElement,
  srcdoc: string,
  width: number,
  height: number,
): Promise<void> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${srcdoc}</foreignObject></svg>`;
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
    imageCache.delete(url);
  }
}

let previewObserver: ResizeObserver | null = null;
let stopPresentFit: (() => void) | null = null;

/** A scrollbar that floats over the content and shows only while scrolling. Returns its re-place function. */
function overlayScrollbar(scroller: HTMLElement, thumb: HTMLElement, host: HTMLElement): () => void {
  let hideTimer = 0;
  const place = () => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    if (max <= 1) {
      thumb.hidden = true;
      return;
    }
    thumb.hidden = false;
    const thumbHeight = Math.max(32, (scroller.clientHeight / scroller.scrollHeight) * scroller.clientHeight);
    const travel = Math.max(0, scroller.clientHeight - thumbHeight);
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${(scroller.scrollTop / max) * travel}px)`;
  };
  scroller.addEventListener("scroll", () => {
    place();
    host.classList.add("is-scrolling");
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => host.classList.remove("is-scrolling"), 700);
  });
  place();
  return place;
}

const THEME_DRAG = "application/x-ax-studio-image";
const PASTE_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

/** Files on a paste. `files` wins when the browser fills it; screenshots often arrive only as items. */
function clipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const listed = [...data.files];
  if (listed.length > 0) return listed;
  return [...data.items].flatMap((item) => {
    if (item.kind !== "file") return [];
    const file = item.getAsFile();
    return file ? [file] : [];
  });
}

/** A clipboard image often has no filename. The page folder only accepts a known extension. */
function namedPasteFile(file: File, index: number): File | null {
  const base = file.name.split(/[/\\]/).pop() ?? "";
  if (/^(?!\.)[^/\\]+\.(png|jpe?g|webp|gif|svg|avif|mp4|webm|mov)$/i.test(base)) return file;
  const ext = PASTE_EXT[file.type];
  if (!ext) return null;
  return new File([file], `paste-${Date.now().toString(36)}-${index}.${ext}`, { type: file.type });
}
const STEP = 2;
const STEP_SHIFT = 10;
const DRAW_TOOLS = [
  { id: "select", label: "선택", path: "M6 4.5v12.2l2.7-2.7 3.4 5.3 1.7-1.1-3.4-5.2H17z" },
  { id: "ellipse", label: "원", path: "M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0" },
  { id: "rect", label: "사각형", path: "M6 6h12v12H6z" },
  { id: "triangle", label: "삼각형", path: "M12 5 19 19H5z" },
  { id: "star", label: "별", path: "M12 4.5 14.2 9.6 19.7 10.1 15.5 13.8 16.7 19.2 12 16.4 7.3 19.2 8.5 13.8 4.3 10.1 9.8 9.6z" },
  { id: "line", label: "선", path: "M5 12h14" },
  { id: "pen", label: "펜", path: "M15.5 4.5 19.5 8.5 8 20H4v-4z" },
  { id: "text", label: "텍스트", path: "M6 6h12M12 6v13" },
] as const;
const drawIcon = (path: string) =>
  `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" /></svg>`;

function stepButtons(name: string): string {
  return `<span class="studio__steps">
                <button type="button" class="studio__step" data-step="-1" aria-label="${name} 줄이기" title="${STEP}px 줄이기 · Shift ${STEP_SHIFT}px">−</button>
                <button type="button" class="studio__step" data-step="1" aria-label="${name} 키우기" title="${STEP}px 키우기 · Shift ${STEP_SHIFT}px">+</button>
              </span>`;
}

const TEXT_TOGGLES = [
  { style: "bold", label: "볼드", glyph: "B" },
  { style: "italic", label: "이탤릭", glyph: "I" },
  { style: "underline", label: "밑줄", glyph: "U" },
] as const;
const ALIGN_LABELS: Record<TextAlign, string> = { left: "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬" };
const ALIGN_PATHS: Record<TextAlign, string> = {
  left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  right: "M4 6h16M10 10h10M4 14h16M10 18h10",
};

const LAYER_ALIGN_LABELS: Record<LayerAlign, string> = {
  left: "왼쪽 정렬",
  hcenter: "수평 가운데 정렬",
  right: "오른쪽 정렬",
  top: "위쪽 정렬",
  vcenter: "수직 가운데 정렬",
  bottom: "아래쪽 정렬",
  hspace: "가로 균등 정렬",
  vspace: "세로 균등 정렬",
};
const LAYER_ALIGN_PATHS: Record<LayerAlign, string> = {
  left: "M4 3v18M8 6h11v4H8zM8 14h7v4H8z",
  hcenter: "M12 3v18M6 6h12v4H6zM8.5 14h7v4h-7z",
  right: "M20 3v18M5 6h11v4H5zM9 14h7v4H9z",
  top: "M3 4h18M6 8h4v11H6zM14 8h4v7h-4z",
  vcenter: "M3 12h18M6 6h4v12H6zM14 8.5h4v7h-4z",
  bottom: "M3 20h18M6 5h4v11H6zM14 9h4v7h-4z",
  hspace: "M4 3v18M20 3v18M9.5 7h5v10h-5z",
  vspace: "M3 4h18M3 20h18M7 9.5h10v5H7z",
};
const layerAlignButton = (align: LayerAlign) =>
  `<button type="button" class="studio__zoom-btn" data-layer-align="${align}" aria-label="${LAYER_ALIGN_LABELS[align]}" title="${LAYER_ALIGN_LABELS[align]}"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${LAYER_ALIGN_PATHS[align]}" /></svg></button>`;

type TextToggle = (typeof TEXT_TOGGLES)[number]["style"];

function styleOn(layer: TextLayer, style: TextToggle): boolean {
  return style === "bold" ? isBold(layer) : layer[style];
}

function weightOptions(weight: number): string {
  return TEXT_WEIGHTS.map(
    (item) => `<option value="${item.value}"${item.value === weight ? " selected" : ""}>${item.label} · ${item.value}</option>`,
  ).join("");
}

function blendOptions(current: ShapeBlend): string {
  return SHAPE_BLENDS.map(
    (blend) => `<option value="${blend}"${blend === current ? " selected" : ""}>${BLEND_LABELS[blend]}</option>`,
  ).join("");
}

function textBlendField(kind: TextKind, name: string, layer: TextLayer): string {
  return `
          <div class="studio__field">
            <label for="studio-${kind}-blend">${name} 블렌딩</label>
            <select id="studio-${kind}-blend" class="studio__control">${blendOptions(textBlend(layer))}</select>
          </div>`;
}

function imageBlendField(layer: ImageLayer): string {
  return `
          <div class="studio__field">
            <label for="studio-image-blend">이미지 블렌딩</label>
            <select id="studio-image-blend" class="studio__control">${blendOptions(imageBlend(layer))}</select>
          </div>`;
}

function textStyleControls(kind: TextKind, name: string, layer: TextLayer): string {
  const pressed = (on: boolean) => `aria-pressed="${on ? "true" : "false"}"`;
  const toggles = TEXT_TOGGLES.map(
    (item) =>
      `<button type="button" class="studio__style-btn studio__style-btn--${item.style}" data-text-kind="${kind}" data-text-style="${item.style}" ${pressed(styleOn(layer, item.style))} aria-label="${name} ${item.label}" title="${item.label}">${item.glyph}</button>`,
  ).join("");
  const aligns = TEXT_ALIGNS.map(
    (align) =>
      `<button type="button" class="studio__style-btn" data-text-kind="${kind}" data-text-align="${align}" ${pressed(layer.align === align)} aria-label="${name} ${ALIGN_LABELS[align]}" title="${ALIGN_LABELS[align]}"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ALIGN_PATHS[align]}" /></svg></button>`,
  ).join("");
  return `
          <div class="studio__field">
            <span id="studio-${kind}-style-label">${name} 스타일</span>
            <div class="studio__text-style" role="group" aria-labelledby="studio-${kind}-style-label">
              <div class="studio__style-set">${toggles}</div>
              <div class="studio__style-set">${aligns}</div>
            </div>
          </div>`;
}

export type StudioSource = { src: string; url: string; thumb: string; label: string; kind: "theme" | "speaker" | "logo" | "video" };
export type StudioSourceGroup = { id: string; label: string; items: StudioSource[]; hidden?: boolean };
/** What differs between Online Studio and Conference. The editor itself is shared. */
export type StudioConfig = {
  id: "presentation";
  /** Undo stack id. Presentation uses one stack per page. */
  historyKey?: string;
  /** Presentation page whose folder fills the control panel. */
  pageId?: string;
  /** Presentation project whose page folders hold the page files (pres: sources). */
  project?: string;
  presets: readonly StudioPreset[];
  groups: StudioSourceGroup[];
  conference: ConferenceIndex | null;
};

/** The Slide size and the conference speakers and logos as sources, which conf: layers read. */
export function conferenceStudioConfig(index: ConferenceIndex): StudioConfig {
  const source = (kind: StudioSource["kind"]) => (item: ConferenceIndex["speakers"][number]): StudioSource => ({
    src: conferenceSrc(item),
    url: assetUrl(item.path),
    thumb: assetUrl(item.thumbPath),
    label: item.label,
    kind,
  });
  return {
    id: "presentation",
    presets: CONFERENCE_PRESETS,
    groups: [
      { id: "speaker", label: "Speecher", items: index.speakers.map(source("speaker")) },
      { id: "logo", label: "SVG", items: index.logos.map(source("logo")) },
    ],
    conference: index,
  };
}

type ThemeInk = "dark" | "light" | "mixed";

/** Ink of a logo thumbnail. Dark and light marks follow the UI mode; mixed art stays in its own colors on a middle plate. */
function themeInk(img: HTMLImageElement): ThemeInk | null {
  if (!img.naturalWidth) return null;
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  let data: Uint8ClampedArray;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }
  let dark = 0;
  let light = 0;
  let chromatic = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 16) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 28) {
      chromatic += 1;
      continue;
    }
    const lum = (r + g + b) / 3;
    if (lum < 80) dark += 1;
    else if (lum > 190) light += 1;
  }
  const opaque = dark + light + chromatic;
  if (opaque < 20) return null;
  if (chromatic / opaque > 0.12) return "mixed";
  if (dark > light * 3 && dark > opaque * 0.55) return "dark";
  if (light > dark * 3 && light > opaque * 0.55) return "light";
  return "mixed";
}

function markThemeInk(root: ParentNode): void {
  for (const img of root.querySelectorAll<HTMLImageElement>(".studio__theme--logo img, .studio__theme--mark img")) {
    const apply = () => {
      const button = img.parentElement;
      if (!button) return;
      button.classList.remove("is-ink-dark", "is-ink-light", "is-ink-mixed");
      const ink = themeInk(img);
      if (ink) button.classList.add(`is-ink-${ink}`);
    };
    if (img.complete && img.naturalWidth) apply();
    else img.addEventListener("load", apply, { once: true });
  }
}

function sourceButton(
  src: string,
  image: string,
  label: string,
  activeSrc: string,
  kind: StudioSource["kind"] = "theme",
): string {
  const selected = src === activeSrc;
  const svg = /\.svg(?:$|[?#])/i.test(src) || /\.svg(?:$|[?#])/i.test(image) || /\.svg(?:$|[?#])/i.test(label);
  const variant = kind === "theme" ? (svg ? "mark" : "") : kind;
  const media = kind === "video"
    ? `<video src="${escapeHtml(image)}" muted playsinline preload="metadata" draggable="false"></video>`
    : `<img src="${escapeHtml(image)}" alt="${escapeHtml(label)}" draggable="false" />`;
  return `
      <button
        type="button"
        class="studio__theme${variant ? ` studio__theme--${variant}` : ""}"
        role="radio"
        data-theme-slug="${escapeHtml(src)}"
        aria-checked="${selected ? "true" : "false"}"
        tabindex="${selected ? "0" : "-1"}"
        title="${escapeHtml(label)}"
        draggable="true"
      >
        ${media}
      </button>
    `;
}

function themeOptions(config: StudioConfig, activeSrc: string): string {
  const option = (src: string, image: string, label: string, kind: StudioSource["kind"] = "theme") =>
    sourceButton(src, image, label, activeSrc, kind);
  const add = `<button type="button" class="studio__theme studio__theme--add" id="studio-theme-add" aria-label="이미지 추가" title="이미지 추가">+</button>`;
  const visible = config.groups.filter((group) => !group.hidden);
  return visible
    .map((group, index) => {
      const last = index === visible.length - 1;
      const labelId = index === 0 ? "studio-theme-label" : `studio-theme-label-${group.id}`;
      const items = group.items.map((item) => option(item.src, item.thumb, item.label, item.kind));
      return `
          <div class="studio__field">
            <span id="${labelId}">${escapeHtml(group.label)}</span>
            <div class="studio__themes" role="radiogroup" aria-labelledby="${labelId}">${[...items, ...(last ? [add] : [])].join("")}</div>
          </div>`;
    })
    .join("");
}

function libraryOptions(activeSrc: string): string {
  const hit = graphicLibrary.some((item) => item.src === activeSrc);
  return graphicLibrary
    .map((item, index) => {
      const button = sourceButton(item.src, item.thumb, item.label, activeSrc, item.kind);
      if (hit || index !== 0) return button;
      return button.replace('tabindex="-1"', 'tabindex="0"');
    })
    .join("");
}

const pauseIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14"/><path d="M16 5v14"/></svg>`;
const playIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>`;

export function renderStudio(state: StudioState, config: StudioConfig): string {
  const blankInk = rgbToHex(0, 0, 0);
  const gradientControls = (prefix: string, label: string) => `
            <button type="button" class="studio__style-btn studio__style-btn--wide" id="${prefix}-gradient-toggle" aria-pressed="false">그라데이션</button>
          </div>
          <div id="${prefix}-gradient" hidden>
            <div class="studio__field">
              <label for="${prefix}-end">${label} 끝 색</label>
              <div class="studio__color">
                <input id="${prefix}-end" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="${label} 그라데이션 끝 색" />
                <input id="${prefix}-end-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="${label} 그라데이션 끝 색 hex" />
              </div>
            </div>
            <div class="studio__field">
              <label for="${prefix}-angle">${label} 각도</label>
              <div class="studio__radius">
                <input id="${prefix}-angle" type="range" min="0" max="360" step="1" value="0" />
                ${stepButtons(`${label} 각도`)}
                <input id="${prefix}-angle-number" class="studio__control studio__control--number" type="number" min="0" max="360" step="1" value="0" aria-label="${label} 각도 수치" />
              </div>
            </div>
          </div>`;
  const shadowRow = (id: string, label: string, max: number, value = 0) => `
            <div class="studio__field">
              <label for="${id}">${label}</label>
              <div class="studio__radius">
                <input id="${id}" type="range" min="0" max="${max}" step="1" value="${value}" />
                ${stepButtons(label)}
                <input id="${id}-number" class="studio__control studio__control--number" type="number" min="0" max="${max}" step="1" value="${value}" aria-label="${label} 수치" />
              </div>
            </div>`;
  const signedRow = (id: string, label: string, min: number, max: number) => `
            <div class="studio__field">
              <label for="${id}">${label}</label>
              <div class="studio__radius">
                <input id="${id}" type="range" min="${min}" max="${max}" step="1" value="0" />
                ${stepButtons(label)}
                <input id="${id}-number" class="studio__control studio__control--number" type="number" min="${min}" max="${max}" step="1" value="0" aria-label="${label} 수치" />
              </div>
            </div>`;
  const title = firstLayer(state, "title") ?? placeholderLayer(state, "title");
  const body = firstLayer(state, "body") ?? placeholderLayer(state, "body");
  const image = firstLayer(state, "image") ?? placeholderLayer(state, "image");
  const themes = themeOptions(config, image.src);
  const showAssets = graphicLibrary.length > 0;
  const assetsPanel = showAssets
    ? `<div id="studio-panel-assets" role="tabpanel" aria-labelledby="studio-tab-assets" hidden>
          <div class="studio__field">
            <span id="studio-assets-label">그래픽 라이브러리</span>
            <div class="studio__themes" id="studio-assets" role="radiogroup" aria-labelledby="studio-assets-label">${libraryOptions(image.src)}</div>
          </div>
        </div>`
    : "";
  const backgroundField = config.conference
    ? `
          <div class="studio__field" id="studio-background-field">
            <span id="studio-background-label">배경</span>
            <div class="studio__text-style" role="group" aria-labelledby="studio-background-label">
              <button type="button" class="studio__style-btn studio__style-btn--wide" data-background-mode="image" aria-pressed="true">이미지</button>
              <button type="button" class="studio__style-btn studio__style-btn--wide" data-background-mode="video" aria-pressed="false">동영상</button>
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-background-clear" hidden>삭제</button>
            </div>
          </div>`
    : "";
  const logoColorField = config.conference
    ? `
          <div class="studio__field" id="studio-tint-field" hidden>
            <label for="studio-tint">로고 색</label>
            <div class="studio__color">
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-tint-original" aria-pressed="true">원래 색</button>
              <input id="studio-tint" class="studio__color-picker studio__color-picker--text" type="color" value="${rgbToHex(255, 255, 255)}" aria-label="로고 색 피커" />
              <input id="studio-tint-hex" class="studio__control" type="text" value="${rgbToHex(255, 255, 255)}" spellcheck="false" aria-label="로고 색 hex" />
            </div>
          </div>`
    : "";
  const conferenceActions = config.conference
    ? `
            <button type="button" class="studio__zoom-btn" id="studio-video-toggle" aria-label="일시정지" title="일시정지" hidden>${pauseIcon}</button>
            <button type="button" class="button button--secondary" id="studio-video" hidden>동영상</button>
            <button type="button" class="button button--secondary" id="studio-gif" hidden title="동영상 한 바퀴를 GIF로 받습니다. 재생이 반복이면 GIF도 반복되고, 1회면 한 번만 재생됩니다. 긴 변은 ${GIF_LONG_EDGE}px까지입니다.">GIF 다운로드</button>`
    : "";
  const designSelected = state.panel === "design";
  const fonts = fontChoices();
  const fontMax = maxFontSize(state.cardWidth);
  const fontOptions = (selected: string) =>
    fonts
      .map(
        (font) =>
          `<option value="${escapeHtml(font.id)}"${font.id === selected ? " selected" : ""}>${escapeHtml(font.label)}</option>`,
      )
      .join("");

  const undoIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;
  const redoIcon = `<svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>`;

  const controlsOpen = presentationControlsOpen();
  const drawButtons = DRAW_TOOLS.map(
    (tool) =>
      `<button type="button" class="studio__draw-btn" data-draw="${tool.id}" aria-label="${tool.label}" title="${tool.label}"${tool.id === "select" ? ' aria-pressed="true"' : tool.id === "pen" ? ' aria-pressed="false"' : ""}>${drawIcon(tool.path)}</button>`,
  ).join("");
  const alignBar = `
        <div class="studio__align" id="studio-align" role="toolbar" aria-label="도형과 정렬">
          <div class="studio__draw" role="group" aria-label="도형">${drawButtons}</div><span class="studio__align-divider" aria-hidden="true"></span>
          ${LAYER_ALIGNS.map(layerAlignButton).join("")}
          <span class="studio__align-divider" aria-hidden="true"></span>
          ${LAYER_DISTRIBUTES.map(layerAlignButton).join("")}
          <span class="studio__align-divider" id="studio-image-adjust-divider" hidden></span>
          <button type="button" class="studio__zoom-btn" id="studio-image-adjust-btn" aria-label="이미지 수정" title="이미지 수정" aria-pressed="false" hidden><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M8 16v4"/></svg></button>
          <span class="studio__align-divider" aria-hidden="true"></span><button type="button" class="studio__zoom-btn" id="studio-add-page" aria-label="페이지 추가" title="페이지 추가"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg></button><button type="button" class="studio__zoom-btn" id="studio-deck-export" aria-label="전체 다운로드" title="전체 다운로드"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg></button><span class="studio__align-divider" aria-hidden="true"></span><button type="button" class="studio__zoom-btn" id="studio-present" aria-label="프레젠테이션" title="프레젠테이션"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5"/><path d="M15 4h5v5"/><path d="M20 15v5h-5"/><path d="M9 20H4v-5"/></svg></button>
        </div>`;
  const panelToggle = `<button type="button" class="studio__panel-toggle" id="studio-panel-toggle" aria-expanded="${controlsOpen ? "true" : "false"}" aria-controls="studio-controls" aria-label="${controlsOpen ? "컨트롤 패널 접기" : "컨트롤 패널 펼치기"}" title="${controlsOpen ? "컨트롤 패널 접기" : "컨트롤 패널 펼치기"}"><svg class="studio__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6"/></svg></button>`;

  return `
    <div class="studio-view">
    <div class="studio-devices studio-devices--tools">${alignBar}</div>
    <div class="studio-device-frame">
    <div class="studio-device" id="studio-device" data-device="desktop" data-framed="false">
    <section class="studio" data-controls="${controlsOpen ? "open" : "closed"}" style="--studio-controls-width:${state.controlsWidth}px">
      <div class="studio__controls-wrap">
      <form class="studio__controls" id="studio-controls">
        <div class="studio__tabs" role="tablist" aria-label="컨트롤 패널">
          <button type="button" class="studio__tab" role="tab" id="studio-tab-design" aria-controls="studio-panel-design" aria-selected="${designSelected ? "true" : "false"}" tabindex="${designSelected ? "0" : "-1"}">Design</button>
          <button type="button" class="studio__tab" role="tab" id="studio-tab-code" aria-controls="studio-panel-code" aria-selected="${designSelected ? "false" : "true"}" tabindex="${designSelected ? "-1" : "0"}">Code</button>
          ${showAssets ? `<button type="button" class="studio__tab" role="tab" id="studio-tab-assets" aria-controls="studio-panel-assets" aria-selected="false" tabindex="-1">Assets</button>` : ""}
        </div>
        <div class="studio__panel-host">
        <div class="studio__panel-scroll" id="studio-panel-scroll">
        <div id="studio-panel-design" role="tabpanel" aria-labelledby="studio-tab-design"${designSelected ? "" : " hidden"}>
          <div class="studio__field" id="studio-enter-field" hidden>
            <span id="studio-enter-label">블러로 나타나기</span>
            <div class="studio__text-style" role="group" aria-labelledby="studio-enter-label">
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-enter-once" aria-pressed="false">1회</button>
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-enter-loop" aria-pressed="false">반복</button>
            </div>
          </div>
          <div class="studio__field" id="studio-motion-field" hidden>
            <span id="studio-motion-label">재생</span>
            <div class="studio__text-style" role="group" aria-labelledby="studio-motion-label">
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-motion-once" aria-pressed="false">1회</button>
              <button type="button" class="studio__style-btn studio__style-btn--wide" id="studio-motion-loop" aria-pressed="false">반복</button>
            </div>
          </div>
          ${backgroundField}
          <div class="studio__field" id="studio-shape-size-field" hidden>
            <label for="studio-shape-size">도형 크기</label>
            <div class="studio__radius">
              <input id="studio-shape-size" type="range" min="${SHAPE_MIN}" max="${SHAPE_MAX}" step="1" value="${SHAPE_MIN}" />
              ${stepButtons("도형 크기")}
              <input id="studio-shape-size-number" class="studio__control studio__control--number" type="number" min="${SHAPE_MIN}" max="${SHAPE_MAX}" step="1" value="${SHAPE_MIN}" aria-label="도형 크기 수치" />
            </div>
          </div>
          <div class="studio__field" id="studio-shape-radius-field" hidden>
            <label for="studio-shape-radius">도형 radius</label>
            <div class="studio__radius">
              <input id="studio-shape-radius" type="range" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="0" />
              ${stepButtons("도형 radius")}
              <input id="studio-shape-radius-number" class="studio__control studio__control--number" type="number" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="0" aria-label="도형 radius 수치" />
            </div>
          </div>
          <div class="studio__field" id="studio-shape-color-field" hidden>
            <label for="studio-shape-color">도형 색</label>
            <div class="studio__color">
              <input id="studio-shape-color" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="도형 색 피커" />
              <input id="studio-shape-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="도형 색 hex" />
              ${gradientControls("studio-shape", "도형")}
          </div>
          <div id="studio-shape-stroke" hidden>
            <div class="studio__sliders">
            ${shadowRow("studio-stroke-width", "선 두께", LINE_WIDTH_MAX)}
            ${shadowRow("studio-stroke-opacity", "선 투명도", 100)}
            </div>
            <div class="studio__field">
              <label for="studio-stroke-color">선 색</label>
              <div class="studio__color">
                <input id="studio-stroke-color" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="선 색 피커" />
                <input id="studio-stroke-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="선 색 hex" />
                ${gradientControls("studio-stroke", "선")}
            </div>
          </div>
          <div id="studio-shape-effects" hidden>
            <div class="studio__sliders">
            ${shadowRow("studio-shape-opacity", "도형 투명도", 100, 100).replace('class="studio__field"', 'class="studio__field studio__field--span"')}
            ${shadowRow("studio-shape-blur", "레이어 블러", LAYER_BLUR_MAX)}
            ${shadowRow("studio-shape-blur-bottom", "하단 블러", LAYER_BLUR_MAX)}
            ${shadowRow("studio-shadow-size", "그림자 크기", SHADOW_SIZE_MAX)}
            ${shadowRow("studio-shadow-blur", "그림자 블러", SHADOW_BLUR_MAX)}
            ${shadowRow("studio-shadow-distance", "그림자 거리", SHADOW_DISTANCE_MAX)}
            ${shadowRow("studio-shadow-opacity", "그림자 투명도", 100)}
            </div>
            <div class="studio__field">
              <label for="studio-shape-blend">블렌딩</label>
              <select id="studio-shape-blend" class="studio__control">${SHAPE_BLENDS.map((blend) => `<option value="${blend}">${BLEND_LABELS[blend]}</option>`).join("")}</select>
            </div>
          </div>
          <div id="studio-line-fields" hidden>
            <div class="studio__sliders">
            ${shadowRow("studio-line-opacity", "선 투명도", 100, 100).replace('class="studio__field"', 'class="studio__field studio__field--span"')}
            <div class="studio__field">
              <label for="studio-line-width">선 두께</label>
              <div class="studio__radius">
                <input id="studio-line-width" type="range" min="${LINE_WIDTH_MIN}" max="${LINE_WIDTH_MAX}" step="1" value="${LINE_WIDTH_DEFAULT}" />
                ${stepButtons("선 두께")}
                <input id="studio-line-width-number" class="studio__control studio__control--number" type="number" min="${LINE_WIDTH_MIN}" max="${LINE_WIDTH_MAX}" step="1" value="${LINE_WIDTH_DEFAULT}" aria-label="선 두께 수치" />
              </div>
            </div>
            ${shadowRow("studio-line-fade", "전체 페이드", 100)}
            ${shadowRow("studio-line-fade-start", "왼쪽 페이드", 100)}
            ${shadowRow("studio-line-fade-end", "오른쪽 페이드", 100)}
            </div>
            <div class="studio__field">
              <span id="studio-line-cap-label">선 끝</span>
              <div class="studio__text-style" role="group" aria-labelledby="studio-line-cap-label">
                <button type="button" class="studio__style-btn studio__style-btn--wide" data-line-cap="butt" aria-pressed="true">딱딱</button>
                <button type="button" class="studio__style-btn studio__style-btn--wide" data-line-cap="round" aria-pressed="false">뭉뚝</button>
              </div>
            </div>
            <div class="studio__field">
              <span id="studio-line-arrow-label">화살표</span>
              <div class="studio__text-style" role="group" aria-labelledby="studio-line-arrow-label">
                <button type="button" class="studio__style-btn studio__style-btn--wide" data-line-arrow="start" aria-pressed="false">왼쪽</button>
                <button type="button" class="studio__style-btn studio__style-btn--wide" data-line-arrow="end" aria-pressed="false">오른쪽</button>
              </div>
            </div>
            <div class="studio__field">
              <label for="studio-line-color">선 색</label>
              <div class="studio__color">
                <input id="studio-line-color" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="선 색 피커" />
                <input id="studio-line-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="선 색 hex" />
              </div>
            </div>
          </div>
          <div id="studio-pen-fields" hidden>
            <div class="studio__field">
              <label for="studio-pen-width">펜 선 두께</label>
              <div class="studio__radius">
                <input id="studio-pen-width" type="range" min="0" max="${LINE_WIDTH_MAX}" step="1" value="4" />
                ${stepButtons("펜 선 두께")}
                <input id="studio-pen-width-number" class="studio__control studio__control--number" type="number" min="0" max="${LINE_WIDTH_MAX}" step="1" value="4" aria-label="펜 선 두께 수치" />
              </div>
            </div>
            <div class="studio__field">
              <label for="studio-pen-stroke">펜 선 색</label>
              <div class="studio__color">
                <input id="studio-pen-stroke" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="펜 선 색 피커" />
                <input id="studio-pen-stroke-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="펜 선 색 hex" />
              </div>
            </div>
            <div class="studio__field">
              <label for="studio-pen-fill">펜 채우기</label>
              <div class="studio__color">
                <input id="studio-pen-fill-toggle" type="checkbox" aria-label="펜 채우기 사용" />
                <input id="studio-pen-fill" class="studio__color-picker studio__color-picker--text" type="color" value="${blankInk}" aria-label="펜 채우기 색 피커" />
                <input id="studio-pen-fill-hex" class="studio__control" type="text" value="${blankInk}" spellcheck="false" aria-label="펜 채우기 색 hex" />
              </div>
            </div>
          </div>
          <div class="studio__sliders" id="studio-card-size">
          <div class="studio__field studio__field--span">
            <label for="studio-size">너비·높이 함께</label>
            <div class="studio__radius">
              <input id="studio-size" type="range" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardWidth}" />
              ${stepButtons("너비·높이 함께")}
              <input id="studio-size-number" class="studio__control studio__control--number" type="number" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardWidth}" aria-label="너비·높이 함께 수치" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-width">카드 너비</label>
            <div class="studio__radius">
              <input id="studio-width" type="range" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardWidth}" />
              ${stepButtons("카드 너비")}
              <input id="studio-width-number" class="studio__control studio__control--number" type="number" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardWidth}" aria-label="카드 너비 수치" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-height">카드 높이</label>
            <div class="studio__radius">
              <input id="studio-height" type="range" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardHeight}" />
              ${stepButtons("카드 높이")}
              <input id="studio-height-number" class="studio__control studio__control--number" type="number" min="${CARD_MIN}" max="${CARD_MAX}" step="1" value="${state.cardHeight}" aria-label="카드 높이 수치" />
            </div>
          </div>
          </div>
          <div id="studio-text-fields" hidden>
          <div class="studio__field" id="studio-font-scale-field" hidden>
            <label for="studio-font-scale">폰트 크기 함께</label>
            <div class="studio__radius">
              <input id="studio-font-scale" type="range" min="5" max="${fontMax}" step="1" value="${Math.max(title.size, body.size)}" />
              ${stepButtons("폰트 크기 함께")}
              <input id="studio-font-scale-number" class="studio__control studio__control--number" type="number" min="5" max="${fontMax}" step="1" value="${Math.max(title.size, body.size)}" aria-label="폰트 크기 함께 수치" />
            </div>
          </div>
          <div id="studio-title-fields" hidden>
          <div class="studio__field">
            <label for="studio-title">카드 타이틀</label>
            <input id="studio-title" class="studio__control" type="text" value="${escapeHtml(title.text)}" placeholder="타이틀" />
          </div>
          <div class="studio__field">
            <label for="studio-title-color">타이틀 컬러</label>
            <div class="studio__color">
              <input id="studio-title-color" class="studio__color-picker studio__color-picker--text" type="color" value="${escapeHtml(title.color)}" aria-label="타이틀 컬러 피커" />
              <input id="studio-title-hex" class="studio__control" type="text" value="${escapeHtml(title.color)}" spellcheck="false" aria-label="타이틀 컬러 hex" />
              ${gradientControls("studio-title", "타이틀")}
          </div>
          <div class="studio__field">
            <label for="studio-title-size">타이틀 폰트 크기</label>
            <div class="studio__radius">
              <input id="studio-title-size" type="range" min="5" max="${fontMax}" step="1" value="${title.size}" />
              ${stepButtons("타이틀 폰트 크기")}
              <input id="studio-title-size-number" class="studio__control studio__control--number" type="number" min="5" max="${fontMax}" step="1" value="${title.size}" aria-label="타이틀 폰트 크기 수치" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-title-font">타이틀 폰트</label>
            <select id="studio-title-font" class="studio__control">${fontOptions(title.fontId)}</select>
          </div>
          <div class="studio__field">
            <label for="studio-title-weight">타이틀 굵기</label>
            <select id="studio-title-weight" class="studio__control">${weightOptions(title.weight)}</select>
          </div>
          ${textStyleControls("title", "타이틀", title)}
          ${textBlendField("title", "타이틀", title)}
          <div class="studio__sliders">
          ${shadowRow("studio-title-shadow-size", "타이틀 그림자 크기", SHADOW_SIZE_MAX)}
          ${shadowRow("studio-title-shadow-blur", "타이틀 그림자 블러", SHADOW_BLUR_MAX)}
          ${shadowRow("studio-title-shadow-distance", "타이틀 그림자 거리", SHADOW_DISTANCE_MAX)}
          ${shadowRow("studio-title-shadow-opacity", "타이틀 그림자 투명도", 100)}
          </div>
          </div>
          <div id="studio-body-fields" hidden>
          <div class="studio__field">
            <label for="studio-body">본문</label>
            <textarea id="studio-body" class="studio__control studio__control--area" placeholder="본문">${escapeHtml(body.text)}</textarea>
          </div>
          <div class="studio__field">
            <label for="studio-body-color">본문 컬러</label>
            <div class="studio__color">
              <input id="studio-body-color" class="studio__color-picker studio__color-picker--text" type="color" value="${escapeHtml(body.color)}" aria-label="본문 컬러 피커" />
              <input id="studio-body-hex" class="studio__control" type="text" value="${escapeHtml(body.color)}" spellcheck="false" aria-label="본문 컬러 hex" />
              ${gradientControls("studio-body", "본문")}
          </div>
          <div class="studio__field">
            <label for="studio-body-size">본문 폰트 크기</label>
            <div class="studio__radius">
              <input id="studio-body-size" type="range" min="5" max="${fontMax}" step="1" value="${body.size}" />
              ${stepButtons("본문 폰트 크기")}
              <input id="studio-body-size-number" class="studio__control studio__control--number" type="number" min="5" max="${fontMax}" step="1" value="${body.size}" aria-label="본문 폰트 크기 수치" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-body-font">본문 폰트</label>
            <select id="studio-body-font" class="studio__control">${fontOptions(body.fontId)}</select>
          </div>
          <div class="studio__field">
            <label for="studio-body-weight">본문 굵기</label>
            <select id="studio-body-weight" class="studio__control">${weightOptions(body.weight)}</select>
          </div>
          ${textStyleControls("body", "본문", body)}
          ${textBlendField("body", "본문", body)}
          <div class="studio__sliders">
          ${shadowRow("studio-body-shadow-size", "본문 그림자 크기", SHADOW_SIZE_MAX)}
          ${shadowRow("studio-body-shadow-blur", "본문 그림자 블러", SHADOW_BLUR_MAX)}
          ${shadowRow("studio-body-shadow-distance", "본문 그림자 거리", SHADOW_DISTANCE_MAX)}
          ${shadowRow("studio-body-shadow-opacity", "본문 그림자 투명도", 100)}
          </div>
          </div>
          <p class="studio__hint">프리뷰에서 텍스트를 드래그해 옮기고, 더블 클릭(탭)해 바로 수정할 수 있습니다.</p>
          </div>
          <div id="studio-sources">${themes}</div>
          <input type="file" id="studio-theme-file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" multiple hidden />
          <div id="studio-image-fields" hidden>${logoColorField}
          <div id="studio-image-adjust" hidden>
          <div class="studio__sliders">
          ${signedRow("studio-image-brightness", "밝기", -IMAGE_TONE_LIMIT, IMAGE_TONE_LIMIT)}
          ${signedRow("studio-image-contrast", "콘트라스트", -IMAGE_TONE_LIMIT, IMAGE_TONE_LIMIT)}
          ${signedRow("studio-image-saturation", "채도", -IMAGE_TONE_LIMIT, IMAGE_TONE_LIMIT)}
          ${signedRow("studio-image-hue", "색조", -IMAGE_HUE_LIMIT, IMAGE_HUE_LIMIT)}
          </div>
          </div>
          <div class="studio__sliders">
          <div class="studio__field studio__field--span">
            <label for="studio-image-width">카드 이미지 크기</label>
            <div class="studio__radius">
              <input id="studio-image-width" type="range" min="${IMAGE_MIN}" max="${IMAGE_MAX}" step="1" value="${image.width}" />
              ${stepButtons("카드 이미지 크기")}
              <input id="studio-image-width-number" class="studio__control studio__control--number" type="number" min="${IMAGE_MIN}" max="${IMAGE_MAX}" step="1" value="${image.width}" aria-label="카드 이미지 크기 수치" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-image-radius">이미지 radius</label>
            <div class="studio__radius">
              <input id="studio-image-radius" type="range" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="${image.radius}" aria-valuemin="${RADIUS_MIN}" aria-valuemax="${RADIUS_MAX}" aria-valuenow="${image.radius}" />
              ${stepButtons("이미지 radius")}
              <input id="studio-image-radius-number" class="studio__control studio__control--number" type="number" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="${image.radius}" aria-label="이미지 radius 수치" />
            </div>
          </div>
          ${shadowRow("studio-image-opacity", "이미지 투명도", 100, 100)}
          ${shadowRow("studio-image-blur", "레이어 블러", LAYER_BLUR_MAX)}
          ${shadowRow("studio-image-blur-bottom", "하단 블러", LAYER_BLUR_MAX)}
          </div>
          ${imageBlendField(image)}
          <div class="studio__sliders">
          ${shadowRow("studio-image-shadow-size", "이미지 그림자 크기", SHADOW_SIZE_MAX)}
          ${shadowRow("studio-image-shadow-blur", "이미지 그림자 블러", SHADOW_BLUR_MAX)}
          ${shadowRow("studio-image-shadow-distance", "이미지 그림자 거리", SHADOW_DISTANCE_MAX)}
          ${shadowRow("studio-image-shadow-opacity", "이미지 그림자 투명도", 100)}
          </div>
          <p class="studio__hint">프리뷰에서 이미지를 드래그해 옮기고, 핀치하거나 가장자리 핸들로 크기를 조절합니다. 더블 클릭하면 밝기·콘트라스트·채도·색조를 수정할 수 있습니다.</p>
          </div>
          <div class="studio__field">
            <label for="studio-color">카드 컬러</label>
            <div class="studio__color">
              <input id="studio-color" class="studio__color-picker studio__color-picker--text" type="color" value="${escapeHtml(state.color)}" aria-label="카드 컬러 피커" />
              <input id="studio-hex" class="studio__control" type="text" value="${escapeHtml(state.color)}" spellcheck="false" aria-label="카드 컬러 hex" />
            </div>
          </div>
          <div class="studio__field">
            <label for="studio-radius">카드 radius</label>
            <div class="studio__radius">
              <input id="studio-radius" type="range" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="${state.radius}" aria-valuemin="${RADIUS_MIN}" aria-valuemax="${RADIUS_MAX}" aria-valuenow="${state.radius}" />
              ${stepButtons("카드 radius")}
              <input id="studio-radius-number" class="studio__control studio__control--number" type="number" min="${RADIUS_MIN}" max="${RADIUS_MAX}" step="1" value="${state.radius}" aria-label="카드 radius 수치" />
            </div>
          </div>
          <button type="button" class="button button--secondary studio__reset" id="studio-set-page-default">단일 페이지 현상태 기본값으로 세팅</button>
          <button type="button" class="button button--secondary studio__reset" id="studio-set-deck-default">전체 페이지 현상태 기본값으로 세팅</button>
          <button type="button" class="button button--secondary studio__reset" id="studio-load-page-default">단일 페이지 기본값 불러오기</button>
        </div>

        <div id="studio-panel-code" role="tabpanel" aria-labelledby="studio-tab-code"${designSelected ? " hidden" : ""}>
          <div class="studio__field">
            <label for="studio-code">코드</label>
            <textarea id="studio-code" class="studio__control studio__control--code" spellcheck="false" placeholder="HTML + CSS 조각을 붙여 넣으세요.">${escapeHtml(state.code)}</textarea>
          </div>
          <button type="button" class="button button--secondary studio__copy" id="studio-copy">현재 디자인을 코드로 복사</button>
          <pre class="studio__export" id="studio-export"></pre>
        </div>
        ${assetsPanel}
        </div>
        <div class="studio__scroll-thumb" id="studio-scroll-thumb" hidden></div>
        </div>
      </form>
      </div>
      <div class="studio__splitter" id="studio-splitter" role="separator" aria-orientation="vertical" aria-label="컨트롤 패널과 프리뷰 너비" aria-valuemin="${CONTROLS_MIN}" aria-valuenow="${state.controlsWidth}" tabindex="0">${panelToggle}</div>

      <div class="studio__preview">
        <div class="studio__stage" id="studio-stage">
          <p class="studio__loading" id="studio-loading" role="status" hidden>이미지를 로딩중입니다...</p>
          <div class="studio__stage-frame">
            <div class="studio__fit" id="studio-fit">
              <div class="studio__scaler" id="studio-scaler">
                <canvas id="studio-canvas" aria-label="카드 프리뷰"></canvas>
                <iframe id="studio-iframe" title="카드 코드 프리뷰" sandbox="" referrerpolicy="no-referrer" hidden></iframe>
              </div>
              <div class="studio__overlay" id="studio-overlay">
                <span class="studio__handle" data-handle="top" hidden></span>
                <span class="studio__handle" data-handle="right" hidden></span>
                <span class="studio__handle" data-handle="bottom" hidden></span>
                <span class="studio__handle" data-handle="left" hidden></span>
                <span class="studio__handle" data-handle="nw" hidden></span>
                <span class="studio__handle" data-handle="ne" hidden></span>
                <span class="studio__handle" data-handle="se" hidden></span>
                <span class="studio__handle" data-handle="sw" hidden></span>
                <span class="studio__handle" data-line-end="start" hidden></span>
                <span class="studio__handle" data-line-end="end" hidden></span>
                <div class="studio__pen-handles" id="studio-pen-handles"></div>
                <div class="studio__select-frame studio__crop-frame" id="studio-crop-frame" hidden></div>
                <div class="studio__marquee" id="studio-marquee" hidden></div>
                <div class="studio__layer-pills" id="studio-layer-pills" hidden>
                  <button type="button" class="studio__layer-motion-btn" data-layer-motion="typography" hidden></button>
                  <button type="button" class="studio__layer-motion-btn" data-layer-motion="image" hidden></button>
                  <button type="button" class="studio__layer-link-btn" id="studio-layer-link" hidden></button>
                </div>
                ${["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((edge) => `<span class="studio__handle studio__handle--crop" data-crop="${edge}" hidden></span>`).join("")}
                <textarea class="studio__editor" id="studio-editor" rows="1" spellcheck="false" aria-label="텍스트 편집" hidden></textarea>
              </div>
            </div>
          </div>
        </div>
        <div class="studio__bar">
          <p class="studio__meta" id="studio-meta" aria-live="polite"></p>
          <div class="studio__bar-actions">
            <div class="studio__history" role="group" aria-label="편집 기록">
              <button type="button" class="studio__zoom-btn" id="studio-undo" aria-label="이전 동작" disabled>${undoIcon}</button>
              <button type="button" class="studio__zoom-btn" id="studio-redo" aria-label="원래대로" disabled>${redoIcon}</button>
            </div>
            <div class="studio__zoom" role="group" aria-label="프리뷰 확대">
              <button type="button" class="studio__zoom-btn" id="studio-zoom-out" aria-label="축소">−</button>
              <span class="studio__zoom-label" id="studio-zoom-label">100%</span>
              <button type="button" class="studio__zoom-btn" id="studio-zoom-in" aria-label="확대">+</button>
              <button type="button" class="studio__zoom-btn studio__zoom-btn--text" id="studio-zoom-fit" aria-label="프리뷰에 맞춤">Fit</button>
            </div>
            <button type="button" class="button button--secondary" id="studio-mcp" title="카드를 Figma 페이지에 넣습니다.">MCP 연결</button>
            ${conferenceActions}
            <button type="button" class="button button--secondary" id="studio-pdf" title="카드 이미지를 PDF로 받습니다.">PDF 다운로드</button>
            <button type="button" class="button" id="studio-download">PNG 다운로드</button>
          </div>
        </div>
        ${config.conference ? `<p class="studio__note" id="studio-export-note" role="status" hidden></p>` : ""}
      </div>
    </section>
    </div>
    <div class="studio__scroll-thumb studio-device__thumb" id="studio-device-thumb" hidden></div>
    </div>
    </div>
  `;
}

export function bindStudio(
  root: HTMLElement,
  state: StudioState,
  config: StudioConfig,
  actions: {
    /** 기본값 세팅. Each resolves false when the defaults file could not be written. */
    onSetPageDefault?: () => Promise<boolean>;
    onSetDeckDefault?: () => Promise<boolean>;
    /** 기본값 불러오기: the page becomes its saved version. Absent when the defaults lack this page. */
    onLoadPageDefault?: () => void;
  },
): void {
  stopVideoLoop?.();
  stopVideoLoop = null;
  stopPageFiles?.();
  stopPageFiles = null;
  stopPageEnter?.();
  stopPageEnter = null;
  stopEnter();
  stopLayerMotions();
  closeLayerMotion();
  stopMotion();
  commitOpenGesture?.();
  commitOpenGesture = null;
  useHistory(config.historyKey ?? config.id);
  let sources = config.groups.flatMap((group) => group.items);
  const presetOf = (id: string) => config.presets.find((item) => item.id === id) ?? config.presets[0]!;
  const sizeRange = root.querySelector<HTMLInputElement>("#studio-size");
  const sizeNumber = root.querySelector<HTMLInputElement>("#studio-size-number");
  const widthRange = root.querySelector<HTMLInputElement>("#studio-width");
  const widthNumber = root.querySelector<HTMLInputElement>("#studio-width-number");
  const heightRange = root.querySelector<HTMLInputElement>("#studio-height");
  const heightNumber = root.querySelector<HTMLInputElement>("#studio-height-number");
  const titleInput = root.querySelector<HTMLInputElement>("#studio-title");
  const titleColorInput = root.querySelector<HTMLInputElement>("#studio-title-color");
  const titleHexInput = root.querySelector<HTMLInputElement>("#studio-title-hex");
  const fontScaleField = root.querySelector<HTMLElement>("#studio-font-scale-field");
  const textFields = root.querySelector<HTMLElement>("#studio-text-fields");
  const enterField = root.querySelector<HTMLElement>("#studio-enter-field");
  const enterOnce = root.querySelector<HTMLButtonElement>("#studio-enter-once");
  const enterLoop = root.querySelector<HTMLButtonElement>("#studio-enter-loop");
  const motionField = root.querySelector<HTMLElement>("#studio-motion-field");
  const motionLabel = root.querySelector<HTMLElement>("#studio-motion-label");
  const motionOnce = root.querySelector<HTMLButtonElement>("#studio-motion-once");
  const motionLoop = root.querySelector<HTMLButtonElement>("#studio-motion-loop");
  const cardSizeFields = root.querySelector<HTMLElement>("#studio-card-size");
  const resetButton = root.querySelector<HTMLButtonElement>(".studio__reset");
  const titleFields = root.querySelector<HTMLElement>("#studio-title-fields");
  const bodyFields = root.querySelector<HTMLElement>("#studio-body-fields");
  const imageFields = root.querySelector<HTMLElement>("#studio-image-fields");
  const sourceGrid = root.querySelector<HTMLElement>("#studio-sources");
  const sourceFile = root.querySelector<HTMLInputElement>("#studio-theme-file");
  const fontScaleRange = root.querySelector<HTMLInputElement>("#studio-font-scale");
  const fontScaleNumber = root.querySelector<HTMLInputElement>("#studio-font-scale-number");
  const titleSizeRange = root.querySelector<HTMLInputElement>("#studio-title-size");
  const titleSizeNumber = root.querySelector<HTMLInputElement>("#studio-title-size-number");
  const bodyInput = root.querySelector<HTMLTextAreaElement>("#studio-body");
  const bodyColorInput = root.querySelector<HTMLInputElement>("#studio-body-color");
  const bodyHexInput = root.querySelector<HTMLInputElement>("#studio-body-hex");
  const bodySizeRange = root.querySelector<HTMLInputElement>("#studio-body-size");
  const bodySizeNumber = root.querySelector<HTMLInputElement>("#studio-body-size-number");
  const titleFontSelect = root.querySelector<HTMLSelectElement>("#studio-title-font");
  const bodyFontSelect = root.querySelector<HTMLSelectElement>("#studio-body-font");
  const titleWeightSelect = root.querySelector<HTMLSelectElement>("#studio-title-weight");
  const bodyWeightSelect = root.querySelector<HTMLSelectElement>("#studio-body-weight");
  const titleBlendSelect = root.querySelector<HTMLSelectElement>("#studio-title-blend");
  const bodyBlendSelect = root.querySelector<HTMLSelectElement>("#studio-body-blend");
  const textShadowKeys = ["size", "blur", "distance", "opacity"] as const;
  const textShadowMax = { size: SHADOW_SIZE_MAX, blur: SHADOW_BLUR_MAX, distance: SHADOW_DISTANCE_MAX, opacity: 100 };
  const textShadows = (["title", "body"] as const).flatMap((kind) => textShadowKeys.map((key) => {
    const range = root.querySelector<HTMLInputElement>(`#studio-${kind}-shadow-${key}`);
    const number = root.querySelector<HTMLInputElement>(`#studio-${kind}-shadow-${key}-number`);
    return range && number ? { kind, key, range, number, max: textShadowMax[key] } : null;
  }));
  const imageRange = root.querySelector<HTMLInputElement>("#studio-image-width");
  const imageNumber = root.querySelector<HTMLInputElement>("#studio-image-width-number");
  const imageRadiusRange = root.querySelector<HTMLInputElement>("#studio-image-radius");
  const imageRadiusNumber = root.querySelector<HTMLInputElement>("#studio-image-radius-number");
  const imageBlendSelect = root.querySelector<HTMLSelectElement>("#studio-image-blend");
  const imageShadows = textShadowKeys.map((key) => {
    const range = root.querySelector<HTMLInputElement>(`#studio-image-shadow-${key}`);
    const number = root.querySelector<HTMLInputElement>(`#studio-image-shadow-${key}-number`);
    return range && number ? { key, range, number, max: textShadowMax[key] } : null;
  });
  const shapeSizeField = root.querySelector<HTMLElement>("#studio-shape-size-field");
  const shapeSizeRange = root.querySelector<HTMLInputElement>("#studio-shape-size");
  const shapeSizeNumber = root.querySelector<HTMLInputElement>("#studio-shape-size-number");
  const shapeRadiusField = root.querySelector<HTMLElement>("#studio-shape-radius-field");
  const shapeRadiusRange = root.querySelector<HTMLInputElement>("#studio-shape-radius");
  const shapeRadiusNumber = root.querySelector<HTMLInputElement>("#studio-shape-radius-number");
  const shapeColorField = root.querySelector<HTMLElement>("#studio-shape-color-field");
  const shapeColorInput = root.querySelector<HTMLInputElement>("#studio-shape-color");
  const shapeHexInput = root.querySelector<HTMLInputElement>("#studio-shape-hex");
  const shapeEffects = root.querySelector<HTMLElement>("#studio-shape-effects");
  const shapeStrokeFields = root.querySelector<HTMLElement>("#studio-shape-stroke");
  const shadowSizeRange = root.querySelector<HTMLInputElement>("#studio-shadow-size");
  const shadowSizeNumber = root.querySelector<HTMLInputElement>("#studio-shadow-size-number");
  const shadowBlurRange = root.querySelector<HTMLInputElement>("#studio-shadow-blur");
  const shadowBlurNumber = root.querySelector<HTMLInputElement>("#studio-shadow-blur-number");
  const shadowDistanceRange = root.querySelector<HTMLInputElement>("#studio-shadow-distance");
  const shadowDistanceNumber = root.querySelector<HTMLInputElement>("#studio-shadow-distance-number");
  const shadowOpacityRange = root.querySelector<HTMLInputElement>("#studio-shadow-opacity");
  const shadowOpacityNumber = root.querySelector<HTMLInputElement>("#studio-shadow-opacity-number");
  const strokeWidthRange = root.querySelector<HTMLInputElement>("#studio-stroke-width");
  const strokeWidthNumber = root.querySelector<HTMLInputElement>("#studio-stroke-width-number");
  const strokeOpacityRange = root.querySelector<HTMLInputElement>("#studio-stroke-opacity");
  const strokeOpacityNumber = root.querySelector<HTMLInputElement>("#studio-stroke-opacity-number");
  const strokeColorInput = root.querySelector<HTMLInputElement>("#studio-stroke-color");
  const strokeHexInput = root.querySelector<HTMLInputElement>("#studio-stroke-hex");
  const shapeBlendSelect = root.querySelector<HTMLSelectElement>("#studio-shape-blend");
  const shapeOpacityRange = root.querySelector<HTMLInputElement>("#studio-shape-opacity");
  const shapeOpacityNumber = root.querySelector<HTMLInputElement>("#studio-shape-opacity-number");
  const shapeBlurRange = root.querySelector<HTMLInputElement>("#studio-shape-blur");
  const shapeBlurNumber = root.querySelector<HTMLInputElement>("#studio-shape-blur-number");
  const shapeBlurBottomRange = root.querySelector<HTMLInputElement>("#studio-shape-blur-bottom");
  const shapeBlurBottomNumber = root.querySelector<HTMLInputElement>("#studio-shape-blur-bottom-number");
  const imageOpacityRange = root.querySelector<HTMLInputElement>("#studio-image-opacity");
  const imageOpacityNumber = root.querySelector<HTMLInputElement>("#studio-image-opacity-number");
  const imageBlurRange = root.querySelector<HTMLInputElement>("#studio-image-blur");
  const imageBlurNumber = root.querySelector<HTMLInputElement>("#studio-image-blur-number");
  const imageBlurBottomRange = root.querySelector<HTMLInputElement>("#studio-image-blur-bottom");
  const imageBlurBottomNumber = root.querySelector<HTMLInputElement>("#studio-image-blur-bottom-number");
  const imageAdjustFields = root.querySelector<HTMLElement>("#studio-image-adjust");
  const imageAdjustButton = root.querySelector<HTMLButtonElement>("#studio-image-adjust-btn");
  const imageAdjustDivider = root.querySelector<HTMLElement>("#studio-image-adjust-divider");
  const imageBrightnessRange = root.querySelector<HTMLInputElement>("#studio-image-brightness");
  const imageBrightnessNumber = root.querySelector<HTMLInputElement>("#studio-image-brightness-number");
  const imageContrastRange = root.querySelector<HTMLInputElement>("#studio-image-contrast");
  const imageContrastNumber = root.querySelector<HTMLInputElement>("#studio-image-contrast-number");
  const imageSaturationRange = root.querySelector<HTMLInputElement>("#studio-image-saturation");
  const imageSaturationNumber = root.querySelector<HTMLInputElement>("#studio-image-saturation-number");
  const imageHueRange = root.querySelector<HTMLInputElement>("#studio-image-hue");
  const imageHueNumber = root.querySelector<HTMLInputElement>("#studio-image-hue-number");
  const lineFields = root.querySelector<HTMLElement>("#studio-line-fields");
  const lineWidthRange = root.querySelector<HTMLInputElement>("#studio-line-width");
  const lineWidthNumber = root.querySelector<HTMLInputElement>("#studio-line-width-number");
  const lineOpacityRange = root.querySelector<HTMLInputElement>("#studio-line-opacity");
  const lineOpacityNumber = root.querySelector<HTMLInputElement>("#studio-line-opacity-number");
  const lineColorInput = root.querySelector<HTMLInputElement>("#studio-line-color");
  const lineHexInput = root.querySelector<HTMLInputElement>("#studio-line-hex");
  const lineFadeRange = root.querySelector<HTMLInputElement>("#studio-line-fade");
  const lineFadeNumber = root.querySelector<HTMLInputElement>("#studio-line-fade-number");
  const lineFadeStartRange = root.querySelector<HTMLInputElement>("#studio-line-fade-start");
  const lineFadeStartNumber = root.querySelector<HTMLInputElement>("#studio-line-fade-start-number");
  const lineFadeEndRange = root.querySelector<HTMLInputElement>("#studio-line-fade-end");
  const lineFadeEndNumber = root.querySelector<HTMLInputElement>("#studio-line-fade-end-number");
  const penFields = root.querySelector<HTMLElement>("#studio-pen-fields");
  const penWidthRange = root.querySelector<HTMLInputElement>("#studio-pen-width");
  const penWidthNumber = root.querySelector<HTMLInputElement>("#studio-pen-width-number");
  const penStrokeInput = root.querySelector<HTMLInputElement>("#studio-pen-stroke");
  const penStrokeHexInput = root.querySelector<HTMLInputElement>("#studio-pen-stroke-hex");
  const penFillToggle = root.querySelector<HTMLInputElement>("#studio-pen-fill-toggle");
  const penFillInput = root.querySelector<HTMLInputElement>("#studio-pen-fill");
  const penFillHexInput = root.querySelector<HTMLInputElement>("#studio-pen-fill-hex");
  const penButton = root.querySelector<HTMLButtonElement>('[data-draw="pen"]');
  const selectButton = root.querySelector<HTMLButtonElement>('[data-draw="select"]');
  const lineEnds = [...root.querySelectorAll<HTMLElement>("[data-line-end]")];
  const penHandleHost = root.querySelector<HTMLElement>("#studio-pen-handles");
  const colorInput = root.querySelector<HTMLInputElement>("#studio-color");
  const hexInput = root.querySelector<HTMLInputElement>("#studio-hex");
  const radiusRange = root.querySelector<HTMLInputElement>("#studio-radius");
  const radiusNumber = root.querySelector<HTMLInputElement>("#studio-radius-number");
  const codeInput = root.querySelector<HTMLTextAreaElement>("#studio-code");
  const canvas = root.querySelector<HTMLCanvasElement>("#studio-canvas");
  const iframe = root.querySelector<HTMLIFrameElement>("#studio-iframe");
  const meta = root.querySelector<HTMLElement>("#studio-meta");
  const scaler = root.querySelector<HTMLElement>("#studio-scaler");
  const fit = root.querySelector<HTMLElement>("#studio-fit");
  const stage = root.querySelector<HTMLElement>("#studio-stage");
  const imageLoading = root.querySelector<HTMLElement>("#studio-loading");
  const alignBar = root.querySelector<HTMLElement>("#studio-align");
  const zoomOut = root.querySelector<HTMLButtonElement>("#studio-zoom-out");
  const zoomIn = root.querySelector<HTMLButtonElement>("#studio-zoom-in");
  const zoomLabel = root.querySelector<HTMLElement>("#studio-zoom-label");
  const undoButton = root.querySelector<HTMLButtonElement>("#studio-undo");
  const redoButton = root.querySelector<HTMLButtonElement>("#studio-redo");
  const scrollThumb = root.querySelector<HTMLElement>("#studio-scroll-thumb");
  const controlsWrap = root.querySelector<HTMLElement>(".studio__controls-wrap");
  const exportCode = root.querySelector<HTMLElement>("#studio-export");
  const splitter = root.querySelector<HTMLElement>("#studio-splitter");
  const studio = root.querySelector<HTMLElement>(".studio");
  const overlay = root.querySelector<HTMLElement>("#studio-overlay");
  const layerMotionButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-layer-motion]")];
  const layerLinkButton = root.querySelector<HTMLButtonElement>("#studio-layer-link");
  const layerPills = root.querySelector<HTMLElement>("#studio-layer-pills");
  const cropFrame = root.querySelector<HTMLElement>("#studio-crop-frame");
  const marqueeEl = root.querySelector<HTMLElement>("#studio-marquee");
  const editor = root.querySelector<HTMLTextAreaElement>("#studio-editor");
  const handles = [...root.querySelectorAll<HTMLElement>(".studio__handle[data-handle]")];
  const cropHandles = [...root.querySelectorAll<HTMLElement>(".studio__handle[data-crop]")];
  if (
    !overlay ||
    !cropFrame ||
    !marqueeEl ||
    !editor ||
    !sizeRange ||
    !sizeNumber ||
    !widthRange ||
    !widthNumber ||
    !heightRange ||
    !heightNumber ||
    !titleInput ||
    !titleColorInput ||
    !titleHexInput ||
    !fontScaleField ||
    !textFields ||
    !cardSizeFields ||
    !resetButton ||
    !sourceGrid ||
    !sourceFile ||
    !titleFields ||
    !bodyFields ||
    !imageFields ||
    !fontScaleRange ||
    !fontScaleNumber ||
    !titleSizeRange ||
    !titleSizeNumber ||
    !bodyInput ||
    !bodyColorInput ||
    !bodyHexInput ||
    !bodySizeRange ||
    !bodySizeNumber ||
    !titleFontSelect ||
    !bodyFontSelect ||
    !titleWeightSelect ||
    !bodyWeightSelect ||
    !titleBlendSelect ||
    !bodyBlendSelect ||
    textShadows.some((item) => !item) ||
    !imageRange ||
    !imageNumber ||
    !imageRadiusRange ||
    !imageRadiusNumber ||
    !imageBlendSelect ||
    imageShadows.some((item) => !item) ||
    !shapeSizeField ||
    !shapeSizeRange ||
    !shapeSizeNumber ||
    !shapeRadiusField ||
    !shapeRadiusRange ||
    !shapeRadiusNumber ||
    !shapeColorField ||
    !shapeColorInput ||
    !shapeHexInput ||
    !shapeEffects ||
    !shapeStrokeFields ||
    !shadowSizeRange ||
    !shadowSizeNumber ||
    !shadowBlurRange ||
    !shadowBlurNumber ||
    !shadowDistanceRange ||
    !shadowDistanceNumber ||
    !shadowOpacityRange ||
    !shadowOpacityNumber ||
    !strokeWidthRange ||
    !strokeWidthNumber ||
    !strokeOpacityRange ||
    !strokeOpacityNumber ||
    !strokeColorInput ||
    !strokeHexInput ||
    !shapeBlendSelect ||
    !shapeOpacityRange ||
    !shapeOpacityNumber ||
    !shapeBlurRange ||
    !shapeBlurNumber ||
    !shapeBlurBottomRange ||
    !shapeBlurBottomNumber ||
    !imageOpacityRange ||
    !imageOpacityNumber ||
    !imageBlurRange ||
    !imageBlurNumber ||
    !imageBlurBottomRange ||
    !imageBlurBottomNumber ||
    !imageAdjustFields ||
    !imageAdjustButton ||
    !imageAdjustDivider ||
    !imageBrightnessRange ||
    !imageBrightnessNumber ||
    !imageContrastRange ||
    !imageContrastNumber ||
    !imageSaturationRange ||
    !imageSaturationNumber ||
    !imageHueRange ||
    !imageHueNumber ||
    !lineFields ||
    !lineWidthRange ||
    !lineWidthNumber ||
    !lineOpacityRange ||
    !lineOpacityNumber ||
    !lineColorInput ||
    !lineHexInput ||
    !lineFadeRange ||
    !lineFadeNumber ||
    !lineFadeStartRange ||
    !lineFadeStartNumber ||
    !lineFadeEndRange ||
    !lineFadeEndNumber ||
    !penFields ||
    !penWidthRange ||
    !penWidthNumber ||
    !penStrokeInput ||
    !penStrokeHexInput ||
    !penFillToggle ||
    !penFillInput ||
    !penFillHexInput ||
    !penButton ||
    !selectButton ||
    !penHandleHost ||
    !colorInput ||
    !hexInput ||
    !radiusRange ||
    !radiusNumber ||
    !codeInput ||
    !canvas ||
    !iframe ||
    !meta ||
    !scaler ||
    !fit ||
    !stage ||
    !imageLoading ||
    !zoomOut ||
    !zoomIn ||
    !zoomLabel ||
    !undoButton ||
    !redoButton ||
    !scrollThumb ||
    !controlsWrap ||
    !exportCode ||
    !splitter ||
    !studio
  ) {
    return;
  }

  let dropper = false;
  let penMode = false;
  let penEdit: { id: string; snapshot: PenAnchor[] | null; box: { x: number; y: number; width: number; height: number } | null; active: number | null } | null = null;
  let penDraft: {
    points: PenAnchor[];
    hover: { x: number; y: number } | null;
    pointerId: number | null;
    dragging: number | null;
    closing: boolean;
    /** Axis locked by Shift for the current segment. Cleared when Shift is released. */
    axis: ShiftAxis | null;
    cursor: { x: number; y: number } | null;
    /** Card point where the last click ended, so the next segment does not inherit that offset. */
    aimFrom: { x: number; y: number } | null;
  } | null = null;
  /** The line endpoint currently being aimed, so Shift can snap it without another move. */
  let lineAim: {
    id: string;
    start: boolean;
    fixed: { x: number; y: number };
    axis: ShiftAxis | null;
    raw: { x: number; y: number };
  } | null = null;
  const setDropper = (on: boolean) => {
    dropper = on;
    if (on) studio.dataset.dropper = "true";
    else delete studio.dataset.dropper;
  };

  /** Uploads come from this browser; a source that is gone falls back to the theme. */
  const srcUrl = (src: string): string => {
    const upload = uploadBySrc(src);
    if (upload) return upload.url;
    const media = presentationFileUrl(src, config.project);
    if (media) return media;
    const source =
      sources.find((item) => item.src === src) ??
      libraryHit(src) ??
      sources.find((item) => item.src === state.themeSlug) ??
      sources[0];
    return source?.url ?? "";
  };
  const sourceOf = (src: string) => sources.find((item) => item.src === src) ?? libraryHit(src);

  /** The preset's background id, used to put a deleted background back. */
  const presetBackgroundId = (): string | null => {
    const preset = config.presets.find((item) => item.id === state.presetId);
    if (!preset || !("background" in preset)) return null;
    const id = (preset as { background?: unknown }).background;
    return typeof id === "string" && id ? id : null;
  };
  /** The preset's background record; the still image doubles as the video poster. */
  const backgroundRecord = (): ConferenceBackground | null =>
    (state.background && config.conference?.backgrounds.find((item) => item.id === state.background?.id)) || null;
  const backgroundStill = () => {
    const picture = state.background?.mode === "video" ? state.background.pair : state.background?.file;
    const file = picture ? presentationFileUrl(picture, config.project) : null;
    if (file) return file;
    const path = backgroundRecord()?.image?.path;
    return path ? assetUrl(path) : "";
  };
  const backgroundVideoUrl = () => {
    if (state.background?.mode !== "video") return "";
    const file = state.background.file ? presentationFileUrl(state.background.file, config.project) : null;
    if (file) return file;
    const path = backgroundRecord()?.video?.path;
    return path ? assetUrl(path) : "";
  };
  const stillPaint = (): BackgroundPaint | null => {
    const image = imageCache.get(backgroundStill());
    return image?.complete && image.naturalWidth > 0
      ? { source: image, width: image.naturalWidth, height: image.naturalHeight }
      : null;
  };
  const backgroundPaint = (): BackgroundPaint | null => {
    const url = backgroundVideoUrl();
    if (url) {
      const video = backgroundVideo(url);
      if (video.readyState >= 2 && video.videoWidth > 0) {
        return { source: video, width: video.videoWidth, height: video.videoHeight };
      }
    }
    return stillPaint();
  };
  const imageOf = (layer: ImageLayer): HTMLImageElement | null => {
    const image = imageCache.get(srcUrl(layer.src));
    return image?.complete && image.naturalWidth > 0 ? image : null;
  };
  const aspectOf = (layer: ImageLayer): number => {
    const image = imageOf(layer);
    return image ? image.naturalHeight / image.naturalWidth : 1;
  };
  const codeDocument = async (): Promise<StudioDocumentInput> => {
    const dataOf = (src: string) => {
      const url = srcUrl(src);
      return url ? themeDataUrl(url).catch(() => "") : Promise.resolve("");
    };
    const others = [...new Set(state.layers.flatMap((layer) => (layer.kind === "image" && layer.src !== state.themeSlug ? [layer.src] : [])))];
    const [themeData, ...otherData] = await Promise.all([dataOf(state.themeSlug), ...others.map(dataOf)]);
    const images = Object.fromEntries(others.map((src, index) => [src, otherData[index] ?? ""]));
    const still = backgroundStill();
    if (still) {
      // A video stays a URL (too big to inline); the still is inlined as its poster.
      const stillData = await themeDataUrl(still).catch(() => "");
      const video = backgroundVideoUrl();
      images.background = video ? new URL(video, location.href).href : stillData;
      images["background-poster"] = stillData;
    }
    return documentInput(state, themeData ?? "", images, aspectOf);
  };

  let drawToken = 0;
  let viewScale = 1;
  const selected = new Set<string>();
  let backgroundOn = false;
  let editing: { id: string; original: string } | null = null;
  let cropping: { id: string; full: StudioRect; box: StudioRect } | null = null;
  let paint = () => {};
  let syncOverlay = () => {};
  let syncConference = () => {};
  let syncVideoLoop = () => {};

  const layerById = (id: string) => state.layers.find((layer) => layer.id === id);
  const selectedLayers = () => state.layers.filter((layer) => selected.has(layer.id));
  /** The panel edits the topmost selected layer of a kind, or the first layer of that kind. */
  const panelText = (kind: TextKind): TextLayer => {
    for (let index = state.layers.length - 1; index >= 0; index -= 1) {
      const layer = state.layers[index];
      if (layer && layer.kind === kind && selected.has(layer.id)) return layer;
    }
    return firstLayer(state, kind) ?? placeholderLayer(state, kind);
  };
  const panelImage = (): ImageLayer => {
    for (let index = state.layers.length - 1; index >= 0; index -= 1) {
      const layer = state.layers[index];
      if (layer && layer.kind === "image" && selected.has(layer.id)) return layer;
    }
    return firstLayer(state, "image") ?? placeholderLayer(state, "image");
  };
  const topSelected = <T extends StudioLayer>(kind: T["kind"]): T | null => {
    for (let index = state.layers.length - 1; index >= 0; index -= 1) {
      const layer = state.layers[index];
      if (layer && layer.kind === kind && selected.has(layer.id)) return layer as T;
    }
    return null;
  };
  const panelShape = () => topSelected<ShapeLayer>("shape");
  const panelLine = () => topSelected<LineLayer>("line");
  const panelPen = () => topSelected<PenLayer>("pen");
  const imageLayers = () => state.layers.filter((layer): layer is ImageLayer => layer.kind === "image");
  const imageReady = (url: string) => {
    const image = imageCache.get(url);
    return Boolean(image?.complete && image.naturalWidth > 0);
  };
  const setImageLoading = (on: boolean) => {
    const show = on;
    imageLoading.hidden = !show;
    if (show) stage.dataset.loading = "true";
    else {
      delete stage.dataset.loading;
      // Hiding the frame while loading clamps the scroll. Put the card back once it is visible.
      if (stage.isConnected) updateScale();
    }
  };
  const hasImage = () => imageLayers().some((layer) => imageOf(layer));

  const syncZoom = () => {
    if (!Number.isFinite(previewZoom) || previewZoom <= 0) previewZoom = 1;
    zoomOut.disabled = previewZoom <= ZOOM_MIN + 0.001;
    zoomIn.disabled = previewZoom >= ZOOM_MAX - 0.001;
    zoomLabel.textContent = `${Math.round(previewZoom * 100)}%`;
  };

  const fitScaleFor = (cardWidth: number, cardHeight: number) => {
    const bounds = stage.getBoundingClientRect();
    const pad = document.documentElement.classList.contains("is-presenting") ? 0 : 20;
    const fitScale = Math.min(
      Math.max(bounds.width - pad, 1) / cardWidth,
      Math.max(bounds.height - pad, 1) / cardHeight,
    );
    return Number.isFinite(fitScale) && fitScale > 0 ? fitScale : 1;
  };

  const stageFrame = fit.parentElement instanceof HTMLElement ? fit.parentElement : fit;
  /** False until the card has been centered once. Earlier frames still have scroll 0. */
  let stagePlaced = false;
  let stagePlaceRetry = false;
  let placingStage = false;
  /** Card point kept under the viewport center. Scroll resets while the frame is hidden, so this is stored apart from the DOM. */
  let stageFocus = { x: 0.5, y: 0.5 };
  const viewAnchor = () => {
    const card = fit.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    if (card.width < 1 || card.height < 1) return stageFocus;
    const cardLeft = card.left - box.left + stage.scrollLeft;
    const cardTop = card.top - box.top + stage.scrollTop;
    return {
      x: (stage.scrollLeft + box.width / 2 - cardLeft) / card.width,
      y: (stage.scrollTop + box.height / 2 - cardTop) / card.height,
    };
  };
  const placeStage = (focus: { x: number; y: number }) => {
    const card = fit.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    if (card.width < 1 || card.height < 1 || stage.clientWidth < 2 || stage.clientHeight < 2) return false;
    const cardLeft = card.left - box.left + stage.scrollLeft;
    const cardTop = card.top - box.top + stage.scrollTop;
    const targetLeft = cardLeft + focus.x * card.width - stage.clientWidth / 2;
    const targetTop = cardTop + focus.y * card.height - stage.clientHeight / 2;
    placingStage = true;
    stage.scrollLeft = targetLeft;
    stage.scrollTop = targetTop;
    placingStage = false;
    return Math.abs(stage.scrollLeft - targetLeft) < 1.5 && Math.abs(stage.scrollTop - targetTop) < 1.5;
  };
  const updateScale = (anchor?: { x: number; y: number }) => {
    if (anchor) stageFocus = anchor;
    const focus = stageFocus;
    const base = fitScaleFor(state.cardWidth, state.cardHeight);
    syncZoom();
    const presenting = document.documentElement.classList.contains("is-presenting");
    const safeScale = presenting ? base : base * previewZoom;
    const cardW = state.cardWidth * safeScale;
    const cardH = state.cardHeight * safeScale;
    fit.style.width = `${cardW}px`;
    fit.style.height = `${cardH}px`;
    scaler.style.width = `${state.cardWidth}px`;
    scaler.style.height = `${state.cardHeight}px`;
    scaler.style.transform = `scale(${safeScale})`;
    viewScale = safeScale;
    if (presenting) {
      stageFrame.style.width = "";
      stageFrame.style.height = "";
      placingStage = true;
      stage.scrollTo(0, 0);
      placingStage = false;
    } else {
      const roomX = Math.max(0, stage.clientWidth - PAN_KEEP);
      const roomY = Math.max(0, stage.clientHeight - PAN_KEEP);
      stageFrame.style.width = `${cardW + roomX * 2}px`;
      stageFrame.style.height = `${cardH + roomY * 2}px`;
      void stage.scrollWidth;
      if (placeStage(focus)) stagePlaced = true;
      else if (!stagePlaced && !stagePlaceRetry) {
        stagePlaceRetry = true;
        requestAnimationFrame(() => {
          stagePlaceRetry = false;
          if (stage.isConnected && !stagePlaced && !document.documentElement.classList.contains("is-presenting")) {
            updateScale({ x: 0.5, y: 0.5 });
          }
        });
      }
    }
    syncOverlay();
  };
  stage.addEventListener("scroll", () => {
    if (placingStage || !stagePlaced || stage.dataset.loading === "true") return;
    if (document.documentElement.classList.contains("is-presenting")) return;
    if (stage.scrollWidth <= stage.clientWidth + 1 && stage.scrollHeight <= stage.clientHeight + 1) return;
    stageFocus = viewAnchor();
  }, { passive: true });

  zoomOut.addEventListener("click", () => {
    previewZoom = Math.max(ZOOM_MIN, previewZoom - ZOOM_STEP);
    updateScale();
  });
  zoomIn.addEventListener("click", () => {
    previewZoom = Math.min(ZOOM_MAX, previewZoom + ZOOM_STEP);
    updateScale();
  });
  root.querySelector("#studio-zoom-fit")?.addEventListener("click", () => {
    previewZoom = 1;
    updateScale({ x: 0.5, y: 0.5 });
  });

  const panelScroll = root.querySelector<HTMLElement>("#studio-panel-scroll");
  const placeScroll = panelScroll && scrollThumb && controlsWrap
    ? overlayScrollbar(panelScroll, scrollThumb, controlsWrap)
    : () => {};
  const fitCodeInput = () => {
    codeInput.style.height = "auto";
    codeInput.style.height = `${Math.max(180, codeInput.scrollHeight)}px`;
    placeScroll();
  };

  const syncHistoryButtons = () => {
    const undo = document.querySelector<HTMLButtonElement>("#studio-undo");
    const redo = document.querySelector<HTMLButtonElement>("#studio-redo");
    if (undo) undo.disabled = undoStack.length === 0;
    if (redo) redo.disabled = redoStack.length === 0;
  };
  let gestureOwner: EventTarget | null = null;
  /** Sizes at the start of one 폰트 크기 함께 gesture, so each step uses the same ratio. */
  let fontBase: { id: string; size: number }[] | null = null;
  const finishGesture = (owner?: EventTarget) => {
    if (owner && gestureOwner !== owner) return;
    fontBase = null;
    if (!gesture) {
      gestureOwner = null;
      return;
    }
    const before = gesture;
    const beforeZoom = gestureZoom;
    gesture = null;
    gestureOwner = null;
    if (sameStudio(before, state) && beforeZoom === previewZoom) return;
    undoStack.push(before);
    undoZoom.push(beforeZoom);
    if (undoStack.length > HISTORY_LIMIT) {
      undoStack.shift();
      undoZoom.shift();
    }
    redoStack = [];
    redoZoom = [];
    syncHistoryButtons();
  };
  const beginGesture = (owner?: EventTarget) => {
    if (owner && gestureOwner === owner && gesture) return;
    finishGesture();
    gesture = cloneStudio(state);
    gestureZoom = previewZoom;
    gestureOwner = owner ?? null;
  };
  commitOpenGesture = () => finishGesture();
  /** One undo step around a change that re-renders the studio (초기화, loading a preset's baseline). */
  const recordChange = (change: () => boolean): boolean => {
    finishGesture();
    const before = cloneStudio(state);
    const beforeZoom = previewZoom;
    if (!change()) return false;
    if (!sameStudio(before, state) || beforeZoom !== previewZoom) {
      undoStack.push(before);
      undoZoom.push(beforeZoom);
      if (undoStack.length > HISTORY_LIMIT) {
        undoStack.shift();
        undoZoom.shift();
      }
      redoStack = [];
      redoZoom = [];
    }
    syncHistoryButtons();
    return true;
  };
  const paintRangeFill = (range: HTMLInputElement) => {
    const min = Number(range.min);
    const max = Number(range.max);
    const value = Number(range.value);
    const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
    range.style.setProperty("--range-fill", `${Math.min(100, Math.max(0, pct))}%`);
  };
  let sizeRatio = state.cardHeight / Math.max(1, state.cardWidth);
  const imageSnapshot = () => new Map(imageLayers().map((layer) => [layer.id, { width: layer.width, x: layer.x, y: layer.y }]));
  let sizeBase = { cardWidth: state.cardWidth, images: imageSnapshot() };
  const captureSizeRatio = () => {
    sizeRatio = state.cardHeight / Math.max(1, state.cardWidth);
    sizeBase = { cardWidth: state.cardWidth, images: imageSnapshot() };
  };

  let hits: HitBox[] = [];

  const layerHeight = (layer: ImageLayer) => imageLayerHeight(layer, aspectOf(layer));

  const clampLayout = () => {
    state.cardWidth = clampCardSize(state.cardWidth);
    state.cardHeight = clampCardSize(state.cardHeight);
    for (const layer of imageLayers()) {
      layer.width = clampImageWidth(layer.width);
      layer.radius = clampRadius(layer.radius);
    }
  };

  const writeControl = (range: HTMLInputElement, number: HTMLInputElement, value: number) => {
    range.value = String(value);
    if (document.activeElement !== number) number.value = String(value);
  };

  const syncSizeControls = () => {
    const title = panelText("title");
    const body = panelText("body");
    const fontCap = maxFontSize(state.cardWidth);
    const titleMax = String(Math.max(fontCap, title.size));
    const bodyMax = String(Math.max(fontCap, body.size));
    for (const input of [titleSizeRange, titleSizeNumber]) {
      input.min = "5";
      input.max = titleMax;
    }
    for (const input of [bodySizeRange, bodySizeNumber]) {
      input.min = "5";
      input.max = bodyMax;
    }
    writeControl(sizeRange, sizeNumber, state.cardWidth);
    writeControl(widthRange, widthNumber, state.cardWidth);
    writeControl(heightRange, heightNumber, state.cardHeight);
    writeControl(titleSizeRange, titleSizeNumber, title.size);
    writeControl(bodySizeRange, bodySizeNumber, body.size);
    for (const control of textShadows) {
      if (!control) continue;
      writeControl(control.range, control.number, shapeShadow(panelText(control.kind))[control.key]);
    }
    const selectedSizes = selectedLayers().filter(isTextLayer).map((layer) => layer.size);
    const fontScale = selectedSizes.length > 0 ? Math.max(...selectedSizes) : FONT_MIN;
    const fontScaleMax = String(Math.max(fontCap, fontScale));
    fontScaleRange.min = String(FONT_MIN);
    fontScaleNumber.min = String(FONT_MIN);
    fontScaleRange.max = fontScaleMax;
    fontScaleNumber.max = fontScaleMax;
    writeControl(fontScaleRange, fontScaleNumber, fontScale);
    writeControl(imageRange, imageNumber, panelImage().width);
    writeControl(imageRadiusRange, imageRadiusNumber, panelImage().radius);
    writeControl(imageOpacityRange, imageOpacityNumber, layerOpacity(panelImage()));
    writeControl(imageBlurRange, imageBlurNumber, imageBlur(panelImage()));
    writeControl(imageBlurBottomRange, imageBlurBottomNumber, layerBlurBottom(panelImage()));
    const adjust = imageAdjust(panelImage());
    writeControl(imageBrightnessRange, imageBrightnessNumber, adjust.brightness);
    writeControl(imageContrastRange, imageContrastNumber, adjust.contrast);
    writeControl(imageSaturationRange, imageSaturationNumber, adjust.saturation);
    writeControl(imageHueRange, imageHueNumber, adjust.hue);
    for (const control of imageShadows) {
      if (!control) continue;
      writeControl(control.range, control.number, shapeShadow(panelImage())[control.key]);
    }
    const shape = panelShape();
    if (shape) {
      const shadow = shapeShadow(shape);
      writeControl(shapeSizeRange, shapeSizeNumber, Math.round(Math.max(shape.width, shape.height)));
      writeControl(shapeRadiusRange, shapeRadiusNumber, shape.radius);
      const stroke = shapeStroke(shape);
      writeControl(shadowSizeRange, shadowSizeNumber, shadow.size);
      writeControl(shadowBlurRange, shadowBlurNumber, shadow.blur);
      writeControl(shadowDistanceRange, shadowDistanceNumber, shadow.distance);
      writeControl(shadowOpacityRange, shadowOpacityNumber, shadow.opacity);
      writeControl(strokeWidthRange, strokeWidthNumber, stroke.width);
      writeControl(strokeOpacityRange, strokeOpacityNumber, stroke.opacity);
      writeControl(shapeOpacityRange, shapeOpacityNumber, layerOpacity(shape));
      writeControl(shapeBlurRange, shapeBlurNumber, Math.round((clampUnit(shape.blurFrom ?? 0, LAYER_BLUR_MAX) + clampUnit(shape.blurTo ?? 0, LAYER_BLUR_MAX)) / 2));
      writeControl(shapeBlurBottomRange, shapeBlurBottomNumber, layerBlurBottom(shape));
    }
    const line = panelLine();
    if (line) {
      const fade = lineFade(line);
      writeControl(lineWidthRange, lineWidthNumber, line.stroke);
      writeControl(lineOpacityRange, lineOpacityNumber, layerOpacity(line));
      writeControl(lineFadeRange, lineFadeNumber, fade.start === fade.end ? fade.start : Math.round((fade.start + fade.end) / 2));
      writeControl(lineFadeStartRange, lineFadeStartNumber, fade.start);
      writeControl(lineFadeEndRange, lineFadeEndNumber, fade.end);
    }
    const pen = panelPen();
    if (pen) writeControl(penWidthRange, penWidthNumber, pen.strokeWidth);
    imageRadiusRange.setAttribute("aria-valuenow", String(panelImage().radius));
  };

  const syncRadiusControls = () => {
    radiusRange.value = String(state.radius);
    radiusRange.setAttribute("aria-valuenow", String(state.radius));
    radiusNumber.value = String(state.radius);
    root.style.setProperty("--studio-card-radius", `${state.radius}px`);
  };

  const markTheme = (src: string, focus = false) => {
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-theme-slug]")) {
      const selected = button.dataset.themeSlug === src;
      button.setAttribute("aria-checked", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    }
  };
  /** A theme goes on the selected images, or on the bottom image when none is selected. */
  const usePageVideo = (src: string) => {
    recordChange(() => {
      const play = state.background?.play;
      // The page's own picture stays as the 이미지 side.
      const picture = [state.background?.file, state.background?.pair].find((file) => file && !isVideoSrc(file));
      state.background = { id: state.background?.id || "slide", mode: "video", file: src, ...(picture ? { pair: picture } : {}), ...(play ? { play } : {}) };
      backgroundOn = false;
      return true;
    });
    void redraw();
  };
  const selectTheme = (src: string, focus: boolean) => {
    if (sourceOf(src)?.kind === "video") {
      usePageVideo(src);
      markTheme(src, focus);
      return;
    }
    const picked = selectedLayers().filter((layer): layer is ImageLayer => layer.kind === "image");
    if (config.conference && picked.length === 0) {
      markTheme(src, focus);
      void insertImage(src, { x: state.cardWidth / 2, y: state.cardHeight / 2 });
      return;
    }
    for (const layer of picked.length > 0 ? picked : [ensureLayer(state, "image")]) layer.src = src;
    const bottom = ensureLayer(state, "image");
    if (!isUploadSrc(bottom.src)) state.themeSlug = bottom.src;
    markTheme(src, focus);
    void redraw();
  };

  const showPanel = (panel: StudioState["panel"] | "assets") => {
    if (panel !== "design") {
      setDropper(false);
      if (penEdit) commitPenEdit();
      penMode = false;
      penDraft = null;
      delete canvas.dataset.pen;
    }
    if (panel !== "assets") state.panel = panel;
    const design = panel === "design";
    const code = panel === "code";
    const assets = panel === "assets";
    root.querySelector("#studio-panel-design")?.toggleAttribute("hidden", !design);
    root.querySelector("#studio-panel-code")?.toggleAttribute("hidden", !code);
    root.querySelector("#studio-panel-assets")?.toggleAttribute("hidden", !assets);
    for (const [id, selected] of [
      ["#studio-tab-design", design],
      ["#studio-tab-code", code],
      ["#studio-tab-assets", assets],
    ] as const) {
      const tab = root.querySelector<HTMLButtonElement>(id);
      if (!tab) continue;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    }
    void redraw();
  };

  const syncGradient = (prefix: string, color: string, gradient: LinearGradient | null) => {
    const toggle = root.querySelector<HTMLButtonElement>(`#${prefix}-gradient-toggle`);
    const panel = root.querySelector<HTMLElement>(`#${prefix}-gradient`);
    const endColor = root.querySelector<HTMLInputElement>(`#${prefix}-end`);
    const endHex = root.querySelector<HTMLInputElement>(`#${prefix}-end-hex`);
    const angleRange = root.querySelector<HTMLInputElement>(`#${prefix}-angle`);
    const angleNumber = root.querySelector<HTMLInputElement>(`#${prefix}-angle-number`);
    if (!toggle || !panel || !endColor || !endHex || !angleRange || !angleNumber) return;
    toggle.setAttribute("aria-pressed", gradient ? "true" : "false");
    panel.hidden = !gradient;
    if (!gradient) return;
    if (document.activeElement !== endHex) {
      endColor.value = gradient.to;
      endHex.value = gradient.to;
    }
    writeControl(angleRange, angleNumber, gradient.angle);
    if (document.activeElement !== root.querySelector(`#${prefix}-hex`)) {
      const picker = root.querySelector<HTMLInputElement>(`#${prefix}-color`);
      const hex = root.querySelector<HTMLInputElement>(`#${prefix}-hex`);
      if (picker && hex && prefix !== "studio-shape") {
        picker.value = color;
        hex.value = color;
      }
    }
  };

  let imageAdjustOpen = false;
  const adjustTarget = (): ImageLayer | null => {
    const images = selectedLayers().filter((layer): layer is ImageLayer => layer.kind === "image");
    return images.at(-1) ?? null;
  };
  const openImageAdjust = () => {
    if (!adjustTarget() || state.code.trim()) return;
    imageAdjustOpen = true;
    syncForm();
    syncSizeControls();
    imageAdjustFields.scrollIntoView({ block: "nearest" });
    paint();
  };

  const enterTargets = (): StudioLayer[] => {
    const ids = new Set<string>();
    for (const layer of selectedLayers()) for (const id of groupedIds(state, layer.id)) ids.add(id);
    return state.layers.filter((layer) => ids.has(layer.id));
  };
  const motionLayers = (): ImageLayer[] => {
    const ids = new Set<string>();
    for (const layer of selectedLayers()) {
      if (layer.kind !== "image" || !isMotionSrc(layer.src)) continue;
      for (const id of groupedIds(state, layer.id)) ids.add(id);
    }
    return state.layers.filter((layer): layer is ImageLayer => layer.kind === "image" && ids.has(layer.id) && isMotionSrc(layer.src));
  };

  const syncForm = () => {
    const title = panelText("title");
    const body = panelText("body");
    const sizeAnchor = selectedLayers().length > 0 ? resetButton : textFields;
    if (cardSizeFields.nextElementSibling !== sizeAnchor) sizeAnchor.before(cardSizeFields);
    const texts = selectedLayers().filter(isTextLayer);
    if (enterField && enterOnce && enterLoop) {
      const picked = enterTargets();
      enterField.hidden = selectedLayers().length === 0;
      const pressed = (mode: LayerEnter) => picked.length > 0 && picked.every((layer) => layer.enter === mode);
      enterOnce.setAttribute("aria-pressed", pressed("once") ? "true" : "false");
      enterLoop.setAttribute("aria-pressed", pressed("loop") ? "true" : "false");
    }
    if (motionField && motionLabel && motionOnce && motionLoop) {
      const clips = motionLayers();
      const background = clips.length === 0 && state.background?.mode === "video" && (backgroundOn || selectedLayers().length === 0) ? state.background : null;
      motionField.hidden = clips.length === 0 && !background;
      motionLabel.textContent = clips.length > 0 ? "재생" : "동영상 재생";
      const sources = clips.length > 0 ? clips : background ? [background] : [];
      const onceOn = sources.length > 0 && sources.every((item) => mediaPlayOf(item) === "once");
      const loopOn = sources.length > 0 && sources.every((item) => mediaPlayOf(item) === "loop");
      motionOnce.setAttribute("aria-pressed", onceOn ? "true" : "false");
      motionLoop.setAttribute("aria-pressed", loopOn ? "true" : "false");
    }
    textFields.hidden = texts.length === 0;
    titleFields.hidden = !texts.some((layer) => layer.kind === "title");
    bodyFields.hidden = !texts.some((layer) => layer.kind === "body");
    const imageSelected = selectedLayers().some((layer) => layer.kind === "image");
    if (!imageSelected) imageAdjustOpen = false;
    imageFields.hidden = !imageSelected;
    if (imageSelected && imageFields.nextElementSibling !== sourceGrid) sourceGrid.before(imageFields);
    else if (!imageSelected && sourceFile.nextElementSibling !== imageFields) sourceFile.after(imageFields);
    imageAdjustFields.hidden = !imageAdjustOpen;
    fontScaleField.hidden = texts.length < 2;
    if (document.activeElement !== titleInput) titleInput.value = title.text;
    if (document.activeElement !== bodyInput) bodyInput.value = body.text;
    if (document.activeElement !== titleHexInput) {
      titleColorInput.value = title.color;
      titleHexInput.value = title.color;
    }
    if (document.activeElement !== bodyHexInput) {
      bodyColorInput.value = body.color;
      bodyHexInput.value = body.color;
    }
    if (document.activeElement !== hexInput) {
      colorInput.value = state.color;
      hexInput.value = state.color;
    }
    titleFontSelect.value = title.fontId;
    bodyFontSelect.value = body.fontId;
    titleWeightSelect.value = String(title.weight);
    bodyWeightSelect.value = String(body.weight);
    titleBlendSelect.value = textBlend(title);
    bodyBlendSelect.value = textBlend(body);
    imageBlendSelect.value = imageBlend(panelImage());
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-text-kind]")) {
      const layer = button.dataset.textKind === "title" ? title : body;
      const style = button.dataset.textStyle as TextToggle | undefined;
      const on = style ? styleOn(layer, style) : layer.align === button.dataset.textAlign;
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const shape = panelShape();
    const line = panelLine();
    const pen = panelPen();
    shapeSizeField.hidden = !shape;
    shapeRadiusField.hidden = !shape || shape.shape === "ellipse" || Boolean(shape.nodes && shape.nodes.length >= 2);
    shapeColorField.hidden = !shape;
    shapeStrokeFields.hidden = !shape;
    shapeEffects.hidden = !shape;
    lineFields.hidden = !line;
    penFields.hidden = !pen;
    penButton.setAttribute("aria-pressed", penMode ? "true" : "false");
    selectButton.setAttribute("aria-pressed", penMode ? "false" : "true");
    if (shape && document.activeElement !== shapeHexInput) {
      shapeColorInput.value = shape.color;
      shapeHexInput.value = shape.color;
      shapeBlendSelect.value = shapeBlend(shape);
    }
    syncGradient("studio-title", title.color, title.gradient ?? null);
    syncGradient("studio-body", body.color, body.gradient ?? null);
    syncGradient("studio-shape", shape?.color ?? rgbToHex(0, 0, 0), shape?.gradient ?? null);
    const stroke = shape ? shapeStroke(shape) : null;
    if (stroke && document.activeElement !== strokeHexInput) {
      strokeColorInput.value = stroke.color;
      strokeHexInput.value = stroke.color;
    }
    syncGradient("studio-stroke", stroke?.color ?? rgbToHex(0, 0, 0), stroke?.gradient ?? null);
    if (line && document.activeElement !== lineHexInput) {
      lineColorInput.value = line.color;
      lineHexInput.value = line.color;
      for (const button of root.querySelectorAll<HTMLButtonElement>("[data-line-cap]")) {
        button.setAttribute("aria-pressed", button.dataset.lineCap === line.cap ? "true" : "false");
      }
      for (const button of root.querySelectorAll<HTMLButtonElement>("[data-line-arrow]")) {
        const on = button.dataset.lineArrow === "start" ? line.start : line.end;
        button.setAttribute("aria-pressed", on ? "true" : "false");
      }
    }
    if (pen) {
      const stroke = pen.stroke || rgbToHex(0, 0, 0);
      if (document.activeElement !== penStrokeHexInput) {
        penStrokeInput.value = stroke;
        penStrokeHexInput.value = stroke;
      }
      penFillToggle.checked = Boolean(pen.fill);
      penFillInput.disabled = !pen.fill;
      penFillHexInput.disabled = !pen.fill;
      if (pen.fill && document.activeElement !== penFillHexInput) {
        penFillInput.value = pen.fill;
        penFillHexInput.value = pen.fill;
      }
    }
    if (document.activeElement !== codeInput) codeInput.value = state.code;
    markTheme(panelImage().src);
  };

  let enterOnShow = true;
  const redraw = async (): Promise<void> => {
    const token = ++drawToken;
    clampLayout();
    syncForm();
    syncSizeControls();
    root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(paintRangeFill);
    const preset = presetOf(state.presetId);
    meta.textContent = `${state.cardWidth} × ${state.cardHeight} · ${preset.name}`;
    syncConference();
    exportCode.textContent = designToCode(state, aspectOf, extraFonts());
    fitCodeInput();
    syncRadiusControls();
    updateScale();

    const loadFace = (layer: TextLayer) => {
      const family = fontStack(layer.fontId, extraFonts()).split(",")[0]?.replaceAll('"', "").trim();
      if (!family) return Promise.resolve();
      return document.fonts.load(`${layer.italic ? "italic " : ""}${layer.weight} ${layer.size}px "${family}"`);
    };
    try {
      await Promise.all(state.layers.filter(isTextLayer).map(loadFace));
    } catch {
      /* the canvas stack falls through to the next family */
    }
    if (token !== drawToken) return;

    if (state.code.trim()) {
      setImageLoading(false);
      canvas.hidden = true;
      iframe.hidden = false;
      const input = await codeDocument();
      if (token !== drawToken) return;
      iframe.srcdoc = studioSrcdoc(input);
      syncOverlay();
      return;
    }

    iframe.hidden = true;
    canvas.hidden = false;
    // A background video starts loading now, ahead of the layer images. Its still only stands in until the first frame, so the page does not wait for it.
    const videoUrl = backgroundVideoUrl();
    if (videoUrl) backgroundVideo(videoUrl);
    const urls = [...new Set([...imageLayers().map((layer) => srcUrl(layer.src)), videoUrl ? "" : backgroundStill()].filter(Boolean))];
    setImageLoading(urls.some((url) => !imageReady(url)));
    await Promise.all(urls.map((url) => loadImage(url).catch(() => null)));
    if (token !== drawToken || !canvas.isConnected) return;
    clampLayout();
    exportCode.textContent = designToCode(state, aspectOf, extraFonts());
    if (enterOnShow) {
      enterSkip.clear();
      for (const layer of state.layers) if (layer.enter === "once" || layer.enter === "loop") enterSkip.add(layer.id);
      // The still waits under a motion that is about to start, so it does not flash first.
      for (const layer of state.layers) if (layerMotionPreset(layer)) layerMotionSkip.add(layer.id);
    }
    paint();
    setImageLoading(false);
    syncVideoLoop();
    if (enterOnShow) {
      enterOnShow = false;
      void playEnter();
      playLayerMotions();
    }
  };

  /** Shift+click steps by STEP_SHIFT. Each click is one undo step. */
  const bindSteps = (range: HTMLInputElement, apply: (value: number) => void, read: () => number, before?: () => void) => {
    for (const button of range.parentElement?.querySelectorAll<HTMLButtonElement>("[data-step]") ?? []) {
      button.addEventListener("click", (event) => {
        before?.();
        const delta = Number(button.dataset.step) * (event.shiftKey ? STEP_SHIFT : STEP);
        beginGesture(button);
        apply(Math.min(Number(range.max), Math.max(Number(range.min), read() + delta)));
        clampLayout();
        finishGesture(button);
        void redraw();
      });
    }
  };
  const bindPair = (
    range: HTMLInputElement,
    number: HTMLInputElement,
    apply: (value: number) => void,
    read: () => number,
    before?: () => void,
  ) => {
    bindSteps(range, apply, read, before);
    range.addEventListener("pointerdown", () => beginGesture(range));
    range.addEventListener("keydown", () => beginGesture(range));
    range.addEventListener("pointerup", () => finishGesture(range));
    range.addEventListener("pointercancel", () => finishGesture(range));
    range.addEventListener("keyup", () => finishGesture(range));
    range.addEventListener("input", () => {
      apply(Number(range.value));
      void redraw();
    });
    const commitNumber = () => {
      clampLayout();
      number.value = String(read());
      finishGesture(number);
    };
    number.addEventListener("focus", () => beginGesture(number));
    number.addEventListener("input", () => {
      if (number.value.trim() === "") return;
      apply(Number(number.value));
      void redraw();
    });
    number.addEventListener("change", commitNumber);
    number.addEventListener("blur", commitNumber);
  };

  sizeRange.addEventListener("pointerdown", captureSizeRatio);
  sizeRange.addEventListener("keydown", captureSizeRatio);
  sizeNumber.addEventListener("focus", captureSizeRatio);
  bindPair(sizeRange, sizeNumber, (value) => {
    const screen = fitScaleFor(state.cardWidth, state.cardHeight) * previewZoom;
    const next = scaleCardSize(
      Math.max(1, state.cardWidth),
      Math.max(1, Math.round(state.cardWidth * sizeRatio)),
      value,
    );
    state.cardWidth = next.cardWidth;
    state.cardHeight = next.cardHeight;
    const factor = state.cardWidth / Math.max(1, sizeBase.cardWidth);
    for (const layer of imageLayers()) {
      const base = sizeBase.images.get(layer.id);
      if (!base) continue;
      layer.width = clampImageWidth(base.width * factor);
      const imageFactor = layer.width / Math.max(1, base.width);
      layer.x = Math.round(base.x * imageFactor);
      layer.y = Math.round(base.y * imageFactor);
    }
    const nextFit = fitScaleFor(state.cardWidth, state.cardHeight);
    if (nextFit > 0 && Number.isFinite(screen) && screen > 0) previewZoom = screen / nextFit;
  }, () => state.cardWidth, captureSizeRatio);
  bindPair(widthRange, widthNumber, (value) => {
    state.cardWidth = clampCardSize(value);
    for (const layer of state.layers) {
      if (isTextLayer(layer)) layer.size = clampFontSize(layer.size, state.cardWidth);
    }
  }, () => state.cardWidth);
  bindPair(heightRange, heightNumber, (value) => {
    state.cardHeight = value;
  }, () => state.cardHeight);
  const selectedTextSizes = () => selectedLayers().filter(isTextLayer).map((layer) => layer.size);
  bindPair(fontScaleRange, fontScaleNumber, (value) => {
    if (!fontBase) {
      fontBase = selectedLayers()
        .filter(isTextLayer)
        .map((layer) => ({ id: layer.id, size: layer.size }));
    }
    const next = scaleFontSizes(
      fontBase.map((item) => item.size),
      value,
      state.cardWidth,
    );
    fontBase.forEach((item, index) => {
      const layer = layerById(item.id);
      if (layer && isTextLayer(layer)) layer.size = next[index] ?? layer.size;
    });
  }, () => {
    const sizes = selectedTextSizes();
    return sizes.length > 0 ? Math.max(...sizes) : FONT_MIN;
  });
  bindPair(titleSizeRange, titleSizeNumber, (value) => {
    panelText("title").size = clampFontSize(value, state.cardWidth);
  }, () => panelText("title").size);
  bindPair(bodySizeRange, bodySizeNumber, (value) => {
    panelText("body").size = clampFontSize(value, state.cardWidth);
  }, () => panelText("body").size);
  bindPair(imageRange, imageNumber, (value) => {
    panelImage().width = value;
  }, () => panelImage().width);
  bindPair(imageRadiusRange, imageRadiusNumber, (value) => {
    panelImage().radius = clampRadius(value);
  }, () => panelImage().radius);
  bindPair(shapeSizeRange, shapeSizeNumber, (value) => {
    const layer = panelShape();
    if (!layer) return;
    const from = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
    const nodes = layer.nodes ? structuredClone(layer.nodes) : null;
    Object.assign(layer, scaleShapeBox(layer, value));
    if (nodes) layer.nodes = transformNodes(nodes, from, layer);
  }, () => {
    const layer = panelShape();
    return layer ? Math.round(Math.max(layer.width, layer.height)) : SHAPE_MIN;
  });
  bindPair(shapeRadiusRange, shapeRadiusNumber, (value) => {
    const layer = panelShape();
    if (layer) layer.radius = clampRadius(value);
  }, () => panelShape()?.radius ?? 0);
  const withShadow = (layer: ShapeLayer, patch: Partial<ReturnType<typeof shapeShadow>>) => {
    layer.shadow = { ...shapeShadow(layer), ...patch };
  };
  bindPair(shadowSizeRange, shadowSizeNumber, (value) => {
    const layer = panelShape();
    if (layer) withShadow(layer, { size: clampUnit(value, SHADOW_SIZE_MAX) });
  }, () => (panelShape() ? shapeShadow(panelShape()!).size : 0));
  bindPair(shadowBlurRange, shadowBlurNumber, (value) => {
    const layer = panelShape();
    if (layer) withShadow(layer, { blur: clampUnit(value, SHADOW_BLUR_MAX) });
  }, () => (panelShape() ? shapeShadow(panelShape()!).blur : 0));
  bindPair(shadowDistanceRange, shadowDistanceNumber, (value) => {
    const layer = panelShape();
    if (layer) withShadow(layer, { distance: clampUnit(value, SHADOW_DISTANCE_MAX) });
  }, () => (panelShape() ? shapeShadow(panelShape()!).distance : 0));
  bindPair(shadowOpacityRange, shadowOpacityNumber, (value) => {
    const layer = panelShape();
    if (layer) withShadow(layer, { opacity: clampUnit(value, 100) });
  }, () => (panelShape() ? shapeShadow(panelShape()!).opacity : 0));
  const withStroke = (layer: ShapeLayer, patch: Partial<ReturnType<typeof shapeStroke>>) => {
    layer.stroke = { ...shapeStroke(layer), ...patch };
  };
  bindPair(strokeWidthRange, strokeWidthNumber, (value) => {
    const layer = panelShape();
    if (layer) withStroke(layer, { width: clampUnit(value, LINE_WIDTH_MAX) });
  }, () => (panelShape() ? shapeStroke(panelShape()!).width : 0));
  bindPair(strokeOpacityRange, strokeOpacityNumber, (value) => {
    const layer = panelShape();
    if (layer) withStroke(layer, { opacity: clampUnit(value, 100) });
  }, () => (panelShape() ? shapeStroke(panelShape()!).opacity : 100));
  bindPair(shapeOpacityRange, shapeOpacityNumber, (value) => {
    const layer = panelShape();
    if (!layer) return;
    const opacity = clampUnit(value, 100);
    if (opacity >= 100) delete layer.opacity;
    else layer.opacity = opacity;
  }, () => layerOpacity(panelShape() ?? { opacity: 100 }));
  bindPair(shapeBlurRange, shapeBlurNumber, (value) => {
    const layer = panelShape();
    if (!layer) return;
    const blur = clampUnit(value, LAYER_BLUR_MAX);
    layer.blurFrom = blur;
    layer.blurTo = blur;
  }, () => {
    const layer = panelShape();
    if (!layer) return 0;
    return Math.round((clampUnit(layer.blurFrom ?? 0, LAYER_BLUR_MAX) + clampUnit(layer.blurTo ?? 0, LAYER_BLUR_MAX)) / 2);
  });
  bindPair(shapeBlurBottomRange, shapeBlurBottomNumber, (value) => {
    const layer = panelShape();
    if (!layer) return;
    const blur = clampUnit(value, LAYER_BLUR_MAX);
    if (blur <= 0) delete layer.blurBottom;
    else layer.blurBottom = blur;
  }, () => layerBlurBottom(panelShape() ?? {}));
  bindPair(imageOpacityRange, imageOpacityNumber, (value) => {
    const layer = panelImage();
    const opacity = clampUnit(value, 100);
    if (opacity >= 100) delete layer.opacity;
    else layer.opacity = opacity;
  }, () => layerOpacity(panelImage()));
  bindPair(imageBlurRange, imageBlurNumber, (value) => {
    const layer = panelImage();
    const blur = clampUnit(value, LAYER_BLUR_MAX);
    if (blur <= 0) delete layer.blur;
    else layer.blur = blur;
  }, () => imageBlur(panelImage()));
  bindPair(imageBlurBottomRange, imageBlurBottomNumber, (value) => {
    const layer = panelImage();
    const blur = clampUnit(value, LAYER_BLUR_MAX);
    if (blur <= 0) delete layer.blurBottom;
    else layer.blurBottom = blur;
  }, () => layerBlurBottom(panelImage()));
  const setImageAdjust = (key: "brightness" | "contrast" | "saturation" | "hue", value: number, limit: number) => {
    const layer = adjustTarget() ?? panelImage();
    if (layer.kind !== "image" || !selected.has(layer.id)) return;
    const amount = clampSigned(value, limit);
    if (amount === 0) delete layer[key];
    else layer[key] = amount;
  };
  bindPair(imageBrightnessRange, imageBrightnessNumber, (value) => {
    setImageAdjust("brightness", value, IMAGE_TONE_LIMIT);
  }, () => imageAdjust(adjustTarget() ?? panelImage()).brightness);
  bindPair(imageContrastRange, imageContrastNumber, (value) => {
    setImageAdjust("contrast", value, IMAGE_TONE_LIMIT);
  }, () => imageAdjust(adjustTarget() ?? panelImage()).contrast);
  bindPair(imageSaturationRange, imageSaturationNumber, (value) => {
    setImageAdjust("saturation", value, IMAGE_TONE_LIMIT);
  }, () => imageAdjust(adjustTarget() ?? panelImage()).saturation);
  bindPair(imageHueRange, imageHueNumber, (value) => {
    setImageAdjust("hue", value, IMAGE_HUE_LIMIT);
  }, () => imageAdjust(adjustTarget() ?? panelImage()).hue);
  bindPair(lineWidthRange, lineWidthNumber, (value) => {
    const layer = panelLine();
    if (layer) layer.stroke = Math.min(LINE_WIDTH_MAX, Math.max(LINE_WIDTH_MIN, Math.round(value)));
  }, () => panelLine()?.stroke ?? LINE_WIDTH_DEFAULT);
  bindPair(lineOpacityRange, lineOpacityNumber, (value) => {
    const layer = panelLine();
    if (!layer) return;
    const opacity = clampUnit(value, 100);
    if (opacity >= 100) delete layer.opacity;
    else layer.opacity = opacity;
  }, () => layerOpacity(panelLine() ?? { opacity: 100 }));
  const setLineFade = (layer: LineLayer, key: "fadeStart" | "fadeEnd", value: number) => {
    const amount = clampUnit(value, 100);
    if (amount <= 0) delete layer[key];
    else layer[key] = amount;
  };
  bindPair(lineFadeRange, lineFadeNumber, (value) => {
    const layer = panelLine();
    if (!layer) return;
    const amount = clampUnit(value, 100);
    setLineFade(layer, "fadeStart", amount);
    setLineFade(layer, "fadeEnd", amount);
  }, () => {
    const layer = panelLine();
    if (!layer) return 0;
    const fade = lineFade(layer);
    return fade.start === fade.end ? fade.start : Math.round((fade.start + fade.end) / 2);
  });
  bindPair(lineFadeStartRange, lineFadeStartNumber, (value) => {
    const layer = panelLine();
    if (layer) setLineFade(layer, "fadeStart", value);
  }, () => (panelLine() ? lineFade(panelLine()!).start : 0));
  bindPair(lineFadeEndRange, lineFadeEndNumber, (value) => {
    const layer = panelLine();
    if (layer) setLineFade(layer, "fadeEnd", value);
  }, () => (panelLine() ? lineFade(panelLine()!).end : 0));
  bindPair(penWidthRange, penWidthNumber, (value) => {
    const layer = panelPen();
    if (layer) layer.strokeWidth = Math.min(LINE_WIDTH_MAX, Math.max(0, Math.round(value)));
  }, () => panelPen()?.strokeWidth ?? 0);
  const bindSelect = (select: HTMLSelectElement, apply: () => void) => {
    select.addEventListener("focus", () => beginGesture(select));
    select.addEventListener("change", () => {
      apply();
      finishGesture(select);
      void redraw();
    });
    select.addEventListener("blur", () => finishGesture(select));
  };
  bindSelect(shapeBlendSelect, () => {
    const layer = panelShape();
    const blend = SHAPE_BLENDS.find((item) => item === shapeBlendSelect.value);
    if (layer && blend) layer.blend = blend;
  });
  bindSelect(titleFontSelect, () => {
    panelText("title").fontId = titleFontSelect.value;
  });
  bindSelect(bodyFontSelect, () => {
    panelText("body").fontId = bodyFontSelect.value;
  });
  bindSelect(titleWeightSelect, () => {
    panelText("title").weight = Number(titleWeightSelect.value);
  });
  bindSelect(bodyWeightSelect, () => {
    panelText("body").weight = Number(bodyWeightSelect.value);
  });
  const bindTextBlend = (select: HTMLSelectElement, kind: TextKind) => {
    bindSelect(select, () => {
      const blend = SHAPE_BLENDS.find((item) => item === select.value);
      if (blend) panelText(kind).blend = blend;
    });
  };
  bindTextBlend(titleBlendSelect, "title");
  bindTextBlend(bodyBlendSelect, "body");
  bindSelect(imageBlendSelect, () => {
    const blend = SHAPE_BLENDS.find((item) => item === imageBlendSelect.value);
    if (blend) panelImage().blend = blend;
  });
  for (const control of imageShadows) {
    if (!control) continue;
    bindPair(control.range, control.number, (value) => {
      const layer = panelImage();
      layer.shadow = { ...shapeShadow(layer), [control.key]: clampUnit(value, control.max) };
    }, () => shapeShadow(panelImage())[control.key]);
  }
  for (const control of textShadows) {
    if (!control) continue;
    bindPair(control.range, control.number, (value) => {
      const layer = panelText(control.kind);
      layer.shadow = { ...shapeShadow(layer), [control.key]: clampUnit(value, control.max) };
    }, () => shapeShadow(panelText(control.kind))[control.key]);
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-text-kind]")) {
    button.addEventListener("click", () => {
      const layer = panelText(button.dataset.textKind === "body" ? "body" : "title");
      const style = button.dataset.textStyle as TextToggle | undefined;
      const align = TEXT_ALIGNS.find((item) => item === button.dataset.textAlign);
      beginGesture(button);
      if (style === "bold") layer.weight = isBold(layer) ? REGULAR_WEIGHT : BOLD_WEIGHT;
      else if (style) layer[style] = !layer[style];
      else if (align) layer.align = align;
      finishGesture(button);
      void redraw();
    });
  }
  const bindDefault = (id: string, question: string, done: string, run: (() => Promise<boolean>) | undefined) => {
    root.querySelector(id)?.addEventListener("click", () => {
      void (async () => {
        if (!run || !(await confirmProceed(question))) return;
        showToast((await run()) ? done : "기본값을 저장하지 못했습니다. 로컬 개발 서버에서만 세팅할 수 있습니다.");
      })();
    });
  };
  bindDefault("#studio-set-page-default", "이 페이지만 지금 상태로 기본값에 세팅하고 진행하시겠습니까?", "이 페이지를 기본값으로 세팅하였습니다.", actions.onSetPageDefault);
  bindDefault("#studio-set-deck-default", "전체 페이지를 지금 상태로 기본값에 세팅하고 진행하시겠습니까?", "전체 페이지를 기본값으로 세팅하였습니다.", actions.onSetDeckDefault);
  const loadDefault = root.querySelector<HTMLButtonElement>("#studio-load-page-default");
  if (loadDefault) {
    const load = actions.onLoadPageDefault;
    loadDefault.disabled = !load;
    loadDefault.title = load ? "" : "저장된 기본값에 없는 페이지입니다.";
    loadDefault.addEventListener("click", () => {
      void (async () => {
        if (!load || !(await confirmProceed("이 페이지를 저장된 기본값으로 바꾸고 진행하시겠습니까? 바꾼 뒤에도 ⌘Z로 되돌릴 수 있습니다."))) return;
        load();
        showToast("이 페이지를 기본값으로 불러왔습니다.");
      })();
    });
  }
  titleInput.addEventListener("focus", () => beginGesture(titleInput));
  titleInput.addEventListener("input", () => {
    panelText("title").text = titleInput.value;
    void redraw();
  });
  titleInput.addEventListener("blur", () => finishGesture(titleInput));
  bodyInput.addEventListener("focus", () => beginGesture(bodyInput));
  bodyInput.addEventListener("input", () => {
    panelText("body").text = bodyInput.value;
    void redraw();
  });
  bodyInput.addEventListener("blur", () => finishGesture(bodyInput));
  const bindColor = (
    picker: HTMLInputElement,
    hexField: HTMLInputElement,
    apply: (hex: string) => void,
    read: () => string,
  ) => {
    const palette = document.createElement("div");
    palette.className = "studio__palette";
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", `${(picker.getAttribute("aria-label") ?? "").replace(/ 피커$/, "")} 디자인 시스템 색`);
    palette.innerHTML = DESIGN_COLORS.map(
      ({ token, label }) =>
        `<button type="button" class="studio__palette-swatch" data-token="${token}" style="background: var(--${token})" aria-label="${label}" title="${label}"></button>`,
    ).join("");
    picker.parentElement?.after(palette);
    palette.addEventListener("click", (event) => {
      const token = (event.target as HTMLElement).closest<HTMLElement>("[data-token]")?.dataset.token;
      // Read at click time: bg and fg follow the app's light or dark mode.
      const hex = token ? normalizeHex(getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim()) : null;
      if (!hex) return;
      beginGesture(palette);
      apply(hex);
      picker.value = hex;
      hexField.value = hex;
      void redraw();
      finishGesture(palette);
    });
    picker.addEventListener("pointerdown", () => beginGesture(picker));
    picker.addEventListener("change", () => finishGesture(picker));
    picker.addEventListener("input", () => {
      const hex = normalizeHex(picker.value);
      if (!hex) return;
      apply(hex);
      hexField.value = hex;
      void redraw();
    });
    hexField.addEventListener("focus", () => beginGesture(hexField));
    hexField.addEventListener("input", () => {
      const hex = normalizeHex(hexField.value);
      if (!hex) return;
      apply(hex);
      picker.value = hex;
      void redraw();
    });
    hexField.addEventListener("blur", () => {
      if (!normalizeHex(hexField.value)) hexField.value = read();
      finishGesture(hexField);
    });
  };
  bindColor(colorInput, hexInput, (hex) => {
    state.color = hex;
  }, () => state.color);
  bindColor(titleColorInput, titleHexInput, (hex) => {
    const layer = panelText("title");
    layer.color = hex;
    if (layer.gradient) layer.gradient = { ...layer.gradient, from: hex };
  }, () => panelText("title").color);
  bindColor(bodyColorInput, bodyHexInput, (hex) => {
    const layer = panelText("body");
    layer.color = hex;
    if (layer.gradient) layer.gradient = { ...layer.gradient, from: hex };
  }, () => panelText("body").color);
  bindColor(shapeColorInput, shapeHexInput, (hex) => {
    const layer = panelShape();
    if (!layer) return;
    layer.color = hex;
    if (layer.gradient) layer.gradient = { ...layer.gradient, from: hex };
  }, () => panelShape()?.color ?? rgbToHex(0, 0, 0));
  const bindGradient = (
    prefix: string,
    read: () => { color: string; gradient?: LinearGradient | null },
    write: (color: string, gradient: LinearGradient | null) => void,
  ) => {
    const toggle = root.querySelector<HTMLButtonElement>(`#${prefix}-gradient-toggle`);
    const endColor = root.querySelector<HTMLInputElement>(`#${prefix}-end`);
    const endHex = root.querySelector<HTMLInputElement>(`#${prefix}-end-hex`);
    const angleRange = root.querySelector<HTMLInputElement>(`#${prefix}-angle`);
    const angleNumber = root.querySelector<HTMLInputElement>(`#${prefix}-angle-number`);
    if (!toggle || !endColor || !endHex || !angleRange || !angleNumber) return;
    toggle.addEventListener("click", () => {
      const current = read();
      beginGesture(toggle);
      if (current.gradient) write(current.color, null);
      else write(current.color, { angle: 0, from: current.color, to: inkHex(current.color) });
      finishGesture(toggle);
      void redraw();
    });
    bindColor(endColor, endHex, (hex) => {
      const current = read();
      if (!current.gradient) return;
      write(current.color, { ...current.gradient, to: hex });
    }, () => read().gradient?.to ?? rgbToHex(0, 0, 0));
    bindPair(angleRange, angleNumber, (value) => {
      const current = read();
      if (!current.gradient) return;
      const angle = ((Math.round(value) % 360) + 360) % 360;
      write(current.color, { ...current.gradient, angle });
    }, () => read().gradient?.angle ?? 0);
  };
  bindGradient("studio-title", () => panelText("title"), (color, gradient) => {
    const layer = panelText("title");
    layer.color = color;
    layer.gradient = gradient;
  });
  bindGradient("studio-body", () => panelText("body"), (color, gradient) => {
    const layer = panelText("body");
    layer.color = color;
    layer.gradient = gradient;
  });
  bindGradient("studio-shape", () => panelShape() ?? { color: rgbToHex(0, 0, 0), gradient: null }, (color, gradient) => {
    const layer = panelShape();
    if (!layer) return;
    layer.color = color;
    layer.gradient = gradient;
  });
  bindColor(strokeColorInput, strokeHexInput, (hex) => {
    const layer = panelShape();
    if (!layer) return;
    const stroke = shapeStroke(layer);
    layer.stroke = { ...stroke, color: hex, gradient: stroke.gradient ? { ...stroke.gradient, from: hex } : null };
  }, () => (panelShape() ? shapeStroke(panelShape()!).color : rgbToHex(0, 0, 0)));
  bindGradient("studio-stroke", () => {
    const layer = panelShape();
    const stroke = layer ? shapeStroke(layer) : null;
    return { color: stroke?.color ?? rgbToHex(0, 0, 0), gradient: stroke?.gradient ?? null };
  }, (color, gradient) => {
    const layer = panelShape();
    if (!layer) return;
    layer.stroke = { ...shapeStroke(layer), color, gradient };
  });
  bindColor(lineColorInput, lineHexInput, (hex) => {
    const layer = panelLine();
    if (layer) layer.color = hex;
  }, () => panelLine()?.color ?? rgbToHex(0, 0, 0));
  bindColor(penStrokeInput, penStrokeHexInput, (hex) => {
    const layer = panelPen();
    if (layer) layer.stroke = hex;
  }, () => panelPen()?.stroke || rgbToHex(0, 0, 0));
  bindColor(penFillInput, penFillHexInput, (hex) => {
    const layer = panelPen();
    if (layer && penFillToggle.checked) layer.fill = hex;
  }, () => panelPen()?.fill || rgbToHex(0, 0, 0));
  const applyRadius = (raw: string) => {
    state.radius = clampRadius(Number(raw));
    syncRadiusControls();
    void redraw();
  };
  bindSteps(radiusRange, (value) => {
    state.radius = clampRadius(value);
    syncRadiusControls();
  }, () => state.radius);
  radiusRange.addEventListener("pointerdown", () => beginGesture(radiusRange));
  radiusRange.addEventListener("keydown", () => beginGesture(radiusRange));
  radiusRange.addEventListener("pointerup", () => finishGesture(radiusRange));
  radiusRange.addEventListener("pointercancel", () => finishGesture(radiusRange));
  radiusRange.addEventListener("keyup", () => finishGesture(radiusRange));
  radiusRange.addEventListener("input", () => applyRadius(radiusRange.value));
  radiusNumber.addEventListener("focus", () => beginGesture(radiusNumber));
  radiusNumber.addEventListener("input", () => applyRadius(radiusNumber.value));
  radiusNumber.addEventListener("blur", () => finishGesture(radiusNumber));
  radiusNumber.addEventListener("change", () => finishGesture(radiusNumber));

  codeInput.addEventListener("focus", () => beginGesture(codeInput));
  codeInput.addEventListener("input", () => {
    state.code = codeInput.value;
    void redraw();
  });
  codeInput.addEventListener("blur", () => finishGesture(codeInput));

  const applyHistory = (next: StudioState, zoom: number) => {
    assignStudio(state, next);
    previewZoom = zoom;
    syncHistoryButtons();
    void redraw();
  };
  undoButton.addEventListener("click", () => {
    endCrop(false);
    finishGesture();
    const prev = undoStack.pop();
    const zoom = undoZoom.pop();
    if (!prev || zoom === undefined) {
      syncHistoryButtons();
      return;
    }
    redoStack.push(cloneStudio(state));
    redoZoom.push(previewZoom);
    applyHistory(prev, zoom);
  });
  redoButton.addEventListener("click", () => {
    endCrop(false);
    finishGesture();
    const next = redoStack.pop();
    const zoom = redoZoom.pop();
    if (!next || zoom === undefined) {
      syncHistoryButtons();
      return;
    }
    undoStack.push(cloneStudio(state));
    undoZoom.push(previewZoom);
    applyHistory(next, zoom);
  });
  syncHistoryButtons();

  root.querySelector("#studio-tab-design")?.addEventListener("click", () => showPanel("design"));
  root.querySelector("#studio-tab-code")?.addEventListener("click", () => showPanel("code"));
  root.querySelector("#studio-tab-assets")?.addEventListener("click", () => showPanel("assets"));
  root.querySelector(".studio__tabs")?.addEventListener("keydown", (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const tabs = [...root.querySelectorAll<HTMLButtonElement>(".studio__tab")];
    const current = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    if (current < 0 || tabs.length === 0) return;
    event.preventDefault();
    const next = tabs[(current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    if (!next) return;
    const panel = next.id === "studio-tab-code" ? "code" : next.id === "studio-tab-assets" ? "assets" : "design";
    showPanel(panel);
    next.focus();
  });

  const themeGrid = root.querySelector<HTMLElement>("#studio-sources");
  const themeFile = root.querySelector<HTMLInputElement>("#studio-theme-file");
  const themeButtons = () => [...(themeGrid?.querySelectorAll<HTMLButtonElement>("[data-theme-slug]") ?? [])];
  const renderThemes = () => {
    if (themeGrid) themeGrid.innerHTML = themeOptions(config, panelImage().src);
    markThemeInk(root);
  };
  markThemeInk(root);
  const pickTheme = (button: HTMLButtonElement, focus: boolean) => {
    const src = button.dataset.themeSlug;
    if (!src) return;
    beginGesture(button);
    selectTheme(src, focus);
    finishGesture(button);
  };
  const controlFileButton = (target: EventTarget | null): HTMLButtonElement | null => {
    if (!(target instanceof Element)) return null;
    const button = target.closest<HTMLButtonElement>("[data-theme-slug]");
    if (!button || !themeGrid?.contains(button)) return null;
    const src = button.dataset.themeSlug ?? "";
    const pageId = config.pageId;
    if (pageId && src.startsWith(`pres:${pageId}/`)) return button;
    return null;
  };
  const deletePageFile = async (src: string) => {
    const pageId = config.pageId;
    const project = config.project;
    if (!pageId || !project || !src.startsWith(`pres:${pageId}/`)) return;
    const name = src.slice(`pres:${pageId}/`.length);
    if (!name || name.includes("/") || name.includes("\\")) return;
    const keys = await removePageFile(project, pageId, name);
    if (!keys) {
      showToast("파일을 지우지 못했습니다.");
      return;
    }
    const group = config.groups.find((item) => item.id === "page");
    if (group) {
      const index = group.items.findIndex((item) => item.src === src);
      if (index >= 0) group.items.splice(index, 1);
      sources = config.groups.flatMap((item) => item.items);
    }
    renderThemes();
    root.querySelector<HTMLButtonElement>("#studio-theme-add")?.focus();
    const drop = new Set([src, ...keys]);
    const backgroundKey = state.background
      ? `${state.background.mode === "video" ? "bgv" : "bg"}:${state.background.id}`
      : "";
    const used =
      state.layers.some((layer) => layer.kind === "image" && drop.has(layer.src)) ||
      state.background?.file === src ||
      state.background?.pair === src ||
      (backgroundKey !== "" && drop.has(backgroundKey));
    if (!used) return;
    commitLayers(() => {
      state.layers = state.layers.filter((layer) => !(layer.kind === "image" && drop.has(layer.src)));
      selected.clear();
      pruneGroups(state);
      if (state.background?.pair === src) delete state.background.pair;
      if (state.background && (state.background.file === src || drop.has(backgroundKey))) delete state.background;
      backgroundOn = false;
    });
  };
  const deleteControlFile = (button: HTMLButtonElement) => deletePageFile(button.dataset.themeSlug ?? "");
  themeGrid?.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("#studio-theme-add")) {
      themeFile?.click();
      return;
    }
    const button = target?.closest<HTMLButtonElement>("[data-theme-slug]");
    if (button) pickTheme(button, false);
  });
  themeGrid?.addEventListener("keydown", (event) => {
    const removable = controlFileButton(event.target);
    if (removable && (event.key === "Delete" || event.key === "Backspace") && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      void deleteControlFile(removable);
      return;
    }
    const key = event.key;
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(key)) return;
    if (!(event.target instanceof Element && event.target.matches("[data-theme-slug]"))) return;
    event.preventDefault();
    const themes = themeButtons();
    const index = themes.findIndex((button) => button === event.target);
    const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
    const next = themes[(index + delta + themes.length) % themes.length];
    if (next) pickTheme(next, true);
  });
  closeSourceMenu?.();
  sourceMenu?.remove();
  const controlMenu = document.createElement("div");
  controlMenu.className = "nav-popover studio-menu";
  controlMenu.setAttribute("role", "menu");
  controlMenu.setAttribute("aria-label", "컨트롤 이미지 메뉴");
  controlMenu.hidden = true;
  controlMenu.innerHTML = `<button type="button" class="nav-popover__item" role="menuitem" data-source-action="delete">삭제</button>`;
  document.body.append(controlMenu);
  sourceMenu = controlMenu;
  let controlTarget: HTMLButtonElement | null = null;
  const onControlOutside = (event: PointerEvent) => {
    if (event.target instanceof Node && controlMenu.contains(event.target)) return;
    closeControlMenu();
  };
  function closeControlMenu() {
    if (controlMenu.hidden) return;
    controlTarget = null;
    controlMenu.hidden = true;
    document.removeEventListener("pointerdown", onControlOutside, true);
  }
  closeSourceMenu = closeControlMenu;
  const openControlMenu = (button: HTMLButtonElement, clientX: number, clientY: number) => {
    controlTarget = button;
    controlMenu.hidden = false;
    const margin = 8;
    const { width, height } = controlMenu.getBoundingClientRect();
    const left = clientX + width + margin > window.innerWidth ? clientX - width : clientX;
    const top = clientY + height + margin > window.innerHeight ? clientY - height : clientY;
    controlMenu.style.left = `${Math.max(margin, left)}px`;
    controlMenu.style.top = `${Math.max(margin, top)}px`;
    document.addEventListener("pointerdown", onControlOutside, true);
    controlMenu.querySelector<HTMLButtonElement>("[data-source-action]")?.focus();
  };
  themeGrid?.addEventListener("contextmenu", (event) => {
    const button = controlFileButton(event.target);
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    openControlMenu(button, event.clientX, event.clientY);
  });
  controlMenu.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-source-action]") : null;
    const target = controlTarget;
    if (!button || button.disabled || !target) return;
    closeControlMenu();
    if (button.dataset.sourceAction === "delete") void deleteControlFile(target);
  });
  controlMenu.addEventListener("keydown", (event) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      const target = controlTarget;
      closeControlMenu();
      if (target) void deleteControlFile(target);
      return;
    }
    if (event.key !== "Escape" && event.key !== "Tab") return;
    event.preventDefault();
    const target = controlTarget;
    closeControlMenu();
    target?.focus();
  });
  if (themeFile) themeFile.accept = "image/*,video/mp4,video/webm,video/quicktime,.svg,.mov";
  themeFile?.addEventListener("change", () => {
    const picked = [...(themeFile.files ?? [])];
    themeFile.value = "";
    const pageId = config.pageId;
    const files = picked.filter(isPageMedia);
    if (!pageId || files.length === 0) return;
    void uploadPageFiles(config.project ?? "", pageId, files).then((saved) => {
      if (saved.length < files.length) showToast("파일을 페이지 폴더에 넣지 못했습니다.");
      root.querySelector<HTMLButtonElement>("#studio-theme-add")?.focus();
    });
  });
  {
    const onPageFiles = (event: Event) => {
      const detail = (event as CustomEvent<PageFileSource[]>).detail;
      const group = config.groups.find((item) => item.id === "page");
      if (!group || !Array.isArray(detail)) return;
      group.items.splice(0, group.items.length, ...detail);
      sources = config.groups.flatMap((item) => item.items);
      renderThemes();
    };
    document.addEventListener(PAGE_FILES_EVENT, onPageFiles);
    stopPageFiles = () => document.removeEventListener(PAGE_FILES_EVENT, onPageFiles);
  }
  const startThemeDrag = (event: DragEvent) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-theme-slug]") : null;
    const src = button?.dataset.themeSlug;
    if (!button || !src || !event.dataTransfer) return;
    event.dataTransfer.setData(THEME_DRAG, src);
    event.dataTransfer.effectAllowed = "copy";
    const image = button.querySelector("img");
    if (image) event.dataTransfer.setDragImage(image, image.width / 2, image.height / 2);
  };
  themeGrid?.addEventListener("dragstart", startThemeDrag);
  const assetGrid = root.querySelector<HTMLElement>("#studio-assets");
  assetGrid?.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-theme-slug]") : null;
    if (button) pickTheme(button, false);
  });
  assetGrid?.addEventListener("keydown", (event) => {
    const key = event.key;
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(key)) return;
    if (!(event.target instanceof Element && event.target.matches("[data-theme-slug]"))) return;
    event.preventDefault();
    const themes = [...assetGrid.querySelectorAll<HTMLButtonElement>("[data-theme-slug]")];
    const index = themes.findIndex((button) => button === event.target);
    const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
    const next = themes[(index + delta + themes.length) % themes.length];
    if (next) pickTheme(next, true);
  });
  assetGrid?.addEventListener("dragstart", startThemeDrag);
  assetGrid?.addEventListener("dragend", () => delete stage.dataset.dropping);

  root.querySelector("#studio-copy")?.addEventListener("click", async () => {
    const text = designToCode(state, aspectOf, extraFonts());
    exportCode.textContent = text;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    const button = root.querySelector<HTMLButtonElement>("#studio-copy");
    if (!button) return;
    button.textContent = "복사됨";
    window.setTimeout(() => {
      button.textContent = "현재 디자인을 코드로 복사";
    }, 1200);
  });

  const backgroundButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-background-mode]")];
  const backgroundClear = root.querySelector<HTMLButtonElement>("#studio-background-clear");
  const videoToggle = root.querySelector<HTMLButtonElement>("#studio-video-toggle");
  const videoButton = root.querySelector<HTMLButtonElement>("#studio-video");
  const gifButton = root.querySelector<HTMLButtonElement>("#studio-gif");
  const pdfButton = root.querySelector<HTMLButtonElement>("#studio-pdf");
  const exportNote = root.querySelector<HTMLElement>("#studio-export-note");
  const tintField = root.querySelector<HTMLElement>("#studio-tint-field");
  const tintOriginal = root.querySelector<HTMLButtonElement>("#studio-tint-original");
  const tintInput = root.querySelector<HTMLInputElement>("#studio-tint");
  const tintHex = root.querySelector<HTMLInputElement>("#studio-tint-hex");
  let exporting: { button: HTMLButtonElement; label: string; cancel: () => void } | null = null;
  const mp4Type = () =>
    typeof MediaRecorder === "undefined"
      ? ""
      : (["video/mp4;codecs=avc1", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) ?? "");

  syncConference = () => {
    const liveVideo = Boolean(config.conference && state.background?.mode === "video" && (state.background.file || backgroundRecord()?.video) && !state.code.trim());
    if (pdfButton && exporting?.button !== pdfButton) pdfButton.hidden = liveVideo;
    if (!config.conference) return;
    const codeMode = Boolean(state.code.trim());
    const offeredId = state.background?.id ?? presetBackgroundId();
    const offered = config.conference?.backgrounds.find((item) => item.id === offeredId) ?? null;
    const hasVideo = Boolean(offered?.video) || Boolean(state.background?.file);
    const video = state.background?.mode === "video" && hasVideo;
    const backgroundField = root.querySelector<HTMLElement>("#studio-background-field");
    if (backgroundField) backgroundField.hidden = !hasVideo && !state.background;
    for (const button of backgroundButtons) {
      button.hidden = !hasVideo;
      button.setAttribute("aria-pressed", state.background?.mode === button.dataset.backgroundMode ? "true" : "false");
    }
    if (backgroundClear) backgroundClear.hidden = !state.background;
    if (videoToggle) {
      videoToggle.hidden = !video || codeMode;
      const label = videoPaused ? "재생" : "일시정지";
      videoToggle.innerHTML = videoPaused ? playIcon : pauseIcon;
      videoToggle.setAttribute("aria-label", label);
      videoToggle.title = label;
    }
    if (videoButton && exporting?.button !== videoButton) {
      videoButton.hidden = !video || codeMode;
      videoButton.disabled = !mp4Type();
      videoButton.title = videoButton.disabled ? "이 브라우저는 MP4 녹화를 지원하지 않습니다. Chrome이나 Safari 최신 버전에서 열어 주세요." : "";
    }
    if (gifButton && exporting?.button !== gifButton) gifButton.hidden = !video || codeMode;
    if (tintField && tintOriginal && tintInput && tintHex) {
      const image = panelImage();
      tintField.hidden = sourceOf(image.src)?.kind !== "logo";
      tintOriginal.setAttribute("aria-pressed", image.tint ? "false" : "true");
      const color = image.tint ?? rgbToHex(255, 255, 255);
      tintInput.value = color;
      if (document.activeElement !== tintHex) tintHex.value = color;
    }
  };

  syncVideoLoop = () => {
    // The videos and the frame loop are shared. A page that was left (its canvas replaced) must not pause the open page's video or stop its loop.
    if (!canvas.isConnected) return;
    const url = backgroundVideoUrl();
    for (const [key, other] of videoCache) if (key !== url) other.pause();
    if (!url || state.code.trim() || exporting) {
      stopVideoLoop?.();
      stopVideoLoop = null;
      if (url) backgroundVideo(url).pause();
      return;
    }
    const video = backgroundVideo(url);
    const once = mediaPlayOf(state.background) === "once";
    const restart = videoEpoch !== motionEpoch;
    if (restart) videoEpoch = motionEpoch;
    video.loop = !once;
    if (restart && once) {
      try {
        video.currentTime = 0;
      } catch {
        /* the file can still be loading */
      }
    }
    if (videoPaused) video.pause();
    else if (restart || !once || !video.ended) playClip(video);
    if (stopVideoLoop) return;
    let frame = 0;
    let shown = -1;
    const tick = () => {
      if (!canvas.isConnected) {
        stop();
        video.pause();
        return;
      }
      if (video.readyState >= 2 && video.currentTime !== shown) {
        shown = video.currentTime;
        paint();
      }
      frame = requestAnimationFrame(tick);
    };
    const stop = () => cancelAnimationFrame(frame);
    stopVideoLoop = stop;
    frame = requestAnimationFrame(tick);
  };

  for (const button of backgroundButtons) {
    button.addEventListener("click", () => {
      const mode = button.dataset.backgroundMode === "video" ? "video" : "image";
      const id = state.background?.id ?? presetBackgroundId();
      if (!id || state.background?.mode === mode) return;
      const own = state.background;
      if (own?.file && own.pair) {
        recordChange(() => {
          state.background = { ...own, mode, file: own.pair, pair: own.file };
          if (mode === "image") delete state.background.play;
          backgroundOn = false;
          return true;
        });
        void redraw();
        return;
      }
      if (mode === "video" && !config.conference?.backgrounds.find((item) => item.id === id)?.video) return;
      recordChange(() => {
        state.background = { id, mode };
        backgroundOn = false;
        return true;
      });
      void redraw();
    });
  }
  backgroundClear?.addEventListener("click", () => {
    if (!state.background) return;
    recordChange(() => {
      delete state.background;
      backgroundOn = false;
      return true;
    });
    void redraw();
  });
  videoToggle?.addEventListener("click", () => {
    videoPaused = !videoPaused;
    syncConference();
    syncVideoLoop();
  });

  const tintTargets = (): ImageLayer[] => {
    const logos = selectedLayers().filter((layer): layer is ImageLayer => layer.kind === "image" && sourceOf(layer.src)?.kind === "logo");
    if (logos.length > 0) return logos;
    const image = panelImage();
    return sourceOf(image.src)?.kind === "logo" ? [image] : [];
  };
  const writeTint = (tint: string | null) => {
    for (const layer of tintTargets()) {
      if (tint) layer.tint = tint;
      else delete layer.tint;
    }
    tintOriginal?.setAttribute("aria-pressed", tint ? "false" : "true");
  };
  tintOriginal?.addEventListener("click", () => {
    recordChange(() => {
      const changed = tintTargets().some((layer) => layer.tint != null);
      writeTint(null);
      return changed;
    });
    void redraw();
  });
  if (tintInput && tintHex) {
    bindColor(tintInput, tintHex, (hex) => {
      writeTint(hex);
      paint();
    }, () => tintTargets()[0]?.tint ?? rgbToHex(255, 255, 255));
  }

  /** Locks editing while a file is written. The button turns into a cancel button with a progress. */
  const startExport = (button: HTMLButtonElement, cancel: () => void) => {
    exporting = { button, label: button.textContent ?? "", cancel };
    studio.dataset.recording = "true";
    for (const other of [videoButton, gifButton, pdfButton]) if (other && other !== button) other.disabled = true;
    syncVideoLoop();
  };
  const exportProgress = (note: string, percent: number) => {
    if (!exporting) return;
    exporting.button.textContent = `취소 ${Math.min(100, Math.round(percent))}%`;
    if (exportNote) {
      exportNote.hidden = false;
      exportNote.textContent = note;
    }
  };
  const endExport = () => {
    if (!exporting) return;
    exporting.button.textContent = exporting.label;
    exporting = null;
    delete studio.dataset.recording;
    if (pdfButton) pdfButton.disabled = false;
    if (gifButton) gifButton.disabled = false;
    if (exportNote) exportNote.hidden = true;
    syncConference();
    syncVideoLoop();
  };
  const exportName = (suffix: string) =>
    `ax-conference-${state.cardWidth}x${state.cardHeight}-${state.background?.id ?? "card"}${suffix}`;

  const avcCodec = (width: number, height: number) =>
    Math.ceil(width / 16) * Math.ceil(height / 16) <= 36864 ? "avc1.640033" : "avc1.64003C";
  const encoderTakes = async (size: { width: number; height: number }) => {
    if (typeof VideoEncoder === "undefined") return true;
    try {
      const result = await VideoEncoder.isConfigSupported({ codec: avcCodec(size.width, size.height), width: size.width, height: size.height });
      return Boolean(result.supported);
    } catch {
      return false;
    }
  };
  /** One loop of the background, painted with the card on top, recorded at `size`. */
  const recordLoop = (url: string, size: { width: number; height: number }, mimeType: string, cancel: { on: boolean; stop: () => void }) =>
    new Promise<Blob>((resolve, reject) => {
      const out = document.createElement("canvas");
      out.width = size.width;
      out.height = size.height;
      const ctx = out.getContext("2d");
      if (!ctx) {
        reject(new Error("canvas"));
        return;
      }
      const source = document.createElement("video");
      source.muted = true;
      source.playsInline = true;
      source.preload = "auto";
      source.src = url;
      const scale = size.width / state.cardWidth;
      const draw = () => {
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const ready = source.readyState >= 2 && source.videoWidth > 0;
        paintCard(ctx, state, imageOf, undefined, ready ? { source, width: source.videoWidth, height: source.videoHeight } : null);
      };
      const recorder = new MediaRecorder(out.captureStream(30), {
        mimeType,
        videoBitsPerSecond: Math.min(40_000_000, Math.round(size.width * size.height * 30 * 0.15)),
      });
      const chunks: Blob[] = [];
      let frame = 0;
      let shown = -1;
      const finish = () => {
        cancelAnimationFrame(frame);
        source.pause();
        if (recorder.state !== "inactive") recorder.stop();
      };
      cancel.stop = finish;
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.addEventListener("error", () => reject(new Error("recorder")));
      recorder.addEventListener("stop", () => {
        source.removeAttribute("src");
        source.load();
        const blob = new Blob(chunks, { type: "video/mp4" });
        if (cancel.on) reject(new Error("cancelled"));
        else if (blob.size === 0) reject(new Error("empty"));
        else resolve(blob);
      });
      source.addEventListener("error", () => {
        finish();
        reject(new Error("video"));
      });
      source.addEventListener("ended", () => {
        draw();
        finish();
      });
      source.addEventListener(
        "canplay",
        () => {
          const loop = () => {
            if (source.currentTime !== shown) {
              shown = source.currentTime;
              draw();
            }
            const duration = Number.isFinite(source.duration) && source.duration > 0 ? source.duration : 1;
            exportProgress(`동영상 ${size.width} × ${size.height}px 녹화 중 · 녹화가 끝날 때까지 편집이 잠깁니다.`, (source.currentTime / duration) * 100);
            frame = requestAnimationFrame(loop);
          };
          draw();
          recorder.start(1000);
          void source.play().catch(() => {
            finish();
            reject(new Error("play"));
          });
          frame = requestAnimationFrame(loop);
        },
        { once: true },
      );
    });

  const seekVideo = (source: HTMLVideoElement, time: number, duration: number) =>
    new Promise<void>((resolve) => {
      const target = Math.min(Math.max(0, time), Math.max(0, duration - 0.04));
      if (Math.abs(source.currentTime - target) < 0.02 && source.readyState >= 2) {
        resolve();
        return;
      }
      const done = () => {
        source.removeEventListener("seeked", done);
        window.clearTimeout(timer);
        resolve();
      };
      source.addEventListener("seeked", done);
      const timer = window.setTimeout(done, 700);
      source.currentTime = target;
    });
  /**
   * One loop of the background, seeked and painted frame by frame, then encoded with exact timestamps.
   * Real-time recording drops frames when the card is slow to paint, and the MP4 comes out short.
   */
  const encodeLoop = async (url: string, size: { width: number; height: number }, cancel: { on: boolean }) => {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } = await import("mediabunny");
    const fps = 30;
    const out = document.createElement("canvas");
    out.width = size.width;
    out.height = size.height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("canvas");
    const source = document.createElement("video");
    source.muted = true;
    source.playsInline = true;
    source.preload = "auto";
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    try {
      source.src = url;
      await new Promise<void>((resolve, reject) => {
        source.addEventListener("loadeddata", () => resolve(), { once: true });
        source.addEventListener("error", () => reject(new Error("video")), { once: true });
      });
      const duration = Number.isFinite(source.duration) && source.duration > 0 ? source.duration : 5;
      const frames = Math.max(1, Math.round(duration * fps));
      const track = new CanvasSource(out, { codec: "avc", quality: QUALITY_HIGH });
      output.addVideoTrack(track, { frameRate: fps });
      await output.start();
      const scale = size.width / state.cardWidth;
      for (let index = 0; index < frames; index += 1) {
        if (cancel.on) break;
        await seekVideo(source, index / fps, duration);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        paintCard(ctx, state, imageOf, undefined, { source, width: source.videoWidth, height: source.videoHeight });
        await track.add(index / fps, 1 / fps);
        exportProgress(`동영상 ${size.width} × ${size.height}px 만드는 중 · 끝날 때까지 편집이 잠깁니다.`, ((index + 1) / frames) * 100);
      }
      if (cancel.on) {
        await output.cancel();
        throw new Error("cancelled");
      }
      await output.finalize();
      const buffer = output.target.buffer;
      if (!buffer) throw new Error("empty");
      return new Blob([buffer], { type: "video/mp4" });
    } finally {
      source.removeAttribute("src");
      source.load();
    }
  };

  const runVideo = async (button: HTMLButtonElement) => {
    const url = backgroundVideoUrl();
    const mimeType = mp4Type();
    if (!url || !mimeType) return;
    const cancel = { on: false, stop: () => {} };
    startExport(button, () => {
      cancel.on = true;
      cancel.stop();
    });
    try {
      const sizes = videoExportSizes(state.presetId, state.cardWidth, state.cardHeight);
      const fits = await Promise.all(sizes.map(encoderTakes));
      const tries = sizes.filter((_, index) => fits[index]);
      if (tries.length === 0) tries.push(sizes[sizes.length - 1]!);
      let blob: Blob | null = null;
      let used = tries[0]!;
      for (const size of tries.slice(0, 2)) {
        if (cancel.on) break;
        used = size;
        try {
          blob =
            typeof VideoEncoder === "undefined"
              ? await recordLoop(url, size, mimeType, cancel)
              : await encodeLoop(url, size, cancel);
          break;
        } catch {
          blob = null;
        }
      }
      if (cancel.on) return;
      if (!blob) {
        showToast("동영상을 녹화하지 못했습니다.");
        return;
      }
      const first = sizes[0]!;
      if (used.width !== first.width) showToast(`이 브라우저에서는 ${used.width} × ${used.height}px로 녹화했습니다.`);
      downloadBlob(blob, exportName(`-${used.width}x${used.height}.mp4`));
    } finally {
      endExport();
    }
  };

  const renderedCard = async (): Promise<HTMLCanvasElement> => {
    const offscreen = document.createElement("canvas");
    if (config.conference && !state.code.trim()) {
      // The same still the deck exports and the page rail use: representative frames for videos and gifs.
      const still = await prepareStill(state, config);
      drawCard(offscreen, state, still.imageOf, undefined, still.background, 1, undefined, true);
      return offscreen;
    }
    if (!state.code.trim()) {
      offscreen.width = canvas.width;
      offscreen.height = canvas.height;
      offscreen.getContext("2d")?.drawImage(canvas, 0, 0);
      return offscreen;
    }
    await paintForeignObject(offscreen, studioFragment(await codeDocument()), state.cardWidth, state.cardHeight);
    return offscreen;
  };
  const cardFileName = (suffix: string) => `ax-presentation-${state.cardWidth}x${state.cardHeight}${suffix}`;

  const sendCardToPage = async (pageUrl: string): Promise<boolean> => {
    const page = parseFigmaPageUrl(pageUrl);
    if (!page) {
      showToast("Figma 페이지 주소를 확인해 주세요.");
      return false;
    }
    try {
      localStorage.setItem(FIGMA_PAGE_URL_KEY, pageUrl);
    } catch {
      /* The address still works for this attempt. */
    }
    if (!(await figmaBridgeReady())) {
      showToast(FIGMA_NOT_CONNECTED);
      return false;
    }
    try {
      const card = await renderedCard();
      const png = await pngWithin(card, FIGMA_IMAGE_MAX);
      const result = await sendCardToFigma({
        page,
        name: cardFileName(""),
        width: state.cardWidth,
        height: state.cardHeight,
        radius: state.radius,
        png,
      });
      showToast(result.ok ? "Figma 페이지에 카드를 넣었습니다." : result.message);
      return result.ok;
    } catch {
      showToast("카드를 Figma에 넣지 못했습니다.");
      return false;
    }
  };
  root.querySelector<HTMLButtonElement>("#studio-mcp")?.addEventListener("click", () => {
    openFigmaMcpDialog(sendCardToPage);
  });

  const runPdf = async (button: HTMLButtonElement) => {
    let cancelled = false;
    startExport(button, () => {
      cancelled = true;
    });
    try {
      exportProgress("PDF 만드는 중", 15);
      const card = await renderedCard();
      if (cancelled) return;
      const ctx = card.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("canvas");
      exportProgress("PDF 만드는 중", 45);
      const pixels = ctx.getImageData(0, 0, card.width, card.height).data;
      if (cancelled) return;
      exportProgress("PDF 만드는 중", 75);
      const bytes = await cardPdf(pixels, card.width, card.height);
      if (cancelled) return;
      downloadBlob(bytesBlob(bytes, "application/pdf"), cardFileName(".pdf"));
    } catch {
      if (!cancelled) showToast("PDF를 만들지 못했습니다.");
    } finally {
      endExport();
    }
  };

  /** One loop of the background video, with the card painted on each sample, saved as a repeating GIF. */
  const runGif = async (button: HTMLButtonElement) => {
    const url = backgroundVideoUrl();
    if (!url) return;
    const size = gifSize(state.cardWidth, state.cardHeight);
    const cancel = { on: false, stop: () => {} };
    startExport(button, () => {
      cancel.on = true;
      cancel.stop();
    });
    const source = document.createElement("video");
    source.muted = true;
    source.playsInline = true;
    source.preload = "auto";
    const out = document.createElement("canvas");
    out.width = size.width;
    out.height = size.height;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    const stopSource = () => {
      source.pause();
      source.removeAttribute("src");
      source.load();
    };
    cancel.stop = stopSource;
    try {
      if (!ctx) throw new Error("canvas");
      source.src = url;
      await new Promise<void>((resolve, reject) => {
        source.addEventListener("loadeddata", () => resolve(), { once: true });
        source.addEventListener("error", () => reject(new Error("video")), { once: true });
      });
      if (cancel.on) return;
      const duration = Number.isFinite(source.duration) && source.duration > 0 ? source.duration : 5;
      const delays = gifFrameDelays(duration);
      let elapsed = 0;
      const times = delays.map((delay) => {
        const at = elapsed;
        elapsed += delay / 100;
        return at;
      });
      const encoder = createGifEncoder(size.width, size.height, delays.length, mediaPlayOf(state.background) === "once" ? null : 0);
      const scale = size.width / state.cardWidth;
      const draw = () => {
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const ready = source.readyState >= 2 && source.videoWidth > 0;
        paintCard(ctx, state, imageOf, undefined, ready ? { source, width: source.videoWidth, height: source.videoHeight } : null);
      };
      for (let index = 0; index < times.length; index += 1) {
        if (cancel.on) return;
        await seekVideo(source, times[index] ?? 0, duration);
        if (cancel.on) return;
        draw();
        encoder.add(ctx.getImageData(0, 0, size.width, size.height).data, delays[index] ?? 10);
        exportProgress(
          `GIF ${size.width} × ${size.height}px · ${mediaPlayOf(state.background) === "once" ? "1회" : "반복"}으로 만드는 중`,
          ((index + 1) / times.length) * 100,
        );
        await new Promise((resolve) => window.setTimeout(resolve));
      }
      if (cancel.on) return;
      downloadBlob(bytesBlob(encoder.finish(), "image/gif"), exportName(`-${size.width}x${size.height}.gif`));
      if (size.width !== state.cardWidth || size.height !== state.cardHeight) {
        showToast(`GIF는 ${size.width} × ${size.height}px로 만들었습니다.`);
      }
    } catch {
      if (!cancel.on) showToast("GIF를 만들지 못했습니다.");
    } finally {
      stopSource();
      endExport();
    }
  };

  for (const [button, run] of [
    [videoButton, runVideo],
    [gifButton, runGif],
    [pdfButton, runPdf],
  ] as const) {
    button?.addEventListener("click", () => {
      if (exporting) {
        if (exporting.button === button) exporting.cancel();
        return;
      }
      void run(button);
    });
  }

  root.querySelector("#studio-download")?.addEventListener("click", () => {
    void (async () => {
      const card = await renderedCard();
      downloadCanvas(card, cardFileName(".png"));
    })();
  });

  const cardPoint = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * state.cardWidth : 0,
      y: rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * state.cardHeight : 0,
    };
  };

  const hitAt = (x: number, y: number): HitBox | null => {
    const pad = 8;
    for (let index = hits.length - 1; index >= 0; index -= 1) {
      const box = hits[index];
      if (!box) continue;
      const layer = layerById(box.id);
      if (layer?.kind === "shape") {
        if (shapeContains(layer, x, y, pad)) return box;
        continue;
      }
      if (layer?.kind === "line") {
        if (lineContains(layer, x, y, pad)) return box;
        continue;
      }
      if (layer?.kind === "pen") {
        if (penContains(layer, x, y, pad)) return box;
        continue;
      }
      if (x >= box.x - pad && y >= box.y - pad && x <= box.x + box.w + pad && y <= box.y + box.h + pad) {
        return box;
      }
    }
    return null;
  };

  type SelectRect = { x: number; y: number; w: number; h: number };
  const selectRect = (x0: number, y0: number, x1: number, y1: number): SelectRect => ({
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0),
    h: Math.abs(y1 - y0),
  });
  const coversCard = (rect: SelectRect) =>
    rect.x <= 1 && rect.y <= 1 && rect.x + rect.w >= state.cardWidth - 1 && rect.y + rect.h >= state.cardHeight - 1;
  const rectsOverlap = (a: SelectRect, b: SelectRect) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  const strokeDragBox = (box: HitBox) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const display = canvas.getBoundingClientRect().width;
    const unit = display > 0 ? state.cardWidth / display : 1;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
    ctx.lineWidth = unit * 3;
    ctx.strokeRect(box.x, box.y, Math.max(unit, box.w), Math.max(unit, box.h));
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = unit * 1.5;
    ctx.strokeRect(box.x, box.y, Math.max(unit, box.w), Math.max(unit, box.h));
    ctx.restore();
  };
  const paintDragStroke = () => {
    if (!drag) return;
    for (const box of hits) if (drag.start.has(box.id)) strokeDragBox(box);
  };
  const paintCropGhost = () => {
    const ctx = canvas.getContext("2d");
    const layer = cropping ? layerById(cropping.id) : undefined;
    const source = layer?.kind === "image" ? imageOf(layer) : null;
    if (!cropping || !source || !ctx) return;
    const { full, box } = cropping;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(source, full.x, full.y, full.w, full.h);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.drawImage(source, full.x, full.y, full.w, full.h);
    ctx.restore();
  };

  type ImageBox = { x: number; y: number; width: number };
  type Point = { x: number; y: number };
  /** copy: Option/Alt is held, so the next real move duplicates the selection. duplicated: that copy already happened. axis locks a Shift drag. shiftRelease is removed on a Shift click that does not move. */
  let drag: {
    id: string;
    origin: Point;
    start: Map<string, DragOrigin>;
    pointerId: number;
    copy: boolean;
    duplicated: boolean;
    axis: ShiftAxis | null;
    shiftRelease: string[] | null;
    /** A locked layer is in the selection, so nothing moves. */
    frozen: boolean;
  } | null = null;
  /**
   * Drag on empty canvas or a locked layer with the select tool. base is the selection kept when Shift is held.
   * fresh drops base once the box moves, so a click still picks the locked layer.
   */
  let marquee: { x: number; y: number; x2: number; y2: number; sx: number; sy: number; pointerId: number; base: Set<string>; moved: boolean; fresh: boolean } | null = null;
  let sweep: { pointerId: number } | null = null;
  let tapStart: { x: number; y: number; moved: boolean; shift: boolean } | null = null;
  let lastTap: { id: string; time: number; x: number; y: number } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; mid: Point; layerId: string; image: ImageBox } | null = null;
  let longPress: { timer: number; pointerId: number; x: number; y: number } | null = null;
  let lastPointer: Point | null = null;
  let panelKey = "";

  const imageBox = (layer: ImageLayer): ImageBox => ({ x: layer.x, y: layer.y, width: layer.width });
  type DragOrigin = { x: number; y: number; x2?: number; y2?: number; points?: PenAnchor[] };
  const clampLayerPosition = (layer: StudioLayer, x: number, y: number): Point => {
    if (layer.kind === "image") {
      return {
        x: clampImageOffset(x, state.cardWidth, layer.width),
        y: clampImageOffset(y, state.cardHeight, layerHeight(layer)),
      };
    }
    if (layer.kind === "shape") {
      return {
        x: clampImageOffset(x, state.cardWidth, layer.width),
        y: clampImageOffset(y, state.cardHeight, layer.height),
      };
    }
    if (layer.kind === "title" || layer.kind === "body") {
      return {
        x: clampTextOffset(x, state.cardWidth, layer.size),
        y: clampTextOffset(y, state.cardHeight, layer.size),
      };
    }
    return { x, y };
  };
  const originOf = (layer: StudioLayer): DragOrigin => {
    if (layer.kind === "line") return { x: layer.x, y: layer.y, x2: layer.x2, y2: layer.y2 };
    if (layer.kind === "pen") return { x: 0, y: 0, points: structuredClone(layer.points) };
    if (layer.kind === "shape" && layer.nodes && layer.nodes.length >= 2) {
      return { x: layer.x, y: layer.y, points: structuredClone(layer.nodes) };
    }
    return { x: layer.x, y: layer.y };
  };
  const allowedDelta = (layer: StudioLayer, origin: DragOrigin, dx: number, dy: number): Point => {
    if (layer.kind === "line") {
      const box = lineBounds({ ...layer, x: origin.x, y: origin.y, x2: origin.x2 ?? origin.x, y2: origin.y2 ?? origin.y });
      return {
        x: clampImageOffset(box.x + dx, state.cardWidth, box.w) - box.x,
        y: clampImageOffset(box.y + dy, state.cardHeight, box.h) - box.y,
      };
    }
    if ((layer.kind === "pen" || layer.kind === "shape") && origin.points) {
      const box = nodeBounds(origin.points);
      return {
        x: clampImageOffset(box.x + dx, state.cardWidth, box.width) - box.x,
        y: clampImageOffset(box.y + dy, state.cardHeight, box.height) - box.y,
      };
    }
    const clamped = clampLayerPosition(layer, origin.x + dx, origin.y + dy);
    return { x: clamped.x - origin.x, y: clamped.y - origin.y };
  };
  const placeFrom = (layer: StudioLayer, origin: DragOrigin, dx: number, dy: number) => {
    if (layer.kind === "line") {
      layer.x = roundOffset(origin.x + dx);
      layer.y = roundOffset(origin.y + dy);
      layer.x2 = roundOffset((origin.x2 ?? layer.x2) + dx);
      layer.y2 = roundOffset((origin.y2 ?? layer.y2) + dy);
      return;
    }
    if (layer.kind === "pen" || (layer.kind === "shape" && origin.points)) {
      const points = origin.points ?? (layer.kind === "pen" ? layer.points : layer.nodes ?? []);
      const moved = points.map((point) => ({
        x: roundOffset(point.x + dx),
        y: roundOffset(point.y + dy),
        in: point.in ? { x: roundOffset(point.in.x + dx), y: roundOffset(point.in.y + dy) } : null,
        out: point.out ? { x: roundOffset(point.out.x + dx), y: roundOffset(point.out.y + dy) } : null,
      }));
      if (layer.kind === "pen") layer.points = moved;
      else {
        layer.nodes = moved;
        layer.x = roundOffset(origin.x + dx);
        layer.y = roundOffset(origin.y + dy);
      }
      return;
    }
    const next = clampLayerPosition(layer, origin.x + dx, origin.y + dy);
    layer.x = next.x;
    layer.y = next.y;
  };
  const positionsOf = (ids: Iterable<string>) => {
    const start = new Map<string, DragOrigin>();
    for (const id of ids) {
      const layer = layerById(id);
      if (layer) start.set(id, originOf(layer));
    }
    return start;
  };
  const moveGroup = (start: Map<string, DragOrigin>, dx: number, dy: number) => {
    // Shrink the shared delta to the most constrained item so the group keeps its spacing at card edges.
    const nearer = (a: number, b: number) => (Math.abs(b) < Math.abs(a) ? b : a);
    const moving: { layer: StudioLayer; from: DragOrigin }[] = [];
    for (const [id, from] of start) {
      const layer = layerById(id);
      if (layer) moving.push({ layer, from });
    }
    for (const { layer, from } of moving) {
      const allowed = allowedDelta(layer, from, dx, dy);
      dx = nearer(dx, allowed.x);
      dy = nearer(dy, allowed.y);
    }
    for (const { layer, from } of moving) placeFrom(layer, from, dx, dy);
  };
  const applyImage = (layer: ImageLayer, next: ImageBox) => {
    layer.width = next.width;
    layer.x = clampImageOffset(next.x, state.cardWidth, layer.width);
    layer.y = clampImageOffset(next.y, state.cardHeight, layerHeight(layer));
  };
  /** Pinch and ctrl+wheel resize the topmost image under the point, else the one the panel edits. */
  const imageAt = (point: Point): ImageLayer => {
    for (let index = hits.length - 1; index >= 0; index -= 1) {
      const box = hits[index];
      if (!box || box.kind !== "image") continue;
      if (point.x < box.x || point.y < box.y || point.x > box.x + box.w || point.y > box.y + box.h) continue;
      const layer = layerById(box.id);
      if (layer?.kind === "image") return layer;
    }
    return panelImage();
  };
  const editAnchors = (): PenAnchor[] | null => {
    if (penMode || !penEdit) return null;
    const layer = layerById(penEdit.id);
    if (layer?.kind === "pen") return layer.points;
    if (layer?.kind === "shape" && layer.nodes && layer.nodes.length >= 2) return layer.nodes;
    return null;
  };
  const fitShapeNodes = (layer: ShapeLayer) => {
    if (!layer.nodes || layer.nodes.length < 2) return;
    const box = nodeBounds(layer.nodes);
    layer.x = roundOffset(box.x);
    layer.y = roundOffset(box.y);
    layer.width = Math.max(1, box.width);
    layer.height = Math.max(1, box.height);
  };
  const paintPenChrome = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx || state.code.trim()) return;
    const draw: DrawPath = {
      moveTo: (x, y) => ctx.moveTo(x, y),
      lineTo: (x, y) => ctx.lineTo(x, y),
      quadraticCurveTo: (cx, cy, x, y) => ctx.quadraticCurveTo(cx, cy, x, y),
      bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y),
      closePath: () => ctx.closePath(),
    };
    ctx.save();
    if (penDraft && penDraft.points.length > 0) {
      const first = penDraft.points[0];
      const closingDrag = penDraft.closing;
      const aimPointer = penDraft.cursor ?? penDraft.hover;
      const nearFirst = Boolean(
        first &&
          penDraft.points.length >= 2 &&
          !closingDrag &&
          penDraft.dragging === null &&
          aimPointer &&
          Math.hypot(aimPointer.x - first.x, aimPointer.y - first.y) <= PEN_CLOSE,
      );
      const closing = closingDrag || nearFirst;
      if (closing) canvas.dataset.penClose = "true";
      else delete canvas.dataset.penClose;
      const aim = closing && first ? first : penDraft.hover;
      ctx.beginPath();
      tracePen(draw, penDraft.points, false);
      const last = penDraft.points[penDraft.points.length - 1];
      if (last && aim && penDraft.dragging === null) {
        const c1 = last.out ?? last;
        const c2 = closing && first?.in ? first.in : aim;
        ctx.moveTo(last.x, last.y);
        if (last.out || (closing && first?.in)) ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, aim.x, aim.y);
        else ctx.lineTo(aim.x, aim.y);
      }
      ctx.strokeStyle = inkHex(state.color);
      ctx.lineWidth = Math.max(2, state.cardWidth / 400);
      ctx.lineCap = "round";
      ctx.stroke();
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "rgb(64, 101, 248)";
      ctx.fillStyle = inkHex(state.color);
      for (const point of penDraft.points) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, Math.max(4, state.cardWidth / 180), 0, Math.PI * 2);
        ctx.fill();
        for (const handle of [point.in, point.out]) {
          if (!handle) continue;
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(handle.x, handle.y);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(handle.x, handle.y);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.fillStyle = accent;
          ctx.arc(handle.x, handle.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (closing && first) {
        ctx.beginPath();
        ctx.arc(first.x, first.y, Math.max(12, state.cardWidth / 70), 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else delete canvas.dataset.penClose;
    const selectedPoints = editAnchors();
    if (selectedPoints) {
      ctx.strokeStyle = inkHex(state.color);
      ctx.lineWidth = Math.max(1, state.cardWidth / 600);
      for (const point of selectedPoints) {
        for (const handle of [point.in, point.out]) {
          if (!handle) continue;
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(handle.x, handle.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };
  const dragPenHandle = (event: PointerEvent, index: number, part: "anchor" | "in" | "out") => {
    const points = editAnchors();
    const basePoint = points?.[index];
    const edit = penEdit;
    if (!points || !basePoint || !edit) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
    }
    const base = structuredClone(basePoint);
    const origin = cardPoint(event);
    let moved = false;
    let axis: ShiftAxis | null = null;
    const moving = part === "anchor" && edit.active === index;
    const straight = layerById(edit.id)?.kind === "pen";
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      const point = cardPoint(ev);
      if (Math.hypot(point.x - origin.x, point.y - origin.y) >= 4) moved = true;
      const next = structuredClone(base);
      const shift = straight && ev.shiftKey;
      if (part === "anchor" && moving) {
        const locked = shiftAxisDelta(point.x - origin.x, point.y - origin.y, shift, axis);
        axis = locked.axis;
        next.x = roundOffset(base.x + locked.dx);
        next.y = roundOffset(base.y + locked.dy);
        next.in = base.in ? { x: roundOffset(base.in.x + locked.dx), y: roundOffset(base.in.y + locked.dy) } : null;
        next.out = base.out ? { x: roundOffset(base.out.x + locked.dx), y: roundOffset(base.out.y + locked.dy) } : null;
      } else if (part === "anchor") {
        const snapped = shiftAxisPoint(point, base, shift, axis);
        axis = snapped.axis;
        if (Math.hypot(snapped.x - base.x, snapped.y - base.y) >= 4) {
          next.out = { x: roundOffset(snapped.x), y: roundOffset(snapped.y) };
          if (!ev.altKey) next.in = { x: roundOffset(base.x * 2 - snapped.x), y: roundOffset(base.y * 2 - snapped.y) };
        }
      } else {
        const snapped = shiftAxisPoint(point, base, shift, axis);
        axis = snapped.axis;
        next[part] = { x: roundOffset(snapped.x), y: roundOffset(snapped.y) };
        const other = part === "in" ? "out" : "in";
        if (!ev.altKey && base[other]) next[other] = { x: roundOffset(base.x * 2 - snapped.x), y: roundOffset(base.y * 2 - snapped.y) };
      }
      points[index] = next;
      const shape = layerById(edit.id);
      if (shape?.kind === "shape") fitShapeNodes(shape);
      paint();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId || !(target instanceof HTMLElement)) return;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      if (part === "anchor" && !moved && penEdit?.id === edit.id) penEdit.active = index;
      paint();
    };
    if (target instanceof HTMLElement) {
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", end);
      target.addEventListener("pointercancel", end);
    }
  };
  const placeMotion = (el: HTMLElement, layer: ImageLayer) => {
    const source = imageOf(layer);
    const aspect = source && source.naturalWidth > 0 ? source.naturalHeight / source.naturalWidth : 1;
    const height = imageLayerHeight(layer, aspect);
    const radius = Math.max(0, Math.min(layer.radius, layer.width / 2, height / 2));
    const full = uncroppedRect(layer, aspect);
    el.style.position = "absolute";
    el.style.left = `${full.x}px`;
    el.style.top = `${full.y}px`;
    el.style.width = `${full.w}px`;
    el.style.height = `${full.h}px`;
    el.style.opacity = String(layerOpacity(layer) / 100);
    el.style.pointerEvents = "none";
    el.style.objectFit = "fill";
    const crop = layer.crop;
    if (crop) {
      const right = Math.max(0, (1 - crop.x - crop.w) * 100);
      const bottom = Math.max(0, (1 - crop.y - crop.h) * 100);
      el.style.clipPath = `inset(${crop.y * 100}% ${right}% ${bottom}% ${crop.x * 100}% round ${radius}px)`;
      el.style.borderRadius = "0px";
    } else {
      el.style.clipPath = "none";
      el.style.borderRadius = `${radius}px`;
    }
  };
  const startVideoPlayer = (layer: ImageLayer, url: string, once: boolean): MotionPlayer => {
    const video = document.createElement("video");
    video.playsInline = true;
    video.preload = "auto";
    setVideoSource(video, url);
    const player: MotionPlayer = {
      id: layer.id,
      url,
      once,
      el: video,
      stop() {
        stopClip(video);
        video.pause();
        video.removeAttribute("src");
        video.load();
      },
      setOnce(next) {
        player.once = next;
      },
      restart() {
        video.loop = !player.once;
        try {
          video.currentTime = 0;
        } catch {
          /* the file can still be loading */
        }
        playClip(video);
      },
    };
    return player;
  };
  const gifStill = new Set<string>();
  const startGifPlayer = (layer: ImageLayer, url: string, once: boolean): MotionPlayer => {
    const canvas = document.createElement("canvas");
    let gif: GifStream | null = null;
    let index = 0;
    let timer = 0;
    let stopped = false;
    // Each restart or stop starts a new run, so a frame still decoding for an older run is dropped.
    let run = 0;
    /** Decodes and draws frame `at`. Its display time in ms, or null when the run moved on or decoding failed. */
    const show = async (at: number, token: number): Promise<number | null> => {
      if (!gif) return null;
      let image: GifImage;
      try {
        ({ image } = await gif.decoder.decode({ frameIndex: at }));
      } catch {
        return null;
      }
      if (stopped || token !== run) {
        image.close?.();
        return null;
      }
      const width = Math.max(1, image.displayWidth || image.codedWidth || 1);
      const height = Math.max(1, image.displayHeight || image.codedHeight || 1);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext("2d");
      // Each decoded frame is the whole picture. On a GIF with a clear background the last frame would show through and trail.
      ctx?.clearRect(0, 0, width, height);
      ctx?.drawImage(image, 0, 0);
      const time = Math.max(20, (image.duration ?? 100_000) / 1000);
      image.close?.();
      return time;
    };
    const step = async (token: number) => {
      if (stopped || !gif || token !== run) return;
      const shownAt = performance.now();
      const time = await show(index, token);
      if (time == null || stopped || !gif || token !== run) return;
      if (index + 1 >= gif.count) {
        if (player.once) return;
        index = 0;
      } else index += 1;
      // The frame's own time, less what decoding it took.
      timer = window.setTimeout(() => void step(token), Math.max(0, time - (performance.now() - shownAt)));
    };
    const player: MotionPlayer = {
      id: layer.id,
      url,
      once,
      el: canvas,
      stop() {
        stopped = true;
        run += 1;
        window.clearTimeout(timer);
        gif?.decoder.close?.();
        gif = null;
      },
      setOnce(next) {
        player.once = next;
      },
      restart() {
        window.clearTimeout(timer);
        if (!gif) return;
        run += 1;
        index = 0;
        void step(run);
      },
    };
    void openGif(url).catch(() => null).then((opened) => {
      if (stopped) {
        opened?.decoder.close?.();
        return;
      }
      if (!opened) {
        gifStill.add(url);
        player.stop();
        player.el.remove();
        motionPlayers.delete(layer.id);
        motionSkip.delete(layer.id);
        paint();
        return;
      }
      gif = opened;
      player.restart();
    });
    return player;
  };
  const syncMotion = (restart: boolean) => {
    if (!scaler) return;
    const layers = state.layers.filter(
      (layer): layer is ImageLayer =>
        layer.kind === "image" &&
        isMotionSrc(layer.src) &&
        !layer.tint &&
        imageBlur(layer) <= 0 &&
        layerBlurBottom(layer) <= 0 &&
        !enterSkip.has(layer.id) &&
        !state.code.trim(),
    );
    const keep = new Set(layers.map((layer) => layer.id));
    for (const [id, player] of motionPlayers) {
      if (keep.has(id)) continue;
      player.stop();
      player.el.remove();
      motionPlayers.delete(id);
    }
    motionSkip.clear();
    if (layers.length === 0 || !root.isConnected) {
      motionHost?.remove();
      motionHost = null;
      return;
    }
    if (!motionHost || motionHost.parentElement !== scaler) {
      motionHost?.remove();
      motionHost = document.createElement("div");
      motionHost.className = "studio__motion";
      if (enterHost?.parentElement === scaler) scaler.insertBefore(motionHost, enterHost);
      else scaler.append(motionHost);
    }
    motionHost.style.borderRadius = `${state.radius}px`;
    for (const layer of layers) {
      const url = srcUrl(layer.src);
      if (!url || (!isVideoSrc(layer.src) && gifStill.has(url))) continue;
      let player = motionPlayers.get(layer.id);
      if (player && player.url !== url) {
        player.stop();
        player.el.remove();
        motionPlayers.delete(layer.id);
        player = undefined;
      }
      const once = mediaPlayOf(layer) === "once";
      if (!player) {
        player = isVideoSrc(layer.src) ? startVideoPlayer(layer, url, once) : startGifPlayer(layer, url, once);
        motionHost.append(player.el);
        motionPlayers.set(layer.id, player);
        player.restart();
        // The playing video takes its shape from the clip's still. Nothing else loads it while editing, so fetch it here
        // and paint again: without it a clip that is not square is stretched to a square.
        if (isVideoSrc(layer.src) && !imageOf(layer)) void captureVideoPoster(url).then((still) => still && paint());
      } else if (player.once !== once) {
        player.setOnce(once);
        player.restart();
      } else if (restart) player.restart();
      placeMotion(player.el, layer);
      motionSkip.add(layer.id);
    }
    placeAboveMotion();
  };
  const abovePlates: HTMLCanvasElement[] = [];
  let aboveSkip = new Set<string>();
  /** Layers above a playing video stay above it. The video element would otherwise cover the whole card. */
  const placeAboveMotion = () => {
    aboveSkip = new Set();
    if (!motionHost) return;
    const nodes: HTMLElement[] = [];
    let slice: StudioLayer[] = [];
    let seen = false;
    let plateIndex = 0;
    const flush = () => {
      if (!seen || slice.length === 0) {
        slice = [];
        return;
      }
      let plate = abovePlates[plateIndex];
      if (!plate) {
        plate = document.createElement("canvas");
        plate.dataset.above = "true";
        plate.style.position = "absolute";
        plate.style.inset = "0";
        plate.style.width = "100%";
        plate.style.height = "100%";
        plate.style.pointerEvents = "none";
        abovePlates.push(plate);
      }
      plateIndex += 1;
      drawCard(plate, { ...state, color: "transparent", layers: slice }, imageOf, editing?.id ?? cropping?.id, null, 1);
      nodes.push(plate);
      slice = [];
    };
    for (const layer of state.layers) {
      if (motionSkip.has(layer.id)) {
        flush();
        seen = true;
        const player = motionPlayers.get(layer.id);
        if (player) nodes.push(player.el);
        continue;
      }
      if (!seen) continue;
      aboveSkip.add(layer.id);
      slice.push(layer);
    }
    flush();
    abovePlates.length = plateIndex;
    const same =
      motionHost.childNodes.length === nodes.length && nodes.every((node, index) => motionHost?.childNodes[index] === node);
    if (same) return;
    nodes.forEach((node, index) => {
      if (motionHost?.childNodes[index] !== node) motionHost?.insertBefore(node, motionHost.childNodes[index] ?? null);
    });
    while (motionHost.childNodes.length > nodes.length) motionHost.lastChild?.remove();
  };
  /** The motion layers as they were when their motions started; a change stops the motions so the stills show for editing. */
  let layerMotionKey = "";
  const motionLayersKey = () => JSON.stringify(state.layers.filter((layer) => layerMotionPreset(layer)));
  let playLayerMotions = (): void => {};
  let syncLayerMotionButton = (): void => {};
  paint = () => {
    if (penEdit) {
      const edited = layerById(penEdit.id);
      const alive = edited?.kind === "pen" || (edited?.kind === "shape" && (edited.nodes?.length ?? 0) >= 2);
      if (!alive) penEdit = null;
    }
    for (const id of [...selected]) if (!layerById(id)) selected.delete(id);
    const restartMotion = overlayEpoch !== motionEpoch;
    if (restartMotion) overlayEpoch = motionEpoch;
    syncMotion(restartMotion);
    if (layerMotionHost && !document.documentElement.classList.contains("is-presenting") && motionLayersKey() !== layerMotionKey) stopLayerMotions();
    const paintSkip = new Set([...motionSkip, ...aboveSkip, ...layerMotionSkip]);
    hits = drawCard(canvas, state, imageOf, editing?.id ?? cropping?.id, backgroundPaint(), 1, paintSkip);
    paintCropGhost();
    paintDragStroke();
    paintPenChrome();
    syncOverlay();
    const key = [...selected].join(" ");
    if (key !== panelKey) {
      panelKey = key;
      syncForm();
      syncSizeControls();
      root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(paintRangeFill);
    }
  };

  const layerPlate = (layer: StudioLayer): HTMLImageElement | null => {
    const pad = 24;
    let box: { x: number; y: number; w: number; h: number } | null = null;
    if (layer.kind === "image") {
      const source = imageOf(layer);
      if (!source) return null;
      const shadow = shapeShadow(layer);
      const extra = Math.max(imageBlur(layer), layerBlurBottom(layer)) + shadow.blur + shadow.distance + shadow.size + pad;
      const height = imageLayerHeight(layer, source.naturalHeight / source.naturalWidth);
      box = { x: layer.x - extra, y: layer.y - extra, w: layer.width + extra * 2, h: height + extra * 2 };
    } else if (layer.kind === "shape") {
      const shadow = shapeShadow(layer);
      const stroke = shapeStroke(layer);
      const extra = Math.max(layer.blurFrom ?? 0, layer.blurTo ?? 0, layerBlurBottom(layer)) + stroke.width + shadow.blur + shadow.distance + shadow.size + pad;
      box = { x: layer.x - extra, y: layer.y - extra, w: layer.width + extra * 2, h: layer.height + extra * 2 };
    } else if (layer.kind === "line") {
      const bounds = lineBounds(layer);
      const extra = layer.stroke + pad;
      box = { x: bounds.x - extra, y: bounds.y - extra, w: bounds.w + extra * 2, h: bounds.h + extra * 2 };
    } else if (layer.kind === "pen") {
      const bounds = penBounds(layer);
      const extra = layer.strokeWidth + pad;
      box = { x: bounds.x - extra, y: bounds.y - extra, w: bounds.w + extra * 2, h: bounds.h + extra * 2 };
    }
    if (!box) return null;
    const plate = document.createElement("canvas");
    drawCard(plate, { ...state, color: "transparent", layers: [layer] }, imageOf, undefined, null, 1);
    const left = Math.max(0, Math.floor(box.x));
    const top = Math.max(0, Math.floor(box.y));
    const right = Math.min(plate.width, Math.ceil(box.x + box.w));
    const bottom = Math.min(plate.height, Math.ceil(box.y + box.h));
    const width = right - left;
    const height = bottom - top;
    if (width < 1 || height < 1) return null;
    const piece = document.createElement("canvas");
    piece.width = width;
    piece.height = height;
    piece.getContext("2d")?.drawImage(plate, left, top, width, height, 0, 0, width, height);
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    image.src = piece.toDataURL("image/png");
    image.style.position = "absolute";
    image.style.left = `${left}px`;
    image.style.top = `${top}px`;
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
    return image;
  };
  /** How far CSS sits below canvas textBaseline "top", for this font at this size. */
  const enterTextShift = (font: string, size: number): number => {
    const probe = document.createElement("canvas").getContext("2d");
    if (!probe) return 0;
    probe.font = font;
    probe.textBaseline = "top";
    const canvasBaseline = -(probe.measureText("Hg").alphabeticBaseline ?? -size * 0.8);
    const host = document.createElement("div");
    host.style.position = "absolute";
    host.style.visibility = "hidden";
    host.style.font = font;
    const row = document.createElement("div");
    row.style.lineHeight = `${size}px`;
    row.style.whiteSpace = "pre";
    const word = document.createElement("span");
    word.style.display = "inline-block";
    const letter = document.createElement("span");
    letter.style.display = "inline-block";
    letter.textContent = "Hg";
    const marker = document.createElement("span");
    marker.style.display = "inline-block";
    marker.style.width = "0";
    marker.style.height = "0";
    marker.style.verticalAlign = "baseline";
    word.append(letter);
    row.append(word, marker);
    host.append(row);
    document.body.append(host);
    const shift = marker.getBoundingClientRect().top - row.getBoundingClientRect().top - canvasBaseline;
    host.remove();
    return shift;
  };
  const enterText = (layer: TextLayer): HTMLElement => {
    const el = document.createElement("div");
    const probe = document.createElement("canvas").getContext("2d");
    const extras = extraFonts();
    const maxText = Math.max(1, state.cardWidth - FONT_SIDE_MARGIN * 2);
    const font = textFont(layer, layer.size, extras);
    if (probe) probe.font = font;
    const lines = wrapText(layer.text.trim(), maxText, (value) => probe?.measureText(value).width ?? value.length * layer.size);
    const widths = lines.map((line) => probe?.measureText(line).width ?? 0);
    const width = Math.max(layer.size, ...widths, 0);
    const lineHeight = Math.round(layer.size * 1.25);
    el.style.position = "absolute";
    el.style.left = `${layer.x}px`;
    el.style.top = `${layer.y - enterTextShift(font, layer.size)}px`;
    el.style.width = `${width}px`;
    el.style.font = font;
    el.style.color = layer.color;
    el.style.textAlign = layer.align;
    lines.forEach((line) => {
      const row = document.createElement("div");
      // The canvas em box starts at the line top. A taller line box would drop the glyphs below the canvas text.
      row.style.lineHeight = `${layer.size}px`;
      row.style.height = `${lineHeight}px`;
      row.style.whiteSpace = "pre";
      if (layer.underline) row.style.textDecoration = "underline";
      row.textContent = line;
      el.append(row);
    });
    return el;
  };
  const playEnter = async (): Promise<void> => {
    if (!scaler) return;
    enterOnShow = false;
    enterRun += 1;
    const run = enterRun;
    enterHost?.remove();
    enterHost = null;
    const layers = state.layers.filter((layer) => (layer.enter === "once" || layer.enter === "loop") && !layerMotionPreset(layer));
    if (layers.length === 0 || !root.isConnected) {
      if (enterSkip.size > 0) enterSkip.clear();
      if (root.isConnected) paint();
      return;
    }
    const loadFace = (layer: TextLayer) => {
      const family = fontStack(layer.fontId, extraFonts()).split(",")[0]?.replaceAll('"', "").trim();
      if (!family) return Promise.resolve();
      return document.fonts.load(`${layer.italic ? "italic " : ""}${layer.weight} ${layer.size}px "${family}"`).catch(() => undefined);
    };
    const blurPromise = loadBlur();
    await Promise.all(layers.filter(isTextLayer).map((layer) => loadFace(layer)));
    if (run !== enterRun || !root.isConnected) return;
    let blur: ProgressiveBlurApi;
    try {
      blur = await blurPromise;
    } catch {
      enterSkip.clear();
      paint();
      return;
    }
    if (run !== enterRun || !root.isConnected) return;
    enterSkip.clear();
    const host = document.createElement("div");
    host.className = "studio__enter";
    type Piece = { id: string; el: HTMLElement; loop: boolean; group: string | null; kind: "text" | "object" };
    const pieces: Piece[] = [];
    for (const layer of layers) {
      const group = enterGroupKey(state, layer.id);
      const loop = layer.enter === "loop";
      if (isTextLayer(layer)) {
        if (!layer.text.trim()) continue;
        const el = enterText(layer);
        host.append(el);
        pieces.push({ id: layer.id, el, loop, group, kind: "text" });
      } else {
        const image = layerPlate(layer);
        if (!image) continue;
        host.append(image);
        pieces.push({ id: layer.id, el: image, loop, group, kind: "object" });
      }
    }
    if (pieces.length === 0) {
      enterSkip.clear();
      paint();
      return;
    }
    const plates = pieces.flatMap((piece) => (piece.el instanceof HTMLImageElement ? [piece.el] : []));
    await Promise.all(plates.map((image) => image.decode().catch(() => undefined)));
    if (run !== enterRun || !root.isConnected) return;
    enterSkip.clear();
    for (const piece of pieces) enterSkip.add(piece.id);
    const scale = viewScale > 0 ? viewScale : 1;
    const motion = { blur: blur.WRITE.blur / scale, rise: blur.WRITE.rise / scale, autoplay: true };
    const together = { ...motion, delay: 0, step: 0 };
    paint();
    scaler.append(host);
    enterHost = host;
    const playList = (
      list: Piece[],
      options: { blur: number; rise: number; autoplay: boolean; delay?: number; step?: number },
      asRows: boolean,
    ) => {
      if (list.length === 0 || run !== enterRun) return;
      const texts = asRows ? [] : list.filter((piece) => piece.kind === "text");
      const rows = (asRows ? list : list.filter((piece) => piece.kind === "object")).map((piece) => piece.el);
      const plays = [
        ...texts.map((piece) => blur.writeText(piece.el, options)),
        ...(rows.length > 0 ? [blur.writeContent({ rows }, options)] : []),
      ];
      void Promise.all(plays.map((play) => play.finished)).then(() => {
        if (run !== enterRun || !root.isConnected) return;
        const keep = list.filter((piece) => piece.loop && state.layers.some((layer) => layer.id === piece.id && layer.enter === "loop"));
        let dropped = false;
        for (const piece of list) {
          if (keep.includes(piece)) continue;
          piece.el.remove();
          enterSkip.delete(piece.id);
          dropped = true;
        }
        if (enterSkip.size === 0) {
          enterHost?.remove();
          enterHost = null;
          paint();
          return;
        }
        if (keep.length === 0) {
          if (dropped) paint();
          return;
        }
        if (dropped) paint();
        playList(keep, options, asRows);
      });
    };
    const solos = pieces.filter((piece) => !piece.group);
    const grouped = new Map<string, Piece[]>();
    for (const piece of pieces) {
      if (!piece.group) continue;
      const list = grouped.get(piece.group) ?? [];
      list.push(piece);
      grouped.set(piece.group, list);
    }
    for (const loop of [false, true]) {
      const batch = solos.filter((piece) => piece.loop === loop);
      for (const piece of batch) if (piece.kind === "text") playList([piece], motion, false);
      const rows = batch.filter((piece) => piece.kind === "object");
      if (rows.length > 0) playList(rows, motion, false);
    }
    for (const list of grouped.values()) {
      for (const loop of [false, true]) {
        const batch = list.filter((piece) => piece.loop === loop);
        if (batch.length > 0) playList(batch, together, true);
      }
    }
  };
  /* ---------- layer motions: a Motions preset playing on a text or a picture ---------- */
  playLayerMotions = () => {
    stopLayerMotions();
    if (!scaler || !root.isConnected || state.code.trim()) {
      paint();
      return;
    }
    const run = layerMotionRun;
    const dpr = window.devicePixelRatio || 1;
    type Playing = { id: string; preset: MotionPreset; setup: LayerMotionSetup; prepared: MotionPrepared; ctx: CanvasRenderingContext2D; el: HTMLCanvasElement; surfaces: Map<string, HTMLCanvasElement>; loop: boolean; done: boolean };
    const playing: Playing[] = [];
    const host = document.createElement("div");
    host.className = "studio__layer-motion";
    for (const layer of state.layers) {
      const plan = layerMotionPlan(layer, state, layer.kind === "image" ? imageOf(layer) : null);
      if (!plan) continue;
      const { preset, setup } = plan;
      const el = document.createElement("canvas");
      const side = Math.max(64, Math.min(1600, Math.round(setup.square.side * Math.max(viewScale, 0.05) * dpr)));
      el.width = side;
      el.height = side;
      el.style.left = `${setup.square.x}px`;
      el.style.top = `${setup.square.y}px`;
      el.style.width = `${setup.square.side}px`;
      el.style.height = `${setup.square.side}px`;
      if (layer.kind === "image") el.style.opacity = String(layerOpacity(layer) / 100);
      const ctx = el.getContext("2d");
      if (!ctx) continue;
      host.append(el);
      const prepared = kit.prepare(preset, setup.values, setup.text, setup.images, [], setup.layout);
      playing.push({ id: layer.id, preset, setup, prepared, ctx, el, surfaces: new Map(), loop: setup.values.loop !== false, done: false });
    }
    if (playing.length === 0) {
      paint();
      return;
    }
    layerMotionHost = host;
    scaler.append(host);
    for (const item of playing) layerMotionSkip.add(item.id);
    layerMotionKey = motionLayersKey();
    paint();
    const start = performance.now();
    const frame = (now: number) => {
      if (run !== layerMotionRun) return;
      const t = (now - start) / 1000;
      let ended = false;
      for (const item of playing) {
        if (item.done) continue;
        const total = Math.max(0.001, item.prepared.timeline.total);
        if (!item.loop && t >= total) {
          // One pass is over: the still takes its place again.
          item.done = true;
          item.el.remove();
          layerMotionSkip.delete(item.id);
          ended = true;
          continue;
        }
        kit.renderFrame(item.ctx, item.preset, item.setup.values, item.prepared, item.loop ? t % total : t, item.surfaces);
      }
      if (playing.every((item) => item.done)) {
        stopLayerMotions();
        paint();
        return;
      }
      if (ended) paint();
      layerMotionRaf = requestAnimationFrame(frame);
    };
    layerMotionRaf = requestAnimationFrame(frame);
  };
  settleLayerMotionsNow = () => {
    if (!layerMotionHost || !root.isConnected) return;
    stopLayerMotions();
    paint();
  };
  // Touching the slide stops the motions, so the stills are there to edit. A page click in the rail plays them again.
  stage.addEventListener(
    "pointerdown",
    (event) => {
      if (!layerMotionHost || document.documentElement.classList.contains("is-presenting")) return;
      if (event.target instanceof Element && event.target.closest(".studio__layer-pills")) return;
      stopLayerMotions();
      paint();
    },
    true,
  );
  /** The one selected text or picture (any picture, video too) a link can go on. */
  const layerLinkTarget = (): TextLayer | ImageLayer | null => {
    const [onlyId] = selected.size === 1 ? [...selected] : [];
    const layer = onlyId ? layerById(onlyId) : undefined;
    return layer && (layer.kind === "image" || isTextLayer(layer)) ? layer : null;
  };
  /** 하이퍼링크: a URL for the selected text or picture, opened by a click on it in presentation mode and the exports. */
  const openLinkDialog = (layer: TextLayer | ImageLayer) => {
    const backdrop = document.createElement("div");
    backdrop.className = "confirm-backdrop";
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    backdrop.innerHTML = `
      <form class="confirm-dialog studio-link" role="dialog" aria-modal="true" aria-labelledby="studio-link-title" novalidate>
        <h2 class="studio-link__title" id="studio-link-title">하이퍼링크</h2>
        <label class="studio-link__label" for="studio-link-url">URL</label>
        <input class="studio__control" id="studio-link-url" type="text" inputmode="url" autocomplete="url" spellcheck="false" placeholder="https://example.com" value="${escapeHtml(layer.link ?? "")}" />
        <p class="studio-link__hint" id="studio-link-hint">발표 모드와 PDF·PPTX·HTML 내보내기에서 이 ${layer.kind === "image" ? "이미지" : "텍스트"}를 누르면 새 탭에서 열립니다.</p>
        <div class="confirm-dialog__actions studio-link__actions">
          ${layer.link ? `<button type="button" class="button button--secondary" data-link="remove">링크 없애기</button>` : ""}
          <span class="studio-link__spacer"></span>
          <button type="button" class="button button--secondary" data-link="cancel">취소</button>
          <button type="submit" class="button" data-link="save">저장</button>
        </div>
      </form>`;
    const form = backdrop.querySelector<HTMLFormElement>("form")!;
    const input = backdrop.querySelector<HTMLInputElement>("#studio-link-url")!;
    const hint = backdrop.querySelector<HTMLElement>("#studio-link-hint")!;
    const close = () => {
      backdrop.remove();
      previous?.focus({ preventScroll: true });
    };
    const commit = (link: string | null) => {
      const changed = recordChange(() => {
        if (link) {
          if (layer.link === link) return false;
          layer.link = link;
          return true;
        }
        if (!layer.link) return false;
        delete layer.link;
        return true;
      });
      close();
      if (!changed) return;
      void redraw();
      showToast(link ? "하이퍼링크를 저장했습니다." : "하이퍼링크를 없앴습니다.");
    };
    backdrop.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) close();
    });
    backdrop.querySelector("[data-link='cancel']")?.addEventListener("click", close);
    backdrop.querySelector("[data-link='remove']")?.addEventListener("click", () => commit(null));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!input.value.trim()) {
        commit(null);
        return;
      }
      const link = normalizeLink(input.value);
      if (!link) {
        hint.textContent = "열 수 있는 주소가 아닙니다. https://로 시작하는 웹 주소, mailto:, tel:을 쓸 수 있습니다.";
        hint.dataset.error = "true";
        input.focus();
        return;
      }
      commit(link);
    });
    document.body.append(backdrop);
    input.focus();
    input.select();
  };
  /**
   * The texts (with words) or pictures (not gifs or videos) a motion goes on: the unlocked ones in the selection, a
   * group's members included. One motion is applied to all of them, and each plays it in its own place.
   */
  const layerMotionTargets = (kind: MotionKind): (TextLayer | ImageLayer)[] =>
    selectedLayers().filter((layer): layer is TextLayer | ImageLayer => {
      if (isLayerLocked(state, layer.id)) return false;
      return kind === "image" ? layer.kind === "image" && !isMotionSrc(layer.src) : isTextLayer(layer) && Boolean(layer.text.trim());
    });
  syncLayerMotionButton = () => {
    if (!layerLinkButton || !layerPills) return;
    const idle = editing || cropping || state.code.trim();
    const linked = idle ? null : layerLinkTarget();
    const anchored = new Set<string>(linked ? [linked.id] : []);
    for (const button of layerMotionButtons) {
      const kind = button.dataset.layerMotion === "image" ? "image" : "typography";
      const targets = idle ? [] : layerMotionTargets(kind);
      button.hidden = targets.length === 0;
      if (targets.length === 0) continue;
      for (const layer of targets) anchored.add(layer.id);
      const presets = new Set(targets.map((layer) => layerMotionPreset(layer)));
      const preset = presets.size === 1 ? [...presets][0] : null;
      const label = kind === "image" ? "이미지 모션" : "텍스트 모션";
      const count = targets.length > 1 ? ` ${targets.length}개` : "";
      button.innerHTML = `${LAYER_MOTION_ICON}<span>${label}${count}${preset ? ` · ${escapeHtml(preset.name)}` : ""}</span>`;
      button.title = preset ? `${label}${count}: ${preset.name}. 눌러서 바꾸기` : `${label}${count} 고르기`;
    }
    const boxes = hits.filter((hit) => anchored.has(hit.id));
    layerPills.hidden = boxes.length === 0;
    if (boxes.length === 0) return;
    const box = {
      x: Math.min(...boxes.map((hit) => hit.x)),
      y: Math.min(...boxes.map((hit) => hit.y)),
      bottom: Math.max(...boxes.map((hit) => hit.y + hit.h)),
    };
    const link = linked?.link;
    layerLinkButton.hidden = !link;
    if (link) {
      layerLinkButton.innerHTML = `${LAYER_LINK_ICON}<span>링크 열기</span>`;
      layerLinkButton.title = `${link} 새 탭에서 열기`;
    }
    const above = box.y * viewScale > 48;
    layerPills.dataset.side = above ? "above" : "below";
    placeAt(layerPills, box.x, above ? box.y : box.bottom);
  };
  /** The popup previews the first layer; 적용 puts the motion on every one of them. */
  const openLayerMotionFor = (layers: (TextLayer | ImageLayer)[]) => {
    const layer = layers[0];
    if (!layer) return;
    stopLayerMotions();
    paint();
    const image = layer.kind === "image" ? imageOf(layer) : null;
    const label = layer.kind === "image" ? "이미지 모션" : "텍스트 모션";
    openLayerMotion({
      subject: {
        kind: layer.kind === "image" ? "image" : "typography",
        title: layers.length > 1 ? `${label} · ${layers.length}개에 함께 적용` : label,
        setup: (_preset, values) => layerMotionSetup(layer, state, { ...values, background: "transparent" }, image),
      },
      motion: layers.find((item) => item.motion)?.motion ?? null,
      onApply: (motion) => {
        const changed = recordChange(() => {
          let any = false;
          for (const item of layers) {
            if (motion) {
              item.motion = structuredClone(motion);
              any = true;
            } else if (item.motion) {
              delete item.motion;
              any = true;
            }
          }
          return any;
        });
        if (!changed) return;
        void redraw().then(() => playLayerMotions());
        showToast(motion ? "모션을 적용했습니다. 페이지를 다시 누르면 처음부터 재생합니다." : "모션을 없앴습니다.");
      },
    });
  };
  layerPills?.addEventListener("pointerdown", (event) => event.stopPropagation());
  layerLinkButton?.addEventListener("click", () => {
    const link = layerLinkTarget()?.link;
    if (link) window.open(link, "_blank", "noopener");
  });
  /** In presentation mode a click on a linked text or picture opens its link (the topmost linked one under the point). */
  layerLinkAtNow = (clientX, clientY) => {
    if (!root.isConnected || state.code.trim()) return null;
    const point = cardPoint({ clientX, clientY });
    for (let at = hits.length - 1; at >= 0; at -= 1) {
      const hit = hits[at]!;
      if (point.x < hit.x || point.x > hit.x + hit.w || point.y < hit.y || point.y > hit.y + hit.h) continue;
      const layer = layerById(hit.id);
      const link = layer && (layer.kind === "image" || isTextLayer(layer)) ? layer.link : undefined;
      if (link) return link;
    }
    return null;
  };
  for (const button of layerMotionButtons) {
    button.addEventListener("click", () => openLayerMotionFor(layerMotionTargets(button.dataset.layerMotion === "image" ? "image" : "typography")));
  }
  /** Selected texts and pictures that play a motion, a group's included. */
  const layersWithMotion = () => selectedLayers().filter((layer): layer is TextLayer | ImageLayer => (layer.kind === "image" || isTextLayer(layer)) && Boolean(layer.motion));
  const removeLayerMotions = () => {
    const layers = layersWithMotion();
    if (layers.length === 0) return;
    recordChange(() => {
      for (const layer of layers) delete layer.motion;
      return true;
    });
    void redraw().then(() => playLayerMotions());
    showToast("모션 적용을 취소했습니다.");
  };

  const setEnter = (mode: LayerEnter) => {
    const picked = enterTargets();
    if (picked.length === 0) return;
    const on = !picked.every((layer) => layer.enter === mode);
    recordChange(() => {
      let changed = false;
      for (const layer of picked) {
        if (on) {
          if (layer.enter === mode) continue;
          layer.enter = mode;
          changed = true;
        } else if (layer.enter) {
          delete layer.enter;
          changed = true;
        }
      }
      return changed;
    });
    syncForm();
    if (on) void playEnter();
    else {
      stopEnter();
      paint();
    }
  };
  enterOnce?.addEventListener("click", () => setEnter("once"));
  enterLoop?.addEventListener("click", () => setEnter("loop"));
  const setMotion = (mode: MediaPlay) => {
    const clips = motionLayers();
    if (clips.length > 0) {
      if (clips.every((layer) => mediaPlayOf(layer) === mode)) return;
      recordChange(() => {
        let changed = false;
        for (const layer of clips) {
          if (mode === "loop") {
            if (layer.play) {
              delete layer.play;
              changed = true;
            }
          } else if (layer.play !== "once") {
            layer.play = "once";
            changed = true;
          }
        }
        return changed;
      });
    } else if (state.background?.mode === "video") {
      if (mediaPlayOf(state.background) === mode) return;
      recordChange(() => {
        if (!state.background || state.background.mode !== "video") return false;
        if (mode === "loop") delete state.background.play;
        else state.background.play = "once";
        return true;
      });
    } else return;
    motionEpoch += 1;
    syncForm();
    void redraw();
  };
  motionOnce?.addEventListener("click", () => setMotion("once"));
  motionLoop?.addEventListener("click", () => setMotion("loop"));
  {
    const onPageEnter = () => {
      if (!root.isConnected) return;
      motionEpoch += 1;
      syncVideoLoop();
      void playEnter();
      playLayerMotions();
    };
    document.addEventListener(PAGE_ENTER_EVENT, onPageEnter);
    stopPageEnter = () => document.removeEventListener(PAGE_ENTER_EVENT, onPageEnter);
  }

  const placeAt = (element: HTMLElement, x: number, y: number) => {
    element.style.left = `${x * viewScale}px`;
    element.style.top = `${y * viewScale}px`;
  };
  const editingLayer = (): TextLayer | null => {
    const layer = editing ? layerById(editing.id) : undefined;
    return layer && isTextLayer(layer) ? layer : null;
  };
  const placeEditor = () => {
    const layer = editingLayer();
    if (!layer) return;
    const fontPx = layer.size * viewScale;
    // iOS zooms the page when a focused field is under 16px, so render at 16px+ and scale down.
    const base = Math.max(16, fontPx);
    const shrink = fontPx / base;
    placeAt(editor, layer.x, layer.y);
    editor.style.font = textFont(layer, base, extraFonts());
    editor.style.textDecoration = layer.underline ? "underline" : "none";
    editor.style.lineHeight = `${(Math.round(layer.size * 1.25) * viewScale) / shrink}px`;
    if (layer.gradient) {
      editor.style.color = "transparent";
      editor.style.backgroundImage = `linear-gradient(${(layer.gradient.angle + 90) % 360}deg, ${layer.gradient.from}, ${layer.gradient.to})`;
      editor.style.backgroundClip = "text";
      editor.style.setProperty("-webkit-background-clip", "text");
    } else {
      editor.style.color = layer.color;
      editor.style.backgroundImage = "";
      editor.style.backgroundClip = "";
      editor.style.setProperty("-webkit-background-clip", "");
    }
    editor.style.width = `${(Math.max(1, state.cardWidth - FONT_SIDE_MARGIN * 2) * viewScale) / shrink}px`;
    editor.style.transform = `scale(${shrink})`;
    editor.style.height = "auto";
    editor.style.height = `${editor.scrollHeight}px`;
  };
  const frameEls = new Map<string, HTMLElement>();
  const syncCropOverlay = () => {
    const crop = cropping && !state.code.trim() ? cropping : null;
    cropFrame.hidden = !crop;
    for (const handle of cropHandles) handle.hidden = !crop;
    if (!crop) return;
    const { box } = crop;
    placeAt(cropFrame, box.x, box.y);
    cropFrame.style.width = `${box.w * viewScale}px`;
    cropFrame.style.height = `${box.h * viewScale}px`;
    for (const handle of cropHandles) {
      const edge = handle.dataset.crop ?? "";
      const x = edge.includes("w") ? box.x : edge.includes("e") ? box.x + box.w : box.x + box.w / 2;
      const y = edge.includes("n") ? box.y : edge.includes("s") ? box.y + box.h : box.y + box.h / 2;
      placeAt(handle, x, y);
    }
  };
  const pickedLocked = () => [...selected].some((id) => isLayerLocked(state, id));
  const singleOf = <T extends StudioLayer>(kind: T["kind"]): T | null => {
    const [onlyId] = selected.size === 1 ? [...selected] : [];
    const layer = onlyId && !isLayerLocked(state, onlyId) ? layerById(onlyId) : undefined;
    return layer?.kind === kind ? (layer as T) : null;
  };
  const singleImage = (): ImageLayer | null => singleOf<ImageLayer>("image");
  const singleShape = (): ShapeLayer | null => singleOf<ShapeLayer>("shape");
  const singleLine = (): LineLayer | null => singleOf<LineLayer>("line");
  const shapeHandleName = (edge: string): ShapeHandle | null => {
    if (edge === "top") return "n";
    if (edge === "right") return "e";
    if (edge === "bottom") return "s";
    if (edge === "left") return "w";
    if (edge === "nw" || edge === "ne" || edge === "se" || edge === "sw") return edge;
    return null;
  };
  let penHandleKey = "";
  const dragStarHandle = (event: PointerEvent, index: number) => {
    const layer = singleShape();
    if (!layer || layer.shape !== "star") return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
    }
    beginGesture(penHandleHost);
    const start = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
    const center = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
    const outer = index % 2 === 0;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      const point = cardPoint(ev);
      const dist = Math.hypot(point.x - center.x, point.y - center.y);
      const outerDist = Math.hypot(Math.cos(angle) * (start.width / 2), Math.sin(angle) * (start.height / 2));
      if (outer) {
        const factor = dist / Math.max(1, outerDist);
        const width = clampShapeSize(start.width * factor);
        const height = clampShapeSize(start.height * factor);
        layer.width = width;
        layer.height = height;
        layer.x = roundOffset(center.x - width / 2);
        layer.y = roundOffset(center.y - height / 2);
      } else {
        layer.inner = Math.min(0.92, Math.max(0.08, dist / Math.max(1, outerDist)));
      }
      paint();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId || !(target instanceof HTMLElement)) return;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      finishGesture(penHandleHost);
      void redraw();
    };
    if (target instanceof HTMLElement) {
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", end);
      target.addEventListener("pointercancel", end);
    }
  };
  const dragRadiusHandle = (event: PointerEvent, index: number) => {
    const layer = singleShape();
    if (!layer || (layer.shape !== "rect" && layer.shape !== "triangle")) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
    }
    beginGesture(penHandleHost);
    const corners =
      layer.shape === "rect"
        ? [
            { x: layer.x, y: layer.y },
            { x: layer.x + layer.width, y: layer.y },
            { x: layer.x + layer.width, y: layer.y + layer.height },
            { x: layer.x, y: layer.y + layer.height },
          ]
        : trianglePoints(layer);
    const corner = corners[index];
    const origin = cardPoint(event);
    const startRadius = layer.radius;
    const startDist = corner ? Math.hypot(origin.x - corner.x, origin.y - corner.y) : 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId || !corner) return;
      const point = cardPoint(ev);
      const dist = Math.hypot(point.x - corner.x, point.y - corner.y);
      const limit = Math.min(RADIUS_MAX, layer.width / 2, layer.height / 2);
      layer.radius = Math.round(Math.min(limit, Math.max(0, startRadius + dist - startDist)));
      paint();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId || !(target instanceof HTMLElement)) return;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      finishGesture(penHandleHost);
      void redraw();
    };
    if (target instanceof HTMLElement) {
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", end);
      target.addEventListener("pointercancel", end);
    }
  };
  const syncPenHandles = (points: PenAnchor[] | null, id: string) => {
    const key = points ? `${id}:${points.length}` : "";
    if (key !== penHandleKey) {
      penHandleKey = key;
      penHandleHost.replaceChildren();
      if (points) {
        points.forEach((_point, index) => {
          for (const part of ["anchor", "in", "out"] as const) {
            const handle = document.createElement("span");
            handle.className = part === "anchor" ? "studio__handle" : "studio__handle studio__handle--curve";
            handle.title = part === "anchor" ? "점" : "휘어짐";
            handle.setAttribute("aria-label", part === "anchor" ? "점" : "휘어짐");
            handle.dataset.penPart = part;
            handle.dataset.penIndex = String(index);
            handle.addEventListener("pointerdown", (event) => dragPenHandle(event, index, part));
            penHandleHost.append(handle);
          }
        });
      }
    }
    if (!points) return;
    for (const handle of penHandleHost.querySelectorAll<HTMLElement>("[data-pen-part]")) {
      const index = Number(handle.dataset.penIndex);
      const point = points[index];
      const part = handle.dataset.penPart;
      const at = !point ? null : part === "in" ? point.in : part === "out" ? point.out : point;
      handle.hidden = !at;
      handle.classList.toggle("studio__handle--active", part === "anchor" && penEdit?.active === index);
      if (!at) continue;
      placeAt(handle, at.x, at.y);
    }
  };
  const syncStarHandles = (layer: ShapeLayer | null) => {
    const key = layer ? `star:${layer.id}` : "";
    if (key !== penHandleKey) {
      penHandleKey = key;
      penHandleHost.replaceChildren();
      if (layer) {
        starPoints(layer, starInner(layer)).forEach((_point, index) => {
          const handle = document.createElement("span");
          const radiusTip = index % 2 === 1;
          handle.className = radiusTip ? "studio__handle studio__handle--radius" : "studio__handle";
          handle.title = radiusTip ? "radius" : "크기";
          handle.setAttribute("aria-label", radiusTip ? "radius" : "크기");
          handle.dataset.starIndex = String(index);
          handle.addEventListener("pointerdown", (event) => dragStarHandle(event, index));
          penHandleHost.append(handle);
        });
      }
    }
    if (!layer) return;
    const tips = starPoints(layer, starInner(layer));
    for (const handle of penHandleHost.querySelectorAll<HTMLElement>("[data-star-index]")) {
      const tip = tips[Number(handle.dataset.starIndex)];
      if (!tip) continue;
      placeAt(handle, tip.x, tip.y);
    }
  };
  const syncRadiusHandles = (layer: ShapeLayer | null) => {
    const points = layer ? radiusHandlePoints(layer) : [];
    const key = points.length > 0 && layer ? `radius:${layer.id}` : "";
    if (key !== penHandleKey) {
      penHandleKey = key;
      penHandleHost.replaceChildren();
      points.forEach((_point, index) => {
        const handle = document.createElement("span");
        handle.className = "studio__handle studio__handle--radius";
        handle.dataset.radiusIndex = String(index);
        handle.title = "radius";
        handle.setAttribute("aria-label", "radius");
        handle.addEventListener("pointerdown", (event) => dragRadiusHandle(event, index));
        penHandleHost.append(handle);
      });
    }
    if (!layer || points.length === 0) return;
    const live = radiusHandlePoints(layer);
    for (const handle of penHandleHost.querySelectorAll<HTMLElement>("[data-radius-index]")) {
      const tip = live[Number(handle.dataset.radiusIndex)];
      if (!tip) continue;
      placeAt(handle, tip.x, tip.y);
    }
  };
  const selectionUnits = (ids: Iterable<string>) => {
    const seen = new Set<string>();
    let count = 0;
    for (const id of ids) {
      if (seen.has(id)) continue;
      for (const member of groupedIds(state, id)) seen.add(member);
      count += 1;
    }
    return count;
  };
  syncOverlay = () => {
    syncLayerMotionButton();
    const visible = !editing && !cropping && !state.code.trim();
    const shown = new Set<string>();
    const outlines = visible ? selectionOutlines(state, selected, hits) : [];
    if (visible) {
      for (const id of selected) {
        if (hits.some((hit) => hit.id === id)) shown.add(id);
      }
    }
    const live = new Set<string>();
    for (const outline of outlines) {
      live.add(outline.key);
      let frame = frameEls.get(outline.key);
      if (!frame) {
        frame = document.createElement("div");
        frame.className = "studio__select-frame";
        overlay.prepend(frame);
        frameEls.set(outline.key, frame);
      }
      placeAt(frame, outline.box.x, outline.box.y);
      frame.style.width = `${outline.box.w * viewScale}px`;
      frame.style.height = `${outline.box.h * viewScale}px`;
      const members = outline.key.startsWith("group:") ? outline.key.slice(6).split("\0") : [outline.key];
      frame.dataset.locked = members.every((id) => isLayerLocked(state, id)) ? "true" : "false";
    }
    if (visible && backgroundOn && state.background) {
      const key = "background";
      live.add(key);
      let frame = frameEls.get(key);
      if (!frame) {
        frame = document.createElement("div");
        frame.className = "studio__select-frame";
        overlay.prepend(frame);
        frameEls.set(key, frame);
      }
      placeAt(frame, 0, 0);
      frame.style.width = `${state.cardWidth * viewScale}px`;
      frame.style.height = `${state.cardHeight * viewScale}px`;
      frame.dataset.locked = "false";
    }
    for (const [id, frame] of frameEls) {
      if (live.has(id)) continue;
      frame.remove();
      frameEls.delete(id);
    }
    if (alignBar) {
      const idle = shown.size < 1;
      alignBar.hidden = false;
      const imageSelected = [...shown].some((id) => layerById(id)?.kind === "image");
      if (!imageSelected) imageAdjustOpen = false;
      imageAdjustButton.hidden = !imageSelected;
      imageAdjustDivider.hidden = !imageSelected;
      imageAdjustButton.setAttribute("aria-pressed", imageAdjustOpen && imageSelected ? "true" : "false");
      const frozen = pickedLocked();
      for (const align of LAYER_ALIGNS) {
        const button = alignBar.querySelector<HTMLButtonElement>(`[data-layer-align="${align}"]`);
        if (!button) continue;
        button.disabled = idle || frozen;
        button.title = idle ? "객체를 선택하세요" : frozen ? `${LAYER_ALIGN_LABELS[align]} · 잠긴 객체` : LAYER_ALIGN_LABELS[align];
      }
      for (const align of LAYER_DISTRIBUTES) {
        const button = alignBar.querySelector<HTMLButtonElement>(`[data-layer-align="${align}"]`);
        if (!button) continue;
      const units = selectionUnits(shown);
      button.disabled = idle || frozen || units < 3;
      button.title = idle
        ? "객체를 선택하세요"
        : frozen
          ? `${LAYER_ALIGN_LABELS[align]} · 잠긴 객체`
          : units < 3
            ? `${LAYER_ALIGN_LABELS[align]} · 세 개 이상 선택`
            : LAYER_ALIGN_LABELS[align];
      }
    }
    const image = singleImage();
    const shape = singleShape();
    const line = singleLine();
    const sized = shape ?? image;
    const box = sized ? hits.find((hit) => hit.id === sized.id) : undefined;
    const inset = 12 / Math.max(viewScale, 0.001);
    const clampX = (value: number) => Math.min(state.cardWidth - inset, Math.max(inset, value));
    const clampY = (value: number) => Math.min(state.cardHeight - inset, Math.max(inset, value));
    for (const handle of handles) {
      const edge = handle.dataset.handle ?? "";
      const corner = edge === "nw" || edge === "ne" || edge === "se" || edge === "sw";
      const pointEdit = Boolean(editAnchors());
      const starTips = Boolean(shape?.shape === "star" && !pointEdit);
      const show = visible && Boolean(box) && !pointEdit && !starTips && (shape ? true : Boolean(image) && !corner);
      handle.hidden = !show;
      handle.title = "크기";
      handle.setAttribute("aria-label", "크기");
      if (!show || !box) continue;
      const cx = clampX(box.x + box.w / 2);
      const cy = clampY(box.y + box.h / 2);
      if (edge === "top") placeAt(handle, cx, clampY(box.y));
      else if (edge === "bottom") placeAt(handle, cx, clampY(box.y + box.h));
      else if (edge === "left") placeAt(handle, clampX(box.x), cy);
      else if (edge === "right") placeAt(handle, clampX(box.x + box.w), cy);
      else if (edge === "nw") placeAt(handle, clampX(box.x), clampY(box.y));
      else if (edge === "ne") placeAt(handle, clampX(box.x + box.w), clampY(box.y));
      else if (edge === "se") placeAt(handle, clampX(box.x + box.w), clampY(box.y + box.h));
      else if (edge === "sw") placeAt(handle, clampX(box.x), clampY(box.y + box.h));
    }
    for (const handle of lineEnds) {
      const show = visible && Boolean(line);
      handle.hidden = !show;
      if (!show || !line) continue;
      const start = handle.dataset.lineEnd === "start";
      placeAt(handle, start ? line.x : line.x2, start ? line.y : line.y2);
    }
    if (!visible || penMode) syncPenHandles(null, "");
    else if (editAnchors()) syncPenHandles(editAnchors(), penEdit?.id ?? "");
    else if (shape?.shape === "star") syncStarHandles(shape);
    else if (shape && (shape.shape === "rect" || shape.shape === "triangle")) syncRadiusHandles(shape);
    else syncRadiusHandles(null);
    syncCropOverlay();
    placeEditor();
    if (!marquee || state.code.trim()) marqueeEl.hidden = true;
    else {
      const rect = selectRect(marquee.x, marquee.y, marquee.x2, marquee.y2);
      marqueeEl.hidden = false;
      placeAt(marqueeEl, rect.x, rect.y);
      marqueeEl.style.width = `${rect.w * viewScale}px`;
      marqueeEl.style.height = `${rect.h * viewScale}px`;
    }
  };

  for (const handle of handles) {
    handle.addEventListener("pointerdown", (event) => {
      const edge = handle.dataset.handle ?? "";
      const shape = singleShape();
      const shapeEdge = shape ? shapeHandleName(edge) : null;
      if (shape && shapeEdge) {
        event.preventDefault();
        try {
          handle.setPointerCapture(event.pointerId);
        } catch {
          /* the pointer can already be inactive */
        }
        beginGesture(handle);
        const start = { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
        const startNodes = shape.nodes ? structuredClone(shape.nodes) : null;
        const origin = cardPoint(event);
        const move = (ev: PointerEvent) => {
          if (ev.pointerId !== event.pointerId) return;
          const point = cardPoint(ev);
          Object.assign(shape, resizeShape(start, shapeEdge, point.x - origin.x, point.y - origin.y, ev.shiftKey));
          if (startNodes) shape.nodes = transformNodes(startNodes, start, shape);
          paint();
        };
        const end = (ev: PointerEvent) => {
          if (ev.pointerId !== event.pointerId) return;
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", end);
          handle.removeEventListener("pointercancel", end);
          finishGesture(handle);
          void redraw();
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
        return;
      }
      const layer = singleImage();
      const box = layer ? hits.find((hit) => hit.id === layer.id) : undefined;
      if (!layer || !box) return;
      event.preventDefault();
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
      beginGesture(handle);
      const start = imageBox(layer);
      const ratio = box.h / Math.max(1, box.w);
      const anchor =
        edge === "right" ? { x: box.x, y: box.y + box.h / 2 }
        : edge === "left" ? { x: box.x + box.w, y: box.y + box.h / 2 }
        : edge === "bottom" ? { x: box.x + box.w / 2, y: box.y }
        : { x: box.x + box.w / 2, y: box.y + box.h };
      const origin = cardPoint(event);
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== event.pointerId) return;
        const point = cardPoint(ev);
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        const width =
          edge === "right" ? box.w + dx
          : edge === "left" ? box.w - dx
          : edge === "bottom" ? (box.h + dy) / ratio
          : (box.h - dy) / ratio;
        applyImage(layer, scaleImageAround(start, width, anchor.x, anchor.y));
        paint();
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== event.pointerId) return;
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        finishGesture(handle);
        void redraw();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }

  const applyLineAim = (shift: boolean) => {
    if (!lineAim) return;
    const layer = layerById(lineAim.id);
    if (layer?.kind !== "line") return;
    const snapped = shiftAxisPoint(lineAim.raw, lineAim.fixed, shift, lineAim.axis);
    lineAim.axis = snapped.axis;
    const pad = 200;
    const x = roundOffset(Math.min(state.cardWidth + pad, Math.max(-pad, snapped.x)));
    const y = roundOffset(Math.min(state.cardHeight + pad, Math.max(-pad, snapped.y)));
    if (lineAim.start) {
      layer.x = x;
      layer.y = y;
    } else {
      layer.x2 = x;
      layer.y2 = y;
    }
  };
  for (const handle of lineEnds) {
    handle.addEventListener("pointerdown", (event) => {
      const layer = singleLine();
      if (!layer) return;
      const start = handle.dataset.lineEnd === "start";
      event.preventDefault();
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
      beginGesture(handle);
      lineAim = {
        id: layer.id,
        start,
        fixed: start ? { x: layer.x2, y: layer.y2 } : { x: layer.x, y: layer.y },
        axis: null,
        raw: cardPoint(event),
      };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== event.pointerId || !lineAim) return;
        lineAim.raw = cardPoint(ev);
        applyLineAim(ev.shiftKey);
        paint();
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== event.pointerId) return;
        lineAim = null;
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        finishGesture(handle);
        void redraw();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }

  const openEditor = (layer: TextLayer) => {
    if (state.code.trim()) return;
    editing = { id: layer.id, original: layer.text };
    selected.clear();
    selected.add(layer.id);
    beginGesture(editor);
    editor.value = layer.text;
    editor.hidden = false;
    paint();
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  };
  const closeEditor = (commit: boolean) => {
    if (!editing) return;
    const layer = editingLayer();
    if (!commit && layer) layer.text = editing.original;
    editing = null;
    editor.hidden = true;
    paint();
    finishGesture(editor);
    void redraw();
  };
  editor.addEventListener("input", () => {
    const layer = editingLayer();
    if (!layer) return;
    layer.text = layer.kind === "title" ? editor.value.replace(/\n/g, " ") : editor.value;
    paint();
    syncForm();
  });
  editor.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor(false);
    } else if (event.key === "Enter" && (editingLayer()?.kind === "title" || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      closeEditor(true);
    }
  });
  editor.addEventListener("blur", () => closeEditor(true));

  const registerTap = (id: string, event: PointerEvent) => {
    if (isLayerLocked(state, id)) {
      lastTap = null;
      return;
    }
    const repeat =
      lastTap &&
      lastTap.id === id &&
      event.timeStamp - lastTap.time < 400 &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24;
    const layer = layerById(id);
    if (repeat && layer && isTextLayer(layer)) {
      lastTap = null;
      openEditor(layer);
      return;
    }
    if (repeat && layer?.kind === "image") {
      lastTap = null;
      openImageAdjust();
      return;
    }
    if (repeat && layer?.kind === "pen" && !penMode && penEdit?.id !== layer.id) {
      lastTap = null;
      enterPenEdit(layer);
      return;
    }
    if (repeat && layer?.kind === "shape" && layer.shape !== "star" && !penMode && penEdit?.id !== layer.id) {
      lastTap = null;
      enterShapeEdit(layer);
      return;
    }
    lastTap = { id, time: event.timeStamp, x: event.clientX, y: event.clientY };
  };

  const cropOwner = new EventTarget();
  const onCropOutside = (event: PointerEvent) => {
    const target = event.target;
    if (target === canvas || (target instanceof Element && target.closest(".studio__handle--crop"))) return;
    endCrop(true);
  };
  const startCrop = (layer: ImageLayer) => {
    if (!imageOf(layer) || state.code.trim()) return;
    finishGesture();
    selected.clear();
    selected.add(layer.id);
    cropping = {
      id: layer.id,
      full: uncroppedRect(layer, aspectOf(layer)),
      box: { x: layer.x, y: layer.y, w: layer.width, h: layerHeight(layer) },
    };
    beginGesture(cropOwner);
    document.addEventListener("pointerdown", onCropOutside, true);
    paint();
  };
  function endCrop(commit: boolean) {
    if (!cropping) return;
    const { id, full, box } = cropping;
    cropping = null;
    document.removeEventListener("pointerdown", onCropOutside, true);
    const layer = layerById(id);
    if (commit && layer?.kind === "image") {
      layer.crop = cropFromBox(full, box);
      layer.width = clampImageWidth(box.w);
      const next = clampLayerPosition(layer, box.x, box.y);
      layer.x = next.x;
      layer.y = next.y;
    }
    finishGesture(cropOwner);
    void redraw();
  }
  const dragCrop = (event: PointerEvent, target: HTMLElement, edge: string | null) => {
    if (!cropping) return;
    event.preventDefault();
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer can already be inactive */
    }
    const origin = cardPoint(event);
    const start = { ...cropping.box };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId || !cropping) return;
      const point = cardPoint(ev);
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      cropping.box = edge ? resizeCropBox(cropping.full, start, edge, dx, dy) : moveCropBox(cropping.full, start, dx, dy);
      paint();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };
  for (const handle of cropHandles) {
    handle.addEventListener("pointerdown", (event) => dragCrop(event, handle, handle.dataset.crop ?? null));
  }

  const commitLayers = (mutate: () => void) => {
    finishGesture();
    const owner = new EventTarget();
    beginGesture(owner);
    mutate();
    finishGesture(owner);
    void redraw();
  };
  const syncPenMode = () => {
    penButton.setAttribute("aria-pressed", penMode ? "true" : "false");
    selectButton.setAttribute("aria-pressed", penMode ? "false" : "true");
    if (penMode) canvas.dataset.pen = "true";
    else {
      delete canvas.dataset.pen;
      delete canvas.dataset.penClose;
    }
  };
  const enterPenEdit = (layer: PenLayer) => {
    penEdit = { id: layer.id, snapshot: structuredClone(layer.points), box: null, active: null };
    selected.clear();
    selected.add(layer.id);
    paint();
  };
  const enterShapeEdit = (layer: ShapeLayer) => {
    if (layer.shape === "star" || penMode || penEdit?.id === layer.id) return;
    const box = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
    const snapshot = layer.nodes ? structuredClone(layer.nodes) : null;
    if (!layer.nodes) layer.nodes = shapeNodes(layer);
    penEdit = { id: layer.id, snapshot, box, active: null };
    selected.clear();
    selected.add(layer.id);
    paint();
  };
  const commitPenEdit = () => {
    if (!penEdit) return;
    const edit = penEdit;
    penEdit = null;
    const layer = layerById(edit.id);
    if (layer?.kind === "pen" && edit.snapshot) {
      const next = structuredClone(layer.points);
      layer.points = edit.snapshot;
      commitLayers(() => {
        layer.points = next;
      });
      return;
    }
    if (layer?.kind === "shape") {
      const nextNodes = layer.nodes ? structuredClone(layer.nodes) : null;
      const nextBox = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
      layer.nodes = edit.snapshot ? structuredClone(edit.snapshot) : null;
      if (edit.box) Object.assign(layer, edit.box);
      commitLayers(() => {
        layer.nodes = nextNodes;
        Object.assign(layer, nextBox);
      });
      return;
    }
    paint();
  };
  const cancelPenEdit = () => {
    if (!penEdit) return;
    const layer = layerById(penEdit.id);
    if (layer?.kind === "pen" && penEdit.snapshot) layer.points = structuredClone(penEdit.snapshot);
    if (layer?.kind === "shape") {
      layer.nodes = penEdit.snapshot ? structuredClone(penEdit.snapshot) : null;
      if (penEdit.box) Object.assign(layer, penEdit.box);
    }
    penEdit = null;
    paint();
  };
  const commitPen = (closed: boolean) => {
    const draft = penDraft;
    penDraft = null;
    if (!draft || draft.points.length < 2) {
      paint();
      return;
    }
    const ink = inkHex(state.color);
    commitLayers(() => {
      const layer: PenLayer = {
        id: newLayerId(),
        kind: "pen",
        points: draft.points,
        closed,
        fill: closed ? ink : "",
        stroke: ink,
        strokeWidth: 4,
      };
      state.layers.push(layer);
      selected.clear();
      selected.add(layer.id);
    });
  };
  const finishPenWork = () => {
    if (penDraft) commitPen(false);
    if (penEdit) commitPenEdit();
    penMode = false;
    syncPenMode();
  };
  const addShape = (shape: ShapeName) => {
    finishPenWork();
    const size = Math.max(SHAPE_MIN, Math.min(240, state.cardWidth - 80, state.cardHeight - 80));
    commitLayers(() => {
      const layer: ShapeLayer = {
        id: newLayerId(),
        kind: "shape",
        shape,
        x: roundOffset((state.cardWidth - size) / 2),
        y: roundOffset((state.cardHeight - size) / 2),
        width: size,
        height: size,
        radius: shape === "ellipse" ? 0 : 16,
        color: inkHex(state.color),
        shadow: emptyShadow(),
        stroke: emptyStroke(inkHex(state.color)),
        blend: "normal",
        blurFrom: 0,
        blurTo: 0,
        gradient: null,
      };
      state.layers.push(layer);
      selected.clear();
      selected.add(layer.id);
    });
  };
  const addLine = () => {
    finishPenWork();
    const half = Math.min(160, state.cardWidth / 4);
    commitLayers(() => {
      const layer: LineLayer = {
        id: newLayerId(),
        kind: "line",
        x: roundOffset(state.cardWidth / 2 - half),
        y: roundOffset(state.cardHeight / 2),
        x2: roundOffset(state.cardWidth / 2 + half),
        y2: roundOffset(state.cardHeight / 2),
        stroke: LINE_WIDTH_DEFAULT,
        cap: "butt",
        start: false,
        end: false,
        color: inkHex(state.color),
      };
      state.layers.push(layer);
      selected.clear();
      selected.add(layer.id);
    });
  };
  const addText = () => {
    finishPenWork();
    const title = firstLayer(state, "title") ?? placeholderLayer(state, "title");
    commitLayers(() => {
      const size = title.size;
      const layer: TextLayer = {
        id: newLayerId(),
        kind: "body",
        text: "텍스트",
        x: 0,
        y: 0,
        size,
        fontId: title.fontId,
        color: title.color,
        weight: title.weight,
        italic: false,
        underline: false,
        align: "left",
      };
      const placed = clampLayerPosition(
        layer,
        roundOffset((state.cardWidth - size * 2) / 2),
        roundOffset((state.cardHeight - size) / 2),
      );
      layer.x = placed.x;
      layer.y = placed.y;
      state.layers.push(layer);
      selected.clear();
      selected.add(layer.id);
    });
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-draw]")) {
    // A click would focus the button, and Esc then paints the focus ring. Keep mouse use unfocused.
    button.addEventListener("mousedown", (event) => {
      if (event.button === 0) event.preventDefault();
    });
    button.addEventListener("click", () => {
      const tool = button.dataset.draw;
      if (tool === "select") {
        finishPenWork();
        paint();
        return;
      }
      if (tool === "pen") {
        if (penMode) {
          if (penDraft) commitPen(false);
          penMode = false;
          syncPenMode();
          paint();
          return;
        }
        if (penEdit) commitPenEdit();
        penMode = true;
        setDropper(false);
        syncPenMode();
        return;
      }
      if (tool === "line") addLine();
      else if (tool === "text") addText();
      else if (tool === "ellipse" || tool === "rect" || tool === "triangle" || tool === "star") addShape(tool);
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-line-cap]")) {
    button.addEventListener("click", () => {
      const layer = panelLine();
      const cap = button.dataset.lineCap === "round" ? "round" : "butt";
      if (!layer || layer.cap === cap) return;
      beginGesture(button);
      layer.cap = cap;
      finishGesture(button);
      void redraw();
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-line-arrow]")) {
    button.addEventListener("click", () => {
      const layer = panelLine();
      if (!layer) return;
      beginGesture(button);
      if (button.dataset.lineArrow === "start") layer.start = !layer.start;
      else layer.end = !layer.end;
      finishGesture(button);
      void redraw();
    });
  }
  penFillToggle.addEventListener("change", () => {
    const layer = panelPen();
    if (!layer) return;
    beginGesture(penFillToggle);
    layer.fill = penFillToggle.checked ? normalizeHex(penFillInput.value) ?? inkHex(state.color) : "";
    finishGesture(penFillToggle);
    void redraw();
  });
  const copyLayers = () => {
    const picked = selectedLayers();
    if (picked.length === 0) return;
    layerClipboard = structuredClone(picked);
    layerClipboardOwner = state;
    layerClipboardMedia = config.project ?? "";
    clipKind = "layer";
    // Drop any picture still on the system clipboard, so the next paste is this object.
    void navigator.clipboard.writeText("\u200b").catch(() => undefined);
    clipboardGroups = (state.groups ?? [])
      .map((group) => group.filter((id) => selected.has(id)))
      .filter((group) => group.length >= 2)
      .map((group) => [...group]);
  };
  const pasteLayers = (at: Point | null) => {
    if (layerClipboard.length === 0 || clipKind === "page") return;
    const copies = structuredClone(layerClipboard);
    const project = config.project ?? "";
    if (layerClipboardMedia !== project && config.pageId) {
      // Objects from another project: their page files are copied into this page first.
      const pageId = config.pageId;
      void carryPageFiles([{ layers: copies }], layerClipboardMedia, project, pageId).then(({ missed }) => {
        if (missed) showToast(`다른 프로젝트의 파일 ${missed}개를 옮기지 못했습니다.`);
        if (canvas.isConnected) placeLayers(copies, at);
      });
      return;
    }
    placeLayers(copies, at);
  };
  const placeLayers = (copies: StudioLayer[], at: Point | null) => {
    const keepPlace = layerClipboardOwner != null && layerClipboardOwner !== state;
    commitLayers(() => {
      const leftOf = (layer: StudioLayer) =>
        layer.kind === "line" ? Math.min(layer.x, layer.x2) : layer.kind === "pen" ? Math.min(...layer.points.map((point) => point.x)) : layer.x;
      const topOf = (layer: StudioLayer) =>
        layer.kind === "line" ? Math.min(layer.y, layer.y2) : layer.kind === "pen" ? Math.min(...layer.points.map((point) => point.y)) : layer.y;
      const dx = keepPlace ? 0 : at ? at.x - Math.min(...copies.map(leftOf)) : PASTE_OFFSET;
      const dy = keepPlace ? 0 : at ? at.y - Math.min(...copies.map(topOf)) : PASTE_OFFSET;
      const idMap = new Map<string, string>();
      selected.clear();
      for (const layer of copies) {
        const nextId = newLayerId();
        idMap.set(layer.id, nextId);
        layer.id = nextId;
        const from = originOf(layer);
        const allowed = allowedDelta(layer, from, dx, dy);
        placeFrom(layer, from, allowed.x, allowed.y);
        selected.add(layer.id);
      }
      const addedGroups = copiedGroups(clipboardGroups, idMap);
      if (addedGroups.length > 0) state.groups = [...(state.groups ?? []), ...addedGroups];
      state.layers.push(...copies);
    });
  };
  const restack = (toFront: boolean) => {
    const picked = selectedLayers();
    if (picked.length === 0) return;
    commitLayers(() => {
      const rest = state.layers.filter((layer) => !selected.has(layer.id));
      state.layers = toFront ? [...rest, ...picked] : [...picked, ...rest];
    });
  };
  const alignLayers = (align: LayerAlign) => {
    const selectedBoxes = hits.filter((box) => selected.has(box.id));
    if (selectedBoxes.length === 0 || pickedLocked()) return;
    const units: { ids: string[]; box: StudioRect }[] = [];
    const seen = new Set<string>();
    for (const box of selectedBoxes) {
      if (seen.has(box.id)) continue;
      const ids = groupedIds(state, box.id).filter((id) => selected.has(id));
      for (const id of ids) seen.add(id);
      const memberBoxes = ids.map((id) => hits.find((hit) => hit.id === id)).filter((hit): hit is HitBox => Boolean(hit));
      const first = memberBoxes[0];
      if (!first) continue;
      units.push({ ids, box: memberBoxes.length === 1 ? first : selectionBounds(memberBoxes) });
    }
    if (units.length === 0) return;
    const bounds = units.length > 1 ? selectionBounds(units.map((unit) => unit.box)) : { x: 0, y: 0, w: state.cardWidth, h: state.cardHeight };
    const offsets = alignOffsets(
      units.map((unit) => unit.box),
      align,
      bounds,
    );
    const nearer = (a: number, b: number) => (Math.abs(b) < Math.abs(a) ? b : a);
    commitLayers(() => {
      units.forEach((unit, index) => {
        const offset = offsets[index];
        if (!offset) return;
        let dx = offset.dx;
        let dy = offset.dy;
        const moving = unit.ids.flatMap((id) => {
          const layer = layerById(id);
          return layer ? [{ layer, from: originOf(layer) }] : [];
        });
        for (const { layer, from } of moving) {
          const allowed = allowedDelta(layer, from, dx, dy);
          dx = nearer(dx, allowed.x);
          dy = nearer(dy, allowed.y);
        }
        for (const { layer, from } of moving) placeFrom(layer, from, dx, dy);
      });
    });
  };
  alignBar?.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-layer-align]") : null;
    if (button && !button.disabled) alignLayers(button.dataset.layerAlign as LayerAlign);
  });
  imageAdjustButton.addEventListener("click", () => openImageAdjust());
  /** Copies stack on top in their original order; the copies become the selection and the drag moves them. */
  const duplicateDragged = (current: NonNullable<typeof drag>) => {
    const copies = state.layers
      .filter((layer) => current.start.has(layer.id))
      .map((layer) => ({ from: layer.id, layer: { ...structuredClone(layer), id: newLayerId() } }));
    state.layers.push(...copies.map((item) => item.layer));
    const addedGroups = copiedGroups(state.groups, new Map(copies.map((item) => [item.from, item.layer.id])));
    if (addedGroups.length > 0) state.groups = [...(state.groups ?? []), ...addedGroups];
    selected.clear();
    for (const { layer } of copies) selected.add(layer.id);
    current.id = copies.find((item) => item.from === current.id)?.layer.id ?? current.id;
    current.start = positionsOf(selected);
    current.copy = false;
    current.duplicated = true;
  };
  /** Leave the originals in place and drag the copies. Restores a move that already started, then clones it. */
  const forkDragCopy = () => {
    if (!drag || drag.duplicated) return;
    moveGroup(drag.start, 0, 0);
    duplicateDragged(drag);
  };
  const dragDelta = (point: Point, shift: boolean) => {
    if (!drag) return { dx: 0, dy: 0 };
    const locked = shiftAxisDelta(point.x - drag.origin.x, point.y - drag.origin.y, shift, drag.axis);
    drag.axis = locked.axis;
    return locked;
  };
  const canDelete = (picked: StudioLayer[]) => !picked.some((layer) => isLayerLocked(state, layer.id));
  /** A page picture or video becomes the background; the page's file of the other kind stays as its pair. */
  const pageFileLayer = (): ImageLayer | null => {
    const [onlyId] = selected.size === 1 ? [...selected] : [];
    const layer = onlyId ? layerById(onlyId) : undefined;
    return layer?.kind === "image" && parsePresentationFile(layer.src) && (!isMotionSrc(layer.src) || isVideoSrc(layer.src)) && !isLayerLocked(state, layer.id) ? layer : null;
  };
  const layerToBackground = () => {
    const layer = pageFileLayer();
    if (!layer) return;
    const video = isVideoSrc(layer.src);
    const bg = state.background;
    const other = [bg?.file, bg?.pair].find((file) => file && isVideoSrc(file) !== video);
    commitLayers(() => {
      state.background = {
        id: bg?.id || presetBackgroundId() || "slide",
        mode: video ? "video" : "image",
        file: layer.src,
        ...(other ? { pair: other } : {}),
        ...(video && layer.play ? { play: layer.play } : {}),
      };
      state.layers = state.layers.filter((item) => item.id !== layer.id);
      selected.clear();
      pruneGroups(state);
      backgroundOn = false;
    });
    showToast(video ? "배경 동영상으로 설정했습니다." : "배경 이미지로 설정했습니다.");
  };
  const deleteLayers = () => {
    const picked = selectedLayers();
    const dropBackground = backgroundOn && state.background != null;
    if ((picked.length === 0 && !dropBackground) || !canDelete(picked)) return;
    commitLayers(() => {
      if (picked.length > 0) {
        state.layers = state.layers.filter((layer) => !selected.has(layer.id));
        selected.clear();
        pruneGroups(state);
      }
      if (dropBackground) delete state.background;
      backgroundOn = false;
      if (cardIsBare(state)) {
        state.color = bareCardColor(document.documentElement.dataset.mode === "light" ? "light" : "dark");
      }
    });
  };
  const groupSelection = () => {
    const ids = [...selected];
    if (!canGroupLayers(state, ids)) return;
    commitLayers(() => {
      groupLayers(state, ids);
    });
  };
  const ungroupSelection = () => {
    const ids = [...selected];
    if (!canUngroupLayers(state, ids)) return;
    commitLayers(() => {
      ungroupLayers(state, ids);
    });
  };
  const lockSelection = () => {
    const ids = [...selected];
    if (!canLockLayers(state, ids)) return;
    commitLayers(() => {
      lockLayers(state, ids);
    });
  };
  const unlockSelection = () => {
    const ids = [...selected];
    if (!canUnlockLayers(state, ids)) return;
    commitLayers(() => {
      unlockLayers(state, ids);
    });
  };
  const imageMediaSize = (layer: ImageLayer): { width: number; height: number } | null => {
    const image = imageOf(layer);
    if (image) return { width: image.naturalWidth, height: image.naturalHeight };
    const el = motionPlayers.get(layer.id)?.el;
    if (el instanceof HTMLVideoElement && el.videoWidth > 0) return { width: el.videoWidth, height: el.videoHeight };
    if (el instanceof HTMLCanvasElement && el.width > 0 && el.height > 0) return { width: el.width, height: el.height };
    return null;
  };
  const fitSelection = () => {
    const images = selectedLayers().filter((layer): layer is ImageLayer => layer.kind === "image" && !isLayerLocked(state, layer.id) && Boolean(imageMediaSize(layer)));
    const rects = selectedLayers().filter((layer): layer is ShapeLayer => layer.kind === "shape" && layer.shape === "rect" && !isLayerLocked(state, layer.id));
    if (images.length === 0 && rects.length === 0) return;
    commitLayers(() => {
      for (const layer of rects) {
        const from = { x: layer.x, y: layer.y, width: layer.width, height: layer.height };
        const nodes = layer.nodes && layer.nodes.length >= 2 ? structuredClone(layer.nodes) : null;
        layer.x = 0;
        layer.y = 0;
        layer.width = state.cardWidth;
        layer.height = state.cardHeight;
        if (nodes) layer.nodes = transformNodes(nodes, from, layer);
      }
      for (const layer of images) {
        const media = imageMediaSize(layer);
        if (!media || media.width < 1 || media.height < 1) continue;
        const scale = Math.max(state.cardWidth / media.width, state.cardHeight / media.height);
        const full = {
          x: (state.cardWidth - media.width * scale) / 2,
          y: (state.cardHeight - media.height * scale) / 2,
          w: media.width * scale,
          h: media.height * scale,
        };
        layer.crop = cropFromBox(full, { x: 0, y: 0, w: state.cardWidth, h: state.cardHeight });
        layer.x = 0;
        layer.y = 0;
        layer.width = clampImageWidth(state.cardWidth);
      }
    });
  };

  layerMenu?.remove();
  const shortcut = (key: string) => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`);
  const menuItems: { action: string; label: string; hint?: string }[] = [
    { action: "copy", label: "복사", hint: shortcut("C") },
    { action: "paste", label: "붙여넣기", hint: shortcut("V") },
    { action: "group", label: "그룹", hint: shortcut("G") },
    { action: "ungroup", label: "그룹 풀기", hint: IS_MAC ? "⇧⌘G" : "Shift+Ctrl+G" },
    { action: "lock", label: "잠금", hint: IS_MAC ? "⇧⌘L" : "Shift+Ctrl+L" },
    { action: "unlock", label: "잠금 풀기", hint: IS_MAC ? "⇧⌘L" : "Shift+Ctrl+L" },
    { action: "front", label: "맨 위로 보내기" },
    { action: "back", label: "맨 밑으로 보내기" },
    { action: "crop", label: "크롭하기" },
    { action: "adjust", label: "수정" },
    { action: "fit", label: "화면에 맞추기" },
    { action: "background", label: "배경으로 설정" },
    { action: "motion-off", label: "모션 적용 취소" },
    { action: "link", label: "하이퍼링크" },
    { action: "delete", label: "삭제", hint: IS_MAC ? "⌫" : "Delete" },
  ];
  const menu = document.createElement("div");
  menu.className = "nav-popover studio-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "객체 메뉴");
  menu.hidden = true;
  menu.innerHTML = menuItems
    .map(
      (item) =>
        `<button type="button" class="nav-popover__item" role="menuitem" data-layer-action="${item.action}">${item.label}${
          item.hint ? `<span class="studio-menu__hint">${item.hint}</span>` : ""
        }</button>`,
    )
    .join("");
  document.body.append(menu);
  layerMenu = menu;
  let menuPoint: Point | null = null;
  const menuButton = (action: string) => menu.querySelector<HTMLButtonElement>(`[data-layer-action="${action}"]`);
  const menuButtons = () => [...menu.querySelectorAll<HTMLButtonElement>("[data-layer-action]")].filter((b) => !b.hidden && !b.disabled);

  const onMenuOutside = (event: PointerEvent) => {
    if (event.target instanceof Node && menu.contains(event.target)) return;
    closeLayerMenu();
  };
  function closeLayerMenu() {
    if (menu.hidden) return;
    if (document.activeElement instanceof HTMLElement && menu.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    menu.hidden = true;
    document.removeEventListener("pointerdown", onMenuOutside, true);
  }
  const openLayerMenu = (clientX: number, clientY: number) => {
    const point = cardPoint({ clientX, clientY });
    const hit = hitAt(point.x, point.y);
    if (!hit) {
      selected.clear();
      backgroundOn = state.background != null && !state.code.trim();
    } else if (!groupedIds(state, hit.id).every((id) => selected.has(id))) {
      backgroundOn = false;
      selected.clear();
      for (const id of groupedIds(state, hit.id)) selected.add(id);
    } else backgroundOn = false;
    menuPoint = point;
    paint();
    const picked = selectedLayers();
    const enable = (action: string, on: boolean) => {
      const button = menuButton(action);
      if (button) button.disabled = !on;
    };
    enable("copy", picked.length > 0);
    enable("paste", layerClipboard.length > 0);
    const groupButton = menuButton("group");
    if (groupButton) {
      groupButton.disabled = !canGroupLayers(state, [...selected]);
      groupButton.title = groupButton.disabled ? "두 개 이상 선택하세요." : "";
    }
    const ungroupButton = menuButton("ungroup");
    if (ungroupButton) {
      ungroupButton.disabled = !canUngroupLayers(state, [...selected]);
      ungroupButton.title = ungroupButton.disabled ? "그룹을 선택한 뒤 풀 수 있습니다." : "";
    }
    const lockButton = menuButton("lock");
    if (lockButton) lockButton.hidden = !canLockLayers(state, [...selected]);
    const unlockButton = menuButton("unlock");
    if (unlockButton) unlockButton.hidden = !canUnlockLayers(state, [...selected]);
    enable("front", picked.length > 0);
    enable("back", picked.length > 0);
    const crop = menuButton("crop");
    if (crop) {
      crop.hidden = !singleImage();
      const image = singleImage();
      crop.disabled = !image || !imageOf(image);
    }
    const adjust = menuButton("adjust");
    if (adjust) adjust.hidden = !picked.some((layer) => layer.kind === "image");
    const fit = menuButton("fit");
    if (fit) {
      const targets = picked.filter((layer) => layer.kind === "image" || (layer.kind === "shape" && layer.shape === "rect"));
      fit.hidden = targets.length === 0;
      fit.disabled = !targets.some((layer) => {
        if (isLayerLocked(state, layer.id)) return false;
        if (layer.kind === "shape") return true;
        return layer.kind === "image" && Boolean(imageMediaSize(layer));
      });
    }
    const toBackground = menuButton("background");
    if (toBackground) {
      const layer = pageFileLayer();
      toBackground.hidden = !layer;
      toBackground.textContent = layer && isVideoSrc(layer.src) ? "배경 동영상으로 설정" : "배경 이미지로 설정";
    }
    const motionOff = menuButton("motion-off");
    if (motionOff) {
      const moving = layersWithMotion();
      motionOff.hidden = moving.length === 0;
      const kinds = new Set(moving.map((layer) => (layer.kind === "image" ? "이미지 " : "텍스트 ")));
      motionOff.textContent = `${kinds.size === 1 ? [...kinds][0] : ""}모션 적용 취소`;
    }
    const linkButton = menuButton("link");
    if (linkButton) {
      const target = layerLinkTarget();
      linkButton.hidden = !target;
      linkButton.textContent = target?.link ? "하이퍼링크 수정" : "하이퍼링크 추가";
    }
    const remove = menuButton("delete");
    if (remove) {
      const dropBackground = backgroundOn && state.background != null;
      remove.disabled = (picked.length === 0 && !dropBackground) || (picked.length > 0 && !canDelete(picked));
      remove.title = remove.disabled && pickedLocked() ? "잠긴 객체는 삭제할 수 없습니다." : "";
    }
    menu.hidden = false;
    const margin = 8;
    const { width, height } = menu.getBoundingClientRect();
    const left = clientX + width + margin > window.innerWidth ? clientX - width : clientX;
    const top = clientY + height + margin > window.innerHeight ? clientY - height : clientY;
    menu.style.left = `${Math.max(margin, left)}px`;
    menu.style.top = `${Math.max(margin, top)}px`;
    document.addEventListener("pointerdown", onMenuOutside, true);
    menuButtons()[0]?.focus({ preventScroll: true });
  };
  menu.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-layer-action]") : null;
    if (!button || button.disabled) return;
    const at = menuPoint;
    closeLayerMenu();
    const action = button.dataset.layerAction;
    if (action === "copy") copyLayers();
    else if (action === "paste") pasteLayers(at);
    else if (action === "group") groupSelection();
    else if (action === "ungroup") ungroupSelection();
    else if (action === "lock") lockSelection();
    else if (action === "unlock") unlockSelection();
    else if (action === "front" || action === "back") restack(action === "front");
    else if (action === "delete") deleteLayers();
    else if (action === "crop") {
      const layer = singleImage();
      if (layer) startCrop(layer);
    } else if (action === "adjust") openImageAdjust();
    else if (action === "fit") fitSelection();
    else if (action === "motion-off") removeLayerMotions();
    else if (action === "background") layerToBackground();
    else if (action === "link") {
      const target = layerLinkTarget();
      if (target) openLinkDialog(target);
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      closeLayerMenu();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = menuButtons();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  });
  stage.addEventListener("scroll", closeLayerMenu);

  const cancelLongPress = () => {
    if (longPress) window.clearTimeout(longPress.timer);
    longPress = null;
  };
  const startLongPress = (event: PointerEvent) => {
    cancelLongPress();
    const { clientX, clientY, pointerId } = event;
    const timer = window.setTimeout(() => {
      longPress = null;
      if (drag?.pointerId === pointerId) {
        moveGroup(drag.start, 0, 0);
        drag = null;
        delete canvas.dataset.dragging;
        finishGesture(canvas);
      }
      tapStart = null;
      openLayerMenu(clientX, clientY);
    }, LONG_PRESS_MS);
    longPress = { timer, pointerId, x: clientX, y: clientY };
  };

  const pinchMetrics = () => {
    const [a, b] = [...touches.values()];
    if (!a || !b) return null;
    return {
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      mid: cardPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }),
    };
  };
  const startPinch = () => {
    const metrics = pinchMetrics();
    if (!metrics || isLayerLocked(state, imageAt(metrics.mid).id)) return;
    cancelLongPress();
    drag = null;
    tapStart = null;
    delete canvas.dataset.dragging;
    beginGesture(canvas);
    const layer = imageAt(metrics.mid);
    pinch = { ...metrics, layerId: layer.id, image: imageBox(layer) };
    paint();
  };

  const sampleDropper = (point: { x: number; y: number }) => {
    const ctx = canvas.getContext("2d");
    if (!ctx || canvas.width < 1 || canvas.height < 1) return;
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(point.x)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(point.y)));
    let pixel: Uint8ClampedArray;
    try {
      pixel = ctx.getImageData(x, y, 1, 1).data;
    } catch {
      showToast("이 색은 읽을 수 없습니다.");
      setDropper(false);
      return;
    }
    if ((pixel[3] ?? 0) === 0) return;
    const hex = rgbToHex(pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0);
    const texts = selectedLayers().filter(isTextLayer);
    const vectors = selectedLayers().filter((layer) => layer.kind === "shape" || layer.kind === "line" || layer.kind === "pen");
    const logos = selectedLayers().filter((layer): layer is ImageLayer => layer.kind === "image" && sourceOf(layer.src)?.kind === "logo");
    if (logos.length > 0 && logos.length === selected.size) {
      recordChange(() => {
        const changed = logos.some((layer) => layer.tint !== hex);
        for (const layer of logos) layer.tint = hex;
        return changed;
      });
      syncForm();
      setDropper(false);
      void redraw();
      return;
    }
    if (texts.length === 0 && vectors.length > 0) {
      recordChange(() => {
        let changed = false;
        for (const layer of vectors) {
          if (layer.kind === "pen") {
            const next = layer.stroke ? "stroke" : "fill";
            if (layer[next] === hex) continue;
            layer[next] = hex;
          } else if (layer.color === hex && !(layer.kind === "shape" && layer.gradient)) continue;
          else {
            layer.color = hex;
            if (layer.kind === "shape" && layer.gradient) layer.gradient = { ...layer.gradient, from: hex };
          }
          changed = true;
        }
        return changed;
      });
      syncForm();
      setDropper(false);
      void redraw();
      return;
    }
    recordChange(() => {
      if (texts.length === 0) {
        if (state.color === hex) return false;
        state.color = hex;
        return true;
      }
      let changed = false;
      for (const layer of texts) {
        if (layer.color === hex && !layer.gradient) continue;
        layer.color = hex;
        if (layer.gradient) layer.gradient = { ...layer.gradient, from: hex };
        changed = true;
      }
      return changed;
    });
    syncForm();
    setDropper(false);
    void redraw();
  };

  const syncPenAim = (raw: { x: number; y: number }, shift: boolean) => {
    const draft = penDraft;
    if (!draft) return;
    draft.cursor = raw;
    const aimAt = (anchor: { x: number; y: number }) => {
      const snapped = shiftAxisPoint(raw, anchor, shift, draft.axis);
      draft.axis = snapped.axis;
      return snapped;
    };
    if (draft.closing) {
      const first = draft.points[0];
      if (!first) return;
      const snapped = aimAt(first);
      if (Math.hypot(snapped.x - first.x, snapped.y - first.y) < 4) return;
      first.in = { x: roundOffset(snapped.x), y: roundOffset(snapped.y) };
      first.out = { x: roundOffset(first.x * 2 - snapped.x), y: roundOffset(first.y * 2 - snapped.y) };
      return;
    }
    const index = draft.dragging;
    const anchor = index === null ? undefined : draft.points[index];
    if (anchor && draft.pointerId !== null) {
      const snapped = aimAt(anchor);
      if (Math.hypot(snapped.x - anchor.x, snapped.y - anchor.y) < 4) return;
      anchor.out = { x: roundOffset(snapped.x), y: roundOffset(snapped.y) };
      anchor.in = { x: roundOffset(anchor.x * 2 - snapped.x), y: roundOffset(anchor.y * 2 - snapped.y) };
      return;
    }
    const first = draft.points[0];
    const last = draft.points[draft.points.length - 1];
    if (first && last && draft.points.length >= 2 && Math.hypot(raw.x - first.x, raw.y - first.y) <= PEN_CLOSE) {
      draft.hover = { x: first.x, y: first.y };
      return;
    }
    if (last) {
      if (!shift) {
        draft.aimFrom = null;
        draft.axis = null;
        draft.hover = raw;
        return;
      }
      const origin = draft.aimFrom;
      if (origin && Math.hypot(raw.x - origin.x, raw.y - origin.y) < 4) {
        draft.hover = { x: last.x, y: last.y };
        return;
      }
      let axis = draft.axis;
      if (!axis) {
        const dx = raw.x - (origin?.x ?? last.x);
        const dy = raw.y - (origin?.y ?? last.y);
        if (Math.hypot(dx, dy) >= 4) axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      }
      draft.axis = axis;
      if (!axis) {
        draft.hover = raw;
        return;
      }
      draft.hover = axis === "x" ? { x: raw.x, y: last.y } : { x: last.x, y: raw.y };
      return;
    }
    draft.hover = raw;
  };

  {
    canvas.tabIndex = -1;
    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
      canvas.focus({ preventScroll: true });
    });
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (state.code.trim()) return;
    const mouse = event.pointerType === "mouse";
    // Right click and macOS ctrl+click open the layer menu through contextmenu instead.
    if (mouse && (event.button !== 0 || (IS_MAC && event.ctrlKey))) return;
    window.getSelection()?.removeAllRanges();
    closeLayerMenu();
    if (editing) closeEditor(true);
    if (cropping) {
      const point = cardPoint(event);
      const { box } = cropping;
      const inside = point.x >= box.x && point.y >= box.y && point.x <= box.x + box.w && point.y <= box.y + box.h;
      if (inside) dragCrop(event, canvas, null);
      else endCrop(true);
      return;
    }
    if (penMode && event.button === 0) {
      event.preventDefault();
      const point = cardPoint(event);
      if (event.altKey && penDraft) {
        const index = penPointIndex(penDraft.points, point.x, point.y, PEN_CLOSE);
        if (index >= 0) {
          penDraft.points = restartPenAt(penDraft.points, index);
          penDraft.dragging = null;
          penDraft.axis = null;
          penDraft.aimFrom = null;
          penDraft.cursor = point;
          penDraft.hover = point;
          paint();
          return;
        }
      }
      const first = penDraft?.points[0];
      if (!event.altKey && penDraft && first && penDraft.points.length >= 2 && Math.hypot(point.x - first.x, point.y - first.y) <= PEN_CLOSE) {
        penDraft.closing = true;
        penDraft.dragging = null;
        penDraft.pointerId = event.pointerId;
        penDraft.axis = null;
        penDraft.aimFrom = null;
        penDraft.cursor = point;
        penDraft.hover = { x: first.x, y: first.y };
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          /* the pointer can already be inactive */
        }
        paint();
        return;
      }
      if (!penDraft) {
        selected.clear();
        penDraft = {
          points: [],
          hover: point,
          pointerId: null,
          dragging: null,
          closing: false,
          axis: null,
          cursor: point,
          aimFrom: null,
        };
      }
      const prev = penDraft.points[penDraft.points.length - 1];
      let placed = point;
      if (prev) {
        if (!penDraft.axis) penDraft.aimFrom = null;
        const snapped = shiftAxisPoint(point, prev, event.shiftKey, penDraft.axis);
        penDraft.axis = snapped.axis;
        placed = snapped;
        penDraft.aimFrom = null;
      }
      penDraft.cursor = point;
      penDraft.points.push({ x: roundOffset(placed.x), y: roundOffset(placed.y), in: null, out: null });
      penDraft.dragging = penDraft.points.length - 1;
      penDraft.pointerId = event.pointerId;
      penDraft.hover = { x: placed.x, y: placed.y };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
      paint();
      return;
    }
    if (event.pointerType === "touch") {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be inactive */
      }
      if (touches.size === 2 && hasImage()) {
        startPinch();
        return;
      }
      if (touches.size > 1) return;
      startLongPress(event);
    }
    const point = cardPoint(event);
    const hit = hitAt(point.x, point.y);
    if (penEdit && hit?.id === penEdit.id) {
      paint();
      return;
    }
    if (penEdit) commitPenEdit();
    backgroundOn = false;
    const members = hit ? groupedIds(state, hit.id) : [];
    const membersOn = members.length > 0 && members.every((id) => selected.has(id));
    let shiftRelease: string[] | null = null;
    if (!mouse) {
      selected.clear();
      for (const id of members) selected.add(id);
    } else if (event.shiftKey && hit) {
      if (membersOn) shiftRelease = members;
      else {
        for (const id of members) selected.add(id);
        tapStart = null;
        sweep = { pointerId: event.pointerId };
        event.preventDefault();
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          /* the pointer can already be inactive */
        }
        paint();
        return;
      }
    } else if (!hit) {
      if (!event.shiftKey) selected.clear();
    } else if (!membersOn) {
      selected.clear();
      for (const id of members) selected.add(id);
    }
    const lockedHit = Boolean(mouse && hit && !event.shiftKey && isLayerLocked(state, hit.id));
    if (lockedHit) {
      selected.clear();
      for (const id of members) selected.add(id);
    }
    if (!hit || lockedHit || (mouse && !selected.has(hit.id))) {
      tapStart = null;
      if (mouse && (!hit || lockedHit)) {
        marquee = {
          x: point.x,
          y: point.y,
          x2: point.x,
          y2: point.y,
          sx: event.clientX,
          sy: event.clientY,
          pointerId: event.pointerId,
          base: new Set(selected),
          moved: false,
          fresh: lockedHit,
        };
        canvas.dataset.selecting = "true";
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          /* the pointer can already be inactive */
        }
      }
      paint();
      return;
    }
    tapStart = { x: event.clientX, y: event.clientY, moved: false, shift: event.shiftKey };
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer can already be inactive */
    }
    beginGesture(canvas);
    const frozen = pickedLocked();
    drag = {
      id: hit.id,
      origin: point,
      start: positionsOf(selected),
      pointerId: event.pointerId,
      copy: mouse && event.altKey && !frozen,
      duplicated: false,
      axis: null,
      shiftRelease,
      frozen,
    };
    if (!frozen) canvas.dataset.dragging = "true";
    if (drag.copy) canvas.dataset.copy = "true";
    else delete canvas.dataset.copy;
    paint();
  });
  canvas.addEventListener("dragstart", (event) => {
    event.preventDefault();
  });
  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (state.code.trim() || cropping) return;
    cancelLongPress();
    if (editing) closeEditor(true);
    openLayerMenu(event.clientX, event.clientY);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (
      longPress?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - longPress.x, event.clientY - longPress.y) > 8
    ) {
      cancelLongPress();
    }
    if (pinch) {
      const metrics = touches.has(event.pointerId) ? pinchMetrics() : null;
      const layer = layerById(pinch.layerId);
      if (!metrics || layer?.kind !== "image") return;
      const factor = metrics.distance / Math.max(1, pinch.distance);
      const scaled = scaleImageAround(pinch.image, pinch.image.width * factor, pinch.mid.x, pinch.mid.y);
      applyImage(layer, {
        x: scaled.x + metrics.mid.x - pinch.mid.x,
        y: scaled.y + metrics.mid.y - pinch.mid.y,
        width: scaled.width,
      });
      paint();
      return;
    }
    if (tapStart && Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > 6) tapStart.moved = true;
    const point = cardPoint(event);
    lastPointer = point;
    if (penMode && penDraft) {
      if (penDraft.pointerId !== null && penDraft.pointerId !== event.pointerId) return;
      syncPenAim(point, event.shiftKey);
      paint();
      return;
    }
    if (sweep && sweep.pointerId === event.pointerId) {
      const over = hitAt(point.x, point.y);
      if (over && !selected.has(over.id) && !isLayerLocked(state, over.id)) {
        for (const id of groupedIds(state, over.id)) selected.add(id);
        paint();
      }
      return;
    }
    if (marquee && marquee.pointerId === event.pointerId) {
      const moved = Math.hypot(event.clientX - marquee.sx, event.clientY - marquee.sy) > 4;
      marquee.x2 = point.x;
      marquee.y2 = point.y;
      marquee.moved = marquee.moved || moved;
      const next = new Set(marquee.moved && marquee.fresh ? [] : marquee.base);
      if (marquee.moved) {
        const rect = selectRect(marquee.x, marquee.y, marquee.x2, marquee.y2);
        backgroundOn = state.background != null && coversCard(rect);
        for (const box of hits) {
          if (!rectsOverlap(rect, box) || isLayerLocked(state, box.id)) continue;
          for (const id of groupedIds(state, box.id)) next.add(id);
        }
      }
      const same = next.size === selected.size && [...next].every((id) => selected.has(id));
      if (!same) {
        selected.clear();
        for (const id of next) selected.add(id);
      }
      paint();
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) {
      const found = hitAt(point.x, point.y);
      const hover = found && !isLayerLocked(state, found.id) ? found : null;
      canvas.dataset.hover = hover ? "true" : "false";
      if (event.altKey && hover) canvas.dataset.copy = "true";
      else delete canvas.dataset.copy;
      return;
    }
    if (drag.frozen) return;
    if (!drag.duplicated) {
      if (event.altKey) drag.copy = true;
      else if (!tapStart?.moved) drag.copy = false;
      if (drag.copy && !tapStart?.moved) {
        canvas.dataset.copy = "true";
        return;
      }
      if (drag.copy) forkDragCopy();
    }
    if (drag.copy || drag.duplicated) canvas.dataset.copy = "true";
    else delete canvas.dataset.copy;
    const locked = dragDelta(point, event.shiftKey);
    moveGroup(drag.start, locked.dx, locked.dy);
    paint();
  });
  canvas.addEventListener("pointerleave", () => {
    lastPointer = null;
  });
  const endDrag = (event: PointerEvent) => {
    touches.delete(event.pointerId);
    if (longPress?.pointerId === event.pointerId) cancelLongPress();
    if (pinch) {
      if (touches.size < 2) {
        pinch = null;
        finishGesture(canvas);
        void redraw();
      }
      return;
    }
    if (penDraft && penDraft.pointerId === event.pointerId) {
      const closing = penDraft.closing && event.type === "pointerup";
      const raw = penDraft.cursor;
      penDraft.dragging = null;
      penDraft.pointerId = null;
      penDraft.closing = false;
      penDraft.axis = null;
      penDraft.cursor = raw;
      penDraft.aimFrom = raw;
      if (closing) {
        commitPen(true);
        return;
      }
      const last = penDraft.points[penDraft.points.length - 1];
      const first = penDraft.points[0];
      if (raw && first && penDraft.points.length >= 2 && Math.hypot(raw.x - first.x, raw.y - first.y) <= PEN_CLOSE) {
        penDraft.hover = { x: first.x, y: first.y };
      } else if (last) penDraft.hover = { x: last.x, y: last.y };
      paint();
      return;
    }
    if (sweep && sweep.pointerId === event.pointerId) {
      sweep = null;
      paint();
      return;
    }
    if (marquee && marquee.pointerId === event.pointerId) {
      const click = !marquee.moved;
      marquee = null;
      delete canvas.dataset.selecting;
      if (click && !state.code.trim() && state.background && selected.size === 0) backgroundOn = true;
      paint();
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) return;
    const id = drag.id;
    const shiftRelease = drag.shiftRelease;
    drag = null;
    delete canvas.dataset.dragging;
    delete canvas.dataset.copy;
    finishGesture(canvas);
    if (event.type === "pointerup" && tapStart && !tapStart.moved) {
      if (tapStart.shift && shiftRelease) {
        for (const member of shiftRelease) selected.delete(member);
      } else if (!tapStart.shift) {
        const keep = groupedIds(state, id);
        const same = selected.size === keep.length && keep.every((member) => selected.has(member));
        if (!same) {
          selected.clear();
          for (const member of keep) selected.add(member);
        }
      }
      if (!tapStart.shift) registerTap(id, event);
    }
    tapStart = null;
    paint();
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  const wheelOwner = new EventTarget();
  let wheelTimer = 0;
  canvas.addEventListener(
    "wheel",
    (event) => {
      // Trackpad pinch arrives as a ctrl+wheel event in Chromium and Firefox; off the Mac, ctrl+wheel zooms the preview.
      if (!IS_MAC || !event.ctrlKey || state.code.trim() || cropping || !hasImage()) return;
      event.preventDefault();
      const point = cardPoint(event);
      const layer = imageAt(point);
      if (isLayerLocked(state, layer.id)) return;
      beginGesture(wheelOwner);
      applyImage(layer, scaleImageAround(imageBox(layer), layer.width * Math.exp(-event.deltaY * 0.01), point.x, point.y));
      paint();
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        finishGesture(wheelOwner);
        void redraw();
      }, 250);
    },
    { passive: false },
  );

  stage.addEventListener(
    "wheel",
    (event) => {
      if (!(IS_MAC ? event.metaKey : event.ctrlKey)) return;
      event.preventDefault();
      const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
      previewZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, previewZoom * Math.exp(-delta * 0.002)));
      updateScale();
    },
    { passive: false },
  );

  type SafariGesture = Event & { scale: number; clientX: number; clientY: number };
  const safariOwner = new EventTarget();
  let safariPinch: { layerId: string; image: ImageBox; anchor: Point } | null = null;
  canvas.addEventListener("gesturestart", (event) => {
    event.preventDefault();
    if (pinch || state.code.trim() || cropping || !hasImage()) return;
    const anchor = cardPoint(event as SafariGesture);
    const layer = imageAt(anchor);
    if (isLayerLocked(state, layer.id)) return;
    beginGesture(safariOwner);
    safariPinch = { layerId: layer.id, image: imageBox(layer), anchor };
  });
  canvas.addEventListener("gesturechange", (event) => {
    event.preventDefault();
    if (!safariPinch || pinch) return;
    const { layerId, image, anchor } = safariPinch;
    const layer = layerById(layerId);
    if (layer?.kind !== "image") return;
    applyImage(layer, scaleImageAround(image, image.width * (event as SafariGesture).scale, anchor.x, anchor.y));
    paint();
  });
  canvas.addEventListener("gestureend", (event) => {
    event.preventDefault();
    if (!safariPinch) return;
    safariPinch = null;
    finishGesture(safariOwner);
    void redraw();
  });

  stage.addEventListener("pointerdown", (event) => {
    if (event.target === canvas || selected.size === 0) return;
    if (event.target instanceof Element && event.target.closest(".studio__handle")) return;
    selected.clear();
    paint();
  });

  const insertImage = async (src: string, at: Point, placement: "frame" | "native" = "frame", play?: MediaPlay) => {
    const url = srcUrl(src);
    const video = sourceOf(src)?.kind === "video" || isVideoSrc(src);
    const image = url ? (video ? await captureVideoPoster(url) : await loadImage(url).catch(() => null)) : null;
    const aspect = image && image.naturalWidth > 0 ? image.naturalHeight / image.naturalWidth : 1;
    if (editing) closeEditor(true);
    if (cropping) endCrop(true);
    const kind = sourceOf(src)?.kind;
    const wanted =
      placement === "native" && image
        ? image.naturalWidth
        : kind === "speaker"
          ? state.cardHeight / 2 / aspect
          : kind === "logo"
            ? Math.min(state.cardWidth / 4, (state.cardHeight * 0.8) / aspect)
            : state.cardWidth / 2;
    const radius = kind === "speaker" || kind === "logo" ? 0 : IMAGE_RADIUS_DEFAULT;
    commitLayers(() => {
      const width = clampImageWidth(wanted);
      const layer: ImageLayer = { id: newLayerId(), kind: "image", src, x: 0, y: 0, width, radius, crop: null, ...(play ? { play } : {}) };
      Object.assign(layer, clampLayerPosition(layer, at.x - width / 2, at.y - (width * aspect) / 2));
      state.layers.push(layer);
      selected.clear();
      selected.add(layer.id);
    });
  };
  const dragsTheme = (event: DragEvent) => !state.code.trim() && !!event.dataTransfer?.types.includes(THEME_DRAG);
  const dragsFile = (event: DragEvent) =>
    !!config.pageId &&
    !state.code.trim() &&
    !!event.dataTransfer?.types.includes("Files") &&
    !event.dataTransfer.types.includes(THEME_DRAG);
  stage.addEventListener("dragover", (event) => {
    if (!dragsTheme(event) && !dragsFile(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    stage.dataset.dropping = "true";
  });
  stage.addEventListener("dragleave", (event) => {
    if (!(event.relatedTarget instanceof Node && stage.contains(event.relatedTarget))) delete stage.dataset.dropping;
  });
  stage.addEventListener("drop", (event) => {
    delete stage.dataset.dropping;
    if (dragsFile(event)) {
      const files = [...(event.dataTransfer?.files ?? [])].filter(isPageMedia);
      const pageId = config.pageId;
      if (!files.length || !pageId) return;
      event.preventDefault();
      const at = cardPoint(event);
      void (async () => {
        const saved = await uploadPageFiles(config.project ?? "", pageId, files);
        if (saved.length < files.length) showToast("파일을 페이지 폴더에 넣지 못했습니다.");
        let offset = 0;
        for (const item of saved) {
          await insertImage(item.src, { x: at.x + offset, y: at.y + offset }, "native");
          offset += 24;
        }
      })();
      return;
    }
    if (!dragsTheme(event)) return;
    const src = event.dataTransfer?.getData(THEME_DRAG);
    if (!src) return;
    event.preventDefault();
    void insertImage(src, cardPoint(event), "native");
  });
  themeGrid?.addEventListener("dragend", () => delete stage.dataset.dropping);

  const applyControlsWidth = (value: number) => {
    const studioWidth = studio.getBoundingClientRect().width;
    const room = CONTROLS_MIN + PREVIEW_MIN + SPLITTER_WIDTH;
    const requested = Number.isFinite(value) ? value : state.controlsWidth;
    state.controlsWidth = studioWidth >= room
      ? clampControlsWidth(requested, studioWidth)
      : Math.max(CONTROLS_MIN, Math.round(requested));
    studio.style.setProperty("--studio-controls-width", `${state.controlsWidth}px`);
    splitter.setAttribute("aria-valuenow", String(state.controlsWidth));
    splitter.setAttribute(
      "aria-valuemax",
      String(studioWidth >= room ? Math.max(CONTROLS_MIN, Math.round(studioWidth) - PREVIEW_MIN - SPLITTER_WIDTH) : state.controlsWidth),
    );
    updateScale();
  };
  applyControlsWidth(state.controlsWidth);

  const deviceBox = root.querySelector<HTMLElement>("#studio-device");
  const deviceThumb = root.querySelector<HTMLElement>("#studio-device-thumb");
  const deviceFrame = deviceBox?.parentElement;
  const placeDeviceThumb =
    deviceBox && deviceThumb && deviceFrame ? overlayScrollbar(deviceBox, deviceThumb, deviceFrame) : null;
  // The editor is always the desktop frame; a breakpoint change still refits the panel and the scrollbar.
  const syncDevice = () => {
    if (!deviceBox) return;
    applyControlsWidth(state.controlsWidth);
    placeDeviceThumb?.();
  };
  syncDevice();
  stopDeviceWatch?.();
  const deviceQueries = [window.matchMedia(TABLET_QUERY), window.matchMedia(DESKTOP_QUERY)];
  for (const query of deviceQueries) query.addEventListener("change", syncDevice);
  stopDeviceWatch = () => {
    for (const query of deviceQueries) query.removeEventListener("change", syncDevice);
  };

  stopHistoryShortcut?.();
  const historyShortcut = (event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || exporting) return;
    // event.code keeps the shortcut working when a Korean IME turns Z/Y into "ㅋ"/"ㅛ".
    const redo = (event.code === "KeyZ" && event.shiftKey) || (event.code === "KeyY" && event.ctrlKey && !event.shiftKey);
    const undo = event.code === "KeyZ" && !event.shiftKey;
    if (!undo && !redo) return;
    const button = redo ? redoButton : undoButton;
    if (!button.isConnected || button.disabled) return;
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.matches("textarea, input:not([type=range], [type=color], [type=radio], [type=checkbox], [type=button])"));
    if (typing) return;
    event.preventDefault();
    button.click();
  };
  document.addEventListener("keydown", historyShortcut);
  stopHistoryShortcut = () => document.removeEventListener("keydown", historyShortcut);

  stopStudioKeys?.();
  const nudgeOwner = new EventTarget();
  let nudgeTimer = 0;
  const arrows: Record<string, Point> = {
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
  };
  let spaceHeld = false;
  let spacePan: { pointerId: number; x: number; y: number; left: number; top: number } | null = null;
  const textTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("textarea, input, select"));
  const endSpacePan = () => {
    spaceHeld = false;
    spacePan = null;
    delete stage.dataset.pan;
  };
  stage.addEventListener("pointerdown", (event) => {
    if (!spaceHeld || event.button !== 0 || document.documentElement.classList.contains("is-presenting")) return;
    event.preventDefault();
    event.stopPropagation();
    cancelLongPress();
    spacePan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    stage.dataset.pan = "dragging";
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer can already be inactive */
    }
  }, true);
  const moveSpacePan = (event: PointerEvent) => {
    if (!spacePan || event.pointerId !== spacePan.pointerId) return;
    stage.scrollLeft = spacePan.left - (event.clientX - spacePan.x);
    stage.scrollTop = spacePan.top - (event.clientY - spacePan.y);
  };
  const upSpacePan = (event: PointerEvent) => {
    if (!spacePan || event.pointerId !== spacePan.pointerId) return;
    spacePan = null;
    if (spaceHeld) stage.dataset.pan = "ready";
    else delete stage.dataset.pan;
  };
  stage.addEventListener("pointermove", moveSpacePan);
  stage.addEventListener("pointerup", upSpacePan);
  stage.addEventListener("pointercancel", upSpacePan);
  const onSpaceUp = (event: KeyboardEvent) => {
    if (event.code === "Space") endSpacePan();
  };
  const studioKeys = (event: KeyboardEvent) => {
    if (!canvas.isConnected || exporting) return;
    if (event.code === "Space") {
      if (document.documentElement.classList.contains("is-presenting") || editing || state.code.trim() || textTarget(event.target)) return;
      event.preventDefault();
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      spaceHeld = true;
      if (!spacePan) stage.dataset.pan = "ready";
      return;
    }
    const mod = (event.metaKey || event.ctrlKey) && !event.altKey;
    // event.code keeps +/- and C/V working under a Korean IME and covers the numpad keys.
    const zoom =
      !mod ? null
      : event.code === "Equal" || event.code === "NumpadAdd" ? zoomIn
      : event.code === "Minus" || event.code === "NumpadSubtract" ? zoomOut
      : null;
    if (zoom) {
      event.preventDefault();
      zoom.click();
      return;
    }
    const target = event.target;
    const onCard = target === document.body || (target instanceof Node && stage.contains(target));
    if (editing || state.code.trim()) return;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.matches("textarea, input:not([type=range], [type=color], [type=radio], [type=checkbox], [type=button], [type=file])"));
    if (event.key === "Escape" && !mod && !event.altKey && !typing) {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.closest(".studio__draw")) focused.blur();
    }
    if (penEdit && !mod && !event.altKey && !typing && (event.key === "Enter" || event.key === "Escape")) {
      event.preventDefault();
      if (event.key === "Enter") commitPenEdit();
      else cancelPenEdit();
      return;
    }
    if (penMode && !mod && !event.altKey && !typing && (event.key === "Enter" || event.key === "Escape")) {
      event.preventDefault();
      if (event.key === "Enter") commitPen(false);
      else {
        penDraft = null;
        penMode = false;
        syncPenMode();
        paint();
      }
      return;
    }
    if (penDraft && !mod && !typing && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      penDraft.points.pop();
      penDraft.axis = null;
      penDraft.aimFrom = null;
      if (penDraft.points.length === 0) penDraft = null;
      else if (penDraft.cursor) syncPenAim(penDraft.cursor, event.shiftKey);
      paint();
      return;
    }
    if (dropper && event.key === "Escape" && !mod && !event.altKey) {
      event.preventDefault();
      setDropper(false);
      return;
    }
    if (imageAdjustOpen && event.key === "Escape" && !mod && !event.altKey && !typing) {
      event.preventDefault();
      imageAdjustOpen = false;
      syncForm();
      paint();
      return;
    }
    if (!mod && !event.altKey && !event.shiftKey && !cropping && !typing && event.code === "KeyI") {
      event.preventDefault();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.closest(".studio__preset")) focused.blur();
      setDropper(!dropper);
      return;
    }
    // Backspace is the Delete key on Mac keyboards.
    if (!mod && !cropping && !typing && (event.key === "Delete" || event.key === "Backspace") && (selected.size > 0 || backgroundOn)) {
      event.preventDefault();
      const picked = selectedLayers();
      if (picked.length > 0 && !canDelete(picked)) showToast("잠긴 객체는 삭제할 수 없습니다.");
      else deleteLayers();
      return;
    }
    if (mod && !cropping) {
      if (typing || window.getSelection()?.toString()) return;
      if (event.code === "KeyG") {
        event.preventDefault();
        if (event.shiftKey) ungroupSelection();
        else groupSelection();
        return;
      }
      if (event.code === "KeyL" && event.shiftKey) {
        event.preventDefault();
        if (canLockLayers(state, [...selected])) lockSelection();
        else unlockSelection();
        return;
      }
      if (event.code === "KeyC" && selected.size > 0) {
        event.preventDefault();
        copyLayers();
      }
      return;
    }
    // Instagram speaker cards follow the left and right keys when nothing is selected.
    // A selection still nudges, and fields that already use the arrows keep them.
    if (!onCard) return;
    if (cropping) {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      endCrop(event.key === "Enter");
      return;
    }
    if (mod) return;
    const arrow = arrows[event.key];
    if (!arrow || event.altKey || selected.size === 0) return;
    event.preventDefault();
    if (pickedLocked()) return;
    const step = event.shiftKey ? NUDGE_SHIFT_STEP : NUDGE_STEP;
    beginGesture(nudgeOwner);
    moveGroup(positionsOf(selected), arrow.x * step, arrow.y * step);
    // The pending nudge is committed by the undo click itself, so undo must be clickable right away.
    undoButton.disabled = false;
    paint();
    window.clearTimeout(nudgeTimer);
    nudgeTimer = window.setTimeout(() => {
      finishGesture(nudgeOwner);
      void redraw();
    }, 400);
  };
  const onDropperPointer = (event: PointerEvent) => {
    if (!dropper || event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) {
      setDropper(false);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    closeLayerMenu();
    if (editing) closeEditor(true);
    sampleDropper(cardPoint(event));
  };
  const onDrawShift = (event: KeyboardEvent) => {
    if (event.key === "Alt" && !event.repeat && drag) {
      if (event.type === "keydown") {
        drag.copy = true;
        canvas.dataset.copy = "true";
        if (tapStart?.moved && lastPointer && !drag.duplicated) {
          forkDragCopy();
          const locked = dragDelta(lastPointer, event.shiftKey);
          moveGroup(drag.start, locked.dx, locked.dy);
          paint();
        }
      } else if (!drag.duplicated) {
        drag.copy = false;
        delete canvas.dataset.copy;
      }
      return;
    }
    if (event.key !== "Shift" || event.repeat) return;
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.matches("textarea, input:not([type=range], [type=color], [type=radio], [type=checkbox], [type=button], [type=file])"));
    if (typing) return;
    const shift = event.type === "keydown";
    if (lineAim) applyLineAim(shift);
    if (penDraft?.cursor) syncPenAim(penDraft.cursor, shift);
    if (lineAim || penDraft?.cursor) paint();
  };
  document.addEventListener("keydown", studioKeys);
  document.addEventListener("keyup", onSpaceUp);
  document.addEventListener("keydown", onDrawShift);
  document.addEventListener("keyup", onDrawShift);
  window.addEventListener("blur", endSpacePan);
  document.addEventListener("pointerdown", onDropperPointer, true);
  let pasteShift = 0;
  let pasteAnchor = "";
  /** Under the pointer (or the card's middle); each paste in the same place moves 24px further. */
  const nextPastePoint = (): Point => {
    const anchor = lastPointer ? `${Math.round(lastPointer.x)}:${Math.round(lastPointer.y)}` : "center";
    if (anchor !== pasteAnchor) {
      pasteAnchor = anchor;
      pasteShift = 0;
    }
    const base = lastPointer ?? { x: state.cardWidth / 2, y: state.cardHeight / 2 };
    const at = { x: base.x + pasteShift, y: base.y + pasteShift };
    pasteShift = (pasteShift + 24) % 240;
    return at;
  };
  const placePastedMedia = async (files: File[]) => {
    const named = files.flatMap((file, index) => {
      const next = namedPasteFile(file, index);
      return next ? [next] : [];
    });
    if (named.length === 0) {
      showToast("이 형식의 그림은 붙여 넣을 수 없습니다.");
      return;
    }
    const at = nextPastePoint();
    const pageId = config.pageId;
    const media = named.filter(isPageMedia);
    if (!pageId || media.length === 0) {
      showToast("이 형식의 그림은 붙여 넣을 수 없습니다.");
      return;
    }
    const saved = await uploadPageFiles(config.project ?? "", pageId, media);
    if (saved.length < media.length) showToast("파일을 페이지 폴더에 넣지 못했습니다.");
    let offset = 0;
    for (const item of saved) {
      await insertImage(item.src, { x: at.x + offset, y: at.y + offset }, "native");
      offset += 24;
    }
  };
  /**
   * The video or GIF copied in Motions, at its own size. On localhost it goes into the page folder, a video with its
   * poster beside it (<name>.poster.png, the still that PDF, PPTX, and thumbnails show); on the deployed site it is
   * kept in this browser.
   */
  const pasteMotion = async () => {
    const clip = getMotionClip();
    if (!clip) return;
    const at = nextPastePoint();
    const name = motionFileName(clip.presetId, new Date(), clip.ext);
    const noun = clip.ext === "gif" ? "모션 GIF를" : "모션 영상을";
    let src: string | null = null;
    if (presentationProjectEnabled()) {
      const pageId = config.pageId;
      const project = config.project ?? "";
      const [saved] = pageId ? await uploadPageFiles(project, pageId, [new File([clip.blob], name, { type: clip.type })]) : [];
      if (saved && pageId) {
        if (clip.poster) await uploadPageFiles(project, pageId, [new File([clip.poster], posterNameFor(saved.name), { type: "image/png" })]);
        src = saved.src;
      }
    } else {
      src = await addMotionUpload(clip.blob, name, clip.poster);
    }
    if (!src) {
      showToast(`${noun} 붙여 넣지 못했습니다.`);
      return;
    }
    await insertImage(src, at, "native", clip.loop ? undefined : "once");
    showToast(`${noun} 붙여 넣었습니다.`);
  };
  const onPaste = (event: ClipboardEvent) => {
    if (!canvas.isConnected || exporting) return;
    if (document.documentElement.classList.contains("is-presenting")) return;
    const target = event.target;
    if (textTarget(target) || editing) return;
    if (target instanceof Element && target.closest(".confirm-backdrop")) return;
    const files = clipboardFiles(event.clipboardData);
    // Picking a page in the rail leaves the focus there. ⌘V then still pastes copied objects or a Motions clip into the
    // open page; pages copied in the rail (their keydown handler pastes them) and system files stay the rail's.
    if (target instanceof Element && target.closest(".deck__rail") && (files.length > 0 || clipKind === "page")) return;
    if (files.length > 0 && !state.code.trim()) {
      event.preventDefault();
      void placePastedMedia(files);
      return;
    }
    if (window.getSelection()?.toString()) return;
    if (clipKind === "motion") {
      if (!getMotionClip() || state.code.trim()) return;
      event.preventDefault();
      void pasteMotion();
      return;
    }
    if (layerClipboard.length > 0 && clipKind !== "page") {
      event.preventDefault();
      pasteLayers(lastPointer);
    }
  };
  document.addEventListener("paste", onPaste);
  stopStudioKeys = () => {
    document.removeEventListener("keydown", studioKeys);
    document.removeEventListener("keyup", onSpaceUp);
    document.removeEventListener("keydown", onDrawShift);
    document.removeEventListener("keyup", onDrawShift);
    window.removeEventListener("blur", endSpacePan);
    document.removeEventListener("pointerdown", onDropperPointer, true);
    document.removeEventListener("paste", onPaste);
    endSpacePan();
  };

  const panelToggle = root.querySelector<HTMLButtonElement>("#studio-panel-toggle");
  const syncPanelToggle = (open: boolean) => {
    if (!panelToggle) return;
    studio.dataset.controls = open ? "open" : "closed";
    panelToggle.setAttribute("aria-expanded", open ? "true" : "false");
    const label = open ? "컨트롤 패널 접기" : "컨트롤 패널 펼치기";
    panelToggle.setAttribute("aria-label", label);
    panelToggle.title = label;
    try {
      localStorage.setItem(PRESENTATION_CONTROLS_KEY, open ? "open" : "closed");
    } catch {
      /* The panel still toggles for this view. */
    }
    applyControlsWidth(state.controlsWidth);
  };
  panelToggle?.addEventListener("click", () => {
    syncPanelToggle(studio.dataset.controls === "closed");
  });

  splitter.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Element && event.target.closest("#studio-panel-toggle")) return;
    if (studio.getBoundingClientRect().width < 768) return;
    try {
      splitter.setPointerCapture(event.pointerId);
    } catch {
      /* the pointer can already be inactive */
    }
    const originX = event.clientX;
    const originWidth = state.controlsWidth;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      applyControlsWidth(originWidth + ev.clientX - originX);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== event.pointerId) return;
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", end);
      splitter.removeEventListener("pointercancel", end);
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", end);
    splitter.addEventListener("pointercancel", end);
  });
  splitter.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.shiftKey ? 48 : 16;
    applyControlsWidth(state.controlsWidth + (event.key === "ArrowRight" ? step : -step));
  });

  root.querySelector("#studio-controls")?.addEventListener("submit", (event) => {
    event.preventDefault();
  });

  previewObserver?.disconnect();
  previewObserver = new ResizeObserver(() => updateScale());
  previewObserver.observe(stage);
  stopPresentFit?.();
  const fitPresent = () => {
    if (stage.isConnected) updateScale();
  };
  document.addEventListener(PRESENT_LAYOUT_EVENT, fitPresent);
  stopPresentFit = () => document.removeEventListener(PRESENT_LAYOUT_EVENT, fitPresent);


  void redraw();
}
