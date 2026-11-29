/**
 * One HTML file that plays the deck as a presentation. Slides are SVG with live, selectable text;
 * background videos play behind them and video layers in place, with sound. Fonts, pictures, and videos are embedded, so the file works offline.
 */

import blurSource from "../../presentation/progressive-blur.js?raw";
import { findMotionPreset } from "../motions/index.ts";
import { motionDeckScript, type DeckMotion } from "../motions/code-export.ts";
import { faceCovers, loadFace, subsetTrueType, type LoadedFace } from "./font-files.ts";
import type { SceneColor, SceneFill, SceneItem, SceneMotion, SceneVideo, SlideScene } from "./slides-pptx.ts";

const num = (value: number) => String(Math.round(value * 100) / 100);
const paint = (color: SceneColor) => `#${color.hex}`;
const escapeXml = (value: string) =>
  value.replace(/[&<>"]/g, (char) => (char === "&" ? "&amp;" : char === "<" ? "&lt;" : char === ">" ? "&gt;" : "&quot;"));

/** base64 in pieces, so large videos never become one string while the file is built. */
function base64Parts(bytes: Uint8Array): string[] {
  const parts: string[] = [];
  const step = 0x8000 * 3;
  for (let at = 0; at < bytes.length; at += step) {
    const chunk = bytes.subarray(at, at + step);
    let binary = "";
    for (let index = 0; index < chunk.length; index += 0x8000) binary += String.fromCharCode(...chunk.subarray(index, index + 0x8000));
    parts.push(btoa(binary));
  }
  return parts;
}

const dataUrl = (type: string, bytes: Uint8Array) => `data:${type};base64,${base64Parts(bytes).join("")}`;
const family = (face: LoadedFace) => `ax-${face.label}`;

function enterMark(item: SceneItem, kind: "text" | "object"): string {
  if (item.enter !== "once" && item.enter !== "loop") return "";
  const group = item.enterGroup ? ` data-enter-group="${escapeXml(item.enterGroup)}"` : "";
  const name = kind === "text" ? "data-enter-text" : "data-enter-object";
  return ` ${name}="" data-enter-mode="${item.enter}"${group}`;
}

function enterTextHtml(item: Extract<SceneItem, { kind: "text" }>, primary: string, fallback: string): string {
  const lines = item.lines.map((line) => escapeXml(line)).join("<br>");
  const fade = item.color.alpha < 1 ? ` style="opacity:${num(item.color.alpha)}"` : "";
  const style = [
    "white-space:pre",
    `font-family:&quot;${escapeXml(primary)}&quot;,&quot;${escapeXml(fallback)}&quot;`,
    `font-size:${num(item.size)}px`,
    `line-height:${num(item.lineHeight)}px`,
    `text-align:${item.align}`,
    `color:${paint(item.color)}`,
    item.italic ? "font-style:italic" : "",
    item.underline ? "text-decoration:underline" : "",
  ]
    .filter(Boolean)
    .join(";");
  return `<div style="position:absolute;left:${num(item.x)}px;top:${num(item.y)}px;width:${num(item.w)}px"${fade}><div${enterMark(item, "text")} style="${style}">${lines}</div></div>`;
}

function fillAttrs(fill: SceneFill | null, defs: string[], id: string, box: { x: number; y: number; w: number; h: number }): string {
  if (!fill) return ' fill="none"';
  if (fill.kind === "solid") return ` fill="${paint(fill.color)}"${fill.color.alpha < 1 ? ` fill-opacity="${num(fill.color.alpha)}"` : ""}`;
  const rad = (fill.angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const half = (Math.abs(dx) * box.w + Math.abs(dy) * box.h) / 2;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const stop = (offset: number, color: SceneColor) =>
    `<stop offset="${offset}" stop-color="${paint(color)}"${color.alpha < 1 ? ` stop-opacity="${num(color.alpha)}"` : ""}/>`;
  defs.push(
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - dx * half)}" y1="${num(cy - dy * half)}" x2="${num(cx + dx * half)}" y2="${num(cy + dy * half)}">${stop(0, fill.from)}${stop(1, fill.to)}</linearGradient>`,
  );
  return ` fill="url(#${id})"`;
}

function shapeSvg(item: Extract<SceneItem, { kind: "shape" }>, defs: string[], id: string): string {
  const { x, y, w, h, geometry } = item;
  const stroke = item.stroke
    ? ` stroke="${paint(item.stroke.color)}" stroke-width="${num(item.stroke.width)}" stroke-linejoin="round" stroke-linecap="round"${item.stroke.color.alpha < 1 ? ` stroke-opacity="${num(item.stroke.color.alpha)}"` : ""}`
    : "";
  const attrs = `${fillAttrs(item.fill, defs, id, item)}${stroke}`;
  if (geometry.type === "ellipse") return `<ellipse cx="${num(x + w / 2)}" cy="${num(y + h / 2)}" rx="${num(w / 2)}" ry="${num(h / 2)}"${attrs}/>`;
  if (geometry.type === "rect") {
    const r = Math.max(0, Math.min(geometry.radius, w / 2, h / 2));
    return `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"${r > 0 ? ` rx="${num(r)}"` : ""}${attrs}/>`;
  }
  const d = geometry.commands
    .map((cmd) => {
      if (cmd.op === "Z") return "Z";
      if (cmd.op === "Q") return `Q${num(cmd.cx)} ${num(cmd.cy)} ${num(cmd.x)} ${num(cmd.y)}`;
      if (cmd.op === "C") return `C${num(cmd.c1x)} ${num(cmd.c1y)} ${num(cmd.c2x)} ${num(cmd.c2y)} ${num(cmd.x)} ${num(cmd.y)}`;
      return `${cmd.op}${num(cmd.x)} ${num(cmd.y)}`;
    })
    .join("");
  return `<path d="${d}"${attrs}/>`;
}

/** A video layer in card pixels, inside a stage the player scales to the slide like the entrance text. */
/** Where a video or gif plays: its whole frame, cut to the box it shows, with its corners and opacity. */
function mediaStyle(video: SceneVideo): string {
  const { box, full } = video;
  const inset = [box.y - full.y, full.x + full.w - box.x - box.w, full.y + full.h - box.y - box.h, box.x - full.x].map((side) => `${num(Math.max(0, side))}px`);
  return [
    `left:${num(full.x)}px`,
    `top:${num(full.y)}px`,
    `width:${num(full.w)}px`,
    `height:${num(full.h)}px`,
    `clip-path:inset(${inset.join(" ")} round ${num(video.radius)}px)`,
    video.opacity < 1 ? `opacity:${num(video.opacity)}` : "",
  ]
    .filter(Boolean)
    .join(";");
}

function videoLayerHtml(video: SceneVideo, id: string, width: number, height: number, mark: string): string {
  const loop = video.play === "once" ? "" : " loop";
  return `<div class="media-stage" data-w="${width}" style="width:${width}px;height:${height}px"><div${mark}><video data-video="${id}"${loop} playsinline preload="auto" style="${mediaStyle(video)}"></video></div></div>`;
}

/** An animated gif layer: the gif itself in place, so it moves in the HTML as it does in the editor. */
function gifLayerHtml(gif: SceneVideo, source: string, width: number, height: number, mark: string): string {
  return `<div class="media-stage" data-w="${width}" style="width:${width}px;height:${height}px"><div${mark}><img alt="" src="${source}" style="${mediaStyle(gif)}"></div></div>`;
}

/** The slide's links: a clickable box over each linked text or picture, above everything else. */
function linkLayerHtml(links: readonly { x: number; y: number; w: number; h: number; url: string }[], width: number, height: number): string {
  const anchors = links
    .map((link) => `<a href="${escapeXml(link.url)}" target="_blank" rel="noopener" aria-label="링크: ${escapeXml(link.url)}" style="left:${num(link.x)}px;top:${num(link.y)}px;width:${num(link.w)}px;height:${num(link.h)}px"></a>`)
    .join("");
  return `<div class="link-stage" data-w="${width}" style="width:${width}px;height:${height}px">${anchors}</div>`;
}

/** A layer's motion: a canvas over the motion's square, in a stage scaled like the video layers'. */
function motionLayerHtml(motion: SceneMotion, index: number, width: number, height: number): string {
  const { x, y, side } = motion.square;
  const opacity = motion.opacity < 1 ? `;opacity:${num(motion.opacity)}` : "";
  return `<div class="media-stage" data-w="${width}" style="width:${width}px;height:${height}px"><canvas data-motion="${index}" style="position:absolute;left:${num(x)}px;top:${num(y)}px;width:${num(side)}px;height:${num(side)}px${opacity}"></canvas></div>`;
}

const PLAYER_CSS = `
html, body { margin: 0; height: 100%; background: black; overflow: hidden; }
body { display: grid; place-items: center; font-family: system-ui, sans-serif; }
.deck { position: relative; width: min(100vw, calc(100vh * var(--ratio))); aspect-ratio: var(--ratio); }
.slide { position: absolute; inset: 0; overflow: hidden; visibility: hidden; }
.slide.is-current { visibility: visible; }
.slide video, .slide svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.slide video { object-fit: cover; }
.slide text { white-space: pre; }
.enter-stage { position: absolute; left: 0; top: 0; z-index: 2; transform-origin: top left; pointer-events: none; }
.media-stage { position: absolute; left: 0; top: 0; transform-origin: top left; pointer-events: none; }
.slide .media-stage video { position: absolute; inset: auto; object-fit: fill; }
.slide .media-stage img { position: absolute; display: block; max-width: none; }
.link-stage { position: absolute; left: 0; top: 0; z-index: 3; transform-origin: top left; pointer-events: none; }
.link-stage a { position: absolute; display: block; pointer-events: auto; cursor: pointer; }
.count { position: fixed; right: 16px; bottom: 12px; color: white; opacity: 0; font-size: 13px; transition: opacity 0.3s; pointer-events: none; text-shadow: 0 1px 2px black; }
body.is-moving .count { opacity: 0.7; }
body.is-moving { cursor: default; }
body:not(.is-moving) { cursor: none; }
`;

const PLAYER_JS = `
const slides = [...document.querySelectorAll(".slide")];
const count = document.querySelector(".count");
const decoded = new Map();
const videoUrl = (id) => {
  if (!decoded.has(id)) {
    const source = document.getElementById(id);
    const binary = atob(source.textContent.trim());
    const bytes = new Uint8Array(binary.length);
    for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
    decoded.set(id, URL.createObjectURL(new Blob([bytes], { type: source.dataset.type })));
    source.textContent = "";
  }
  return decoded.get(id);
};
const prepare = (slide) => {
  slide?.querySelectorAll("video[data-video]").forEach((video) => {
    if (!video.src) video.src = videoUrl(video.dataset.video);
  });
};
const hearing = new Set();
const playClip = (video) => {
  hearing.add(video);
  video.muted = false;
  video.play().catch(() => {
    if (!hearing.has(video)) return;
    video.muted = true;
    video.play().catch(() => {});
  });
};
// Unmuting outside a gesture (a lone Shift, say) makes the browser pause the clip instead.
const unlock = () => {
  if (navigator.userActivation && !navigator.userActivation.isActive) return;
  hearing.forEach((video) => {
    if (!video.paused && video.muted) video.muted = false;
  });
};
window.addEventListener("pointerdown", unlock, true);
window.addEventListener("keydown", unlock, true);
const fitStage = (stage) => {
  const slide = stage.closest(".slide");
  const width = Number(stage.dataset.w) || 1;
  const fit = Math.max(slide?.clientWidth || 0, 1) / width;
  stage.style.transform = "scale(" + fit + ")";
  return fit;
};
const playBlur = (slide) => {
  if (!slide || typeof ProgressiveBlur === "undefined") return;
  const stage = slide.querySelector(".enter-stage");
  const fit = stage ? fitStage(stage) : 1;
  const writing = { blur: ProgressiveBlur.WRITE.blur / fit, rise: ProgressiveBlur.WRITE.rise / fit, autoplay: true };
  const together = Object.assign({}, writing, { delay: 0, step: 0 });
  const token = String(Number(slide.dataset.enterRun || 0) + 1);
  slide.dataset.enterRun = token;
  // Each visit plays the entrance again, as presentation mode does. A pass left running from the last visit stops first.
  (slide.enterPlays || []).forEach((play) => play.pause());
  slide.enterPlays = [];
  const nodes = [...slide.querySelectorAll("[data-enter-text], [data-enter-object]")];
  const grouped = new Map();
  const solos = [];
  nodes.forEach((el) => {
    const group = el.getAttribute("data-enter-group");
    if (!group) solos.push(el);
    else {
      const list = grouped.get(group) || [];
      list.push(el);
      grouped.set(group, list);
    }
  });
  const run = (list, options, asRows) => {
    if (!list.length || slide.dataset.enterRun !== token || !slide.classList.contains("is-current")) return;
    const texts = asRows ? [] : list.filter((el) => el.hasAttribute("data-enter-text"));
    const rows = asRows ? list : list.filter((el) => el.hasAttribute("data-enter-object"));
    const plays = texts.map((el) => ProgressiveBlur.writeText(el, options));
    if (rows.length) plays.push(ProgressiveBlur.writeContent({ rows }, options));
    slide.enterPlays.push(...plays);
    Promise.all(plays.map((play) => play.finished)).then(() => {
      if (slide.dataset.enterRun !== token || !slide.classList.contains("is-current")) return;
      const keep = list.filter((el) => el.getAttribute("data-enter-mode") === "loop" && el.isConnected);
      if (keep.length) run(keep, options, asRows);
    });
  };
  [false, true].forEach((loop) => {
    const batch = solos.filter((el) => (el.getAttribute("data-enter-mode") === "loop") === loop);
    batch.filter((el) => el.hasAttribute("data-enter-text")).forEach((el) => run([el], writing, false));
    const rows = batch.filter((el) => el.hasAttribute("data-enter-object"));
    if (rows.length) run(rows, writing, false);
  });
  grouped.forEach((list) => {
    [false, true].forEach((loop) => {
      const batch = list.filter((el) => (el.getAttribute("data-enter-mode") === "loop") === loop);
      if (batch.length) run(batch, together, true);
    });
  });
};
window.addEventListener("resize", () => document.querySelectorAll(".enter-stage, .media-stage, .link-stage").forEach(fitStage));
let current = -1;
const show = (next) => {
  next = Math.max(0, Math.min(slides.length - 1, next));
  if (next === current) return;
  slides.forEach((slide, at) => {
    slide.classList.toggle("is-current", at === next);
    if (at === next) return;
    slide.querySelectorAll("video").forEach((video) => {
      hearing.delete(video);
      video.pause();
    });
  });
  current = next;
  prepare(slides[next]);
  slides[next].querySelectorAll(".media-stage, .link-stage").forEach(fitStage);
  slides[next].querySelectorAll("video").forEach((video) => {
    video.currentTime = 0;
    playClip(video);
  });
  count.textContent = (next + 1) + " / " + slides.length;
  playBlur(slides[next]);
  if (window.axMotions) {
    slides.forEach((slide, at) => {
      if (at !== next) window.axMotions.stop(slide);
    });
    window.axMotions.start(slides[next]);
  }
  try { history.replaceState(null, "", "#" + (next + 1)); } catch (e) {}
  setTimeout(() => prepare(slides[next + 1]), 300);
};
document.addEventListener("keydown", (event) => {
  if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(event.key)) show(current + 1);
  else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(event.key)) show(current - 1);
  else if (event.key === "Home") show(0);
  else if (event.key === "End") show(slides.length - 1);
  else if (event.key === "f" || event.key === "F") {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  } else return;
  event.preventDefault();
});
document.addEventListener("click", (event) => {
  if (String(getSelection() ?? "")) return;
  if (event.target instanceof Element && event.target.closest("a[href]")) return;
  show(event.clientX < innerWidth / 4 ? current - 1 : current + 1);
});
let still = 0;
document.addEventListener("mousemove", () => {
  document.body.classList.add("is-moving");
  clearTimeout(still);
  still = setTimeout(() => document.body.classList.remove("is-moving"), 1500);
});
show((Number(location.hash.slice(1)) || 1) - 1);
`;

/** Fetches the videos, so it needs the same network access as the editor. */
export async function scenesHtml(scenes: readonly SlideScene[], title: string): Promise<Blob> {
  if (scenes.length === 0) throw new Error("slides");
  const first = scenes[0];
  const used = new Map<string, { face: LoadedFace; gids: Set<number> }>();
  const use = (face: LoadedFace, codePoint: number) => {
    let entry = used.get(face.label);
    if (!entry) {
      entry = { face, gids: new Set() };
      used.set(face.label, entry);
    }
    entry.gids.add(face.font.glyph(codePoint));
  };
  const videos = new Map<string, string>();
  const motions: DeckMotion[] = [];
  const slides: string[] = [];
  let gradient = 0;
  const videoId = (url: string) => {
    let id = videos.get(url);
    if (!id) {
      id = `video-${videos.size + 1}`;
      videos.set(url, id);
    }
    return id;
  };
  for (const scene of scenes) {
    const defs: string[] = [];
    let body: string[] = [];
    /** Bottom to top: SVG runs, with each video layer between the items below and above it. */
    const layers: ({ svg: string[] } | { html: string })[] = [];
    const enterTexts: string[] = [];
    const links: { x: number; y: number; w: number; h: number; url: string }[] = [];
    const entered = (item: SceneItem) => enterMark(item, "object");
    for (const item of scene.items) {
      if ((item.kind === "text" || item.kind === "picture") && item.link) links.push({ x: item.x, y: item.y, w: item.w, h: item.h, url: item.link });
      const motion = item.kind === "text" || item.kind === "picture" ? item.motion : undefined;
      const preset = motion ? findMotionPreset(motion.preset) : undefined;
      if (motion && preset) {
        const values = { ...motion.values };
        if (motion.face) {
          // The letters draw in the embedded faces. A face is already its weight, so the canvas asks for the plain one.
          const primary = await loadFace(motion.face.font, motion.face.weight, motion.face.italic);
          const fallback = await loadFace("Pretendard", motion.face.weight, motion.face.italic);
          for (const point of Array.from(`${motion.face.text}Hg`)) {
            const codePoint = point.codePointAt(0) ?? 32;
            use(faceCovers(primary.font, codePoint) ? primary : fallback, codePoint);
          }
          Object.assign(values, { font: `"${family(primary)}", "${family(fallback)}"`, weight: 400, strongWeight: 400 });
        }
        motions.push({ preset, values, layout: motion.layout ?? null, image: motion.image ? dataUrl("image/png", motion.image) : null });
        layers.push({ svg: body });
        body = [];
        layers.push({ html: motionLayerHtml(motion, motions.length - 1, scene.width, scene.height) });
        continue;
      }
      if (item.kind === "picture" && item.gif) {
        const response = await fetch(item.gif.url);
        if (!response.ok) throw new Error(`gif ${item.gif.url}`);
        layers.push({ svg: body });
        body = [];
        layers.push({ html: gifLayerHtml(item.gif, dataUrl("image/gif", new Uint8Array(await response.arrayBuffer())), scene.width, scene.height, entered(item)) });
        continue;
      }
      if (item.kind === "picture" && item.video) {
        layers.push({ svg: body });
        body = [];
        layers.push({ html: videoLayerHtml(item.video, videoId(item.video.url), scene.width, scene.height, entered(item)) });
      } else if (item.kind === "picture") {
        body.push(`<image${entered(item)} href="${dataUrl("image/png", item.png)}" x="${num(item.x)}" y="${num(item.y)}" width="${num(item.w)}" height="${num(item.h)}" preserveAspectRatio="none"/>`);
      } else if (item.kind === "line") {
        const { segment, color } = item;
        const opacity = color.alpha < 1 ? ` opacity="${num(color.alpha)}"` : "";
        body.push(
          `<g${opacity}${entered(item)}><line x1="${num(segment.x1)}" y1="${num(segment.y1)}" x2="${num(segment.x2)}" y2="${num(segment.y2)}" stroke="${paint(color)}" stroke-width="${num(item.width)}" stroke-linecap="${item.round ? "round" : "butt"}"/>${item.heads
            .map((head) => `<polygon points="${head.map((point) => `${num(point.x)},${num(point.y)}`).join(" ")}" fill="${paint(color)}"/>`)
            .join("")}</g>`,
        );
      } else if (item.kind === "shape") {
        gradient += 1;
        const shape = shapeSvg(item, defs, `g${gradient}`);
        const mark = enterMark(item, "object");
        body.push(mark ? `<g${mark}>${shape}</g>` : shape);
      } else if (item.enter) {
        const primary = await loadFace(item.font, item.weight, item.italic);
        const fallback = await loadFace("Pretendard", item.weight, item.italic);
        for (const line of item.lines) {
          for (const point of Array.from(line)) {
            const codePoint = point.codePointAt(0) ?? 32;
            use(faceCovers(primary.font, codePoint) ? primary : fallback, codePoint);
          }
        }
        enterTexts.push(enterTextHtml(item, family(primary), family(fallback)));
      } else {
        const primary = await loadFace(item.font, item.weight, item.italic);
        const fallback = await loadFace("Pretendard", item.weight, item.italic);
        const lines = item.lines.map((line, row) => {
          const xs = item.xs[row] ?? [];
          const points = Array.from(line);
          const positions: string[] = [];
          points.forEach((point, at) => {
            const codePoint = point.codePointAt(0) ?? 32;
            use(faceCovers(primary.font, codePoint) ? primary : fallback, codePoint);
            for (let unit = 0; unit < point.length; unit += 1) positions.push(num(item.x + (xs[at] ?? 0)));
          });
          return `<tspan x="${positions.join(" ")}" y="${num(item.y + row * item.lineHeight + item.baseline)}">${escapeXml(line)}</tspan>`;
        });
        const opacity = item.color.alpha < 1 ? ` fill-opacity="${num(item.color.alpha)}"` : "";
        const style = item.italic ? ' font-style="italic"' : "";
        body.push(
          `<text font-family='"${family(primary)}", "${family(fallback)}"' font-size="${num(item.size)}"${style} fill="${paint(item.color)}"${opacity}>${lines.join("")}</text>`,
        );
        if (item.underline) {
          const thickness = Math.max(1, Math.round(item.size / 16));
          item.xs.forEach((xs, row) => {
            const left = xs[0] ?? 0;
            const right = xs[xs.length - 1] ?? left;
            body.push(
              `<rect x="${num(item.x + left)}" y="${num(item.y + row * item.lineHeight + item.size * 0.98)}" width="${num(right - left)}" height="${thickness}" fill="${paint(item.color)}"${opacity}/>`,
            );
          });
        }
      }
    }
    layers.push({ svg: body });
    const poster = dataUrl("image/jpeg", scene.background);
    let video = "";
    if (scene.video) {
      const loop = scene.videoPlay === "once" ? "" : " loop";
      video = `<video data-video="${videoId(scene.video)}" poster="${poster}"${loop} playsinline preload="auto"></video>`;
    }
    const backdrop = video ? "" : `<image href="${poster}" width="${scene.width}" height="${scene.height}" preserveAspectRatio="none"/>`;
    const stage =
      enterTexts.length > 0
        ? `<div class="enter-stage" data-w="${scene.width}" data-h="${scene.height}" style="width:${scene.width}px;height:${scene.height}px">${enterTexts.join("")}</div>`
        : "";
    const svg = (parts: string[], first: boolean) =>
      `<svg viewBox="0 0 ${scene.width} ${scene.height}" xmlns="http://www.w3.org/2000/svg">${first && defs.length > 0 ? `<defs>${defs.join("")}</defs>` : ""}${first ? backdrop : ""}${parts.join("")}</svg>`;
    const stack = layers
      .map((layer, at) => ("html" in layer ? layer.html : at > 0 && layer.svg.length === 0 ? "" : svg(layer.svg, at === 0)))
      .join("");
    const linkStage = links.length > 0 ? linkLayerHtml(links, scene.width, scene.height) : "";
    slides.push(`<section class="slide">${video}${stack}${stage}${linkStage}</section>`);
  }

  const faces = [...used.values()].map(({ face, gids }) => {
    const font = dataUrl("font/ttf", subsetTrueType(face.font, gids));
    return `@font-face { font-family: "${family(face)}"; src: url(${font}) format("truetype");${face.italic ? " font-style: italic;" : ""} }`;
  });
  const parts: BlobPart[] = [
    `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeXml(title)}</title>
<style>${faces.join("\n")}${PLAYER_CSS}</style>
</head>
<body>
<main class="deck" style="--ratio: ${first ? `${first.width} / ${first.height}` : "16 / 9"}">
${slides.join("\n")}
</main>
<div class="count" aria-live="polite"></div>
`,
  ];
  for (const [url, id] of videos) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`video ${url}`);
    const blob = await response.blob();
    parts.push(`<script type="application/octet-stream" id="${id}" data-type="${escapeXml(blob.type || "video/mp4")}">`);
    parts.push(...base64Parts(new Uint8Array(await blob.arrayBuffer())));
    parts.push("</script>\n");
  }
  const inline = blurSource.replace(/<\/(script)/gi, "<\\/$1");
  const motionScript = motions.length > 0 ? `<script>${motionDeckScript(motions).replace(/<\/(script)/gi, "<\\/$1")}</script>\n` : "";
  parts.push(`<script>${inline}</script>\n${motionScript}<script>${PLAYER_JS}</script>\n</body>\n</html>\n`);
  return new Blob(parts, { type: "text/html" });
}
