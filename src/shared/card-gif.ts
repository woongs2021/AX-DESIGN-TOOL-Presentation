/** One pass of a card video, written as a GIF. `loop: 0` repeats forever; `null` plays once. */
import { GifWriter } from "omggif";

/** Longest side of a GIF. Full card frames of a photo loop are too large to encode in the browser. */
export const GIF_LONG_EDGE = 1080;
export const GIF_FPS = 10;

const PALETTE_SIZE = 256;

function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

/** Fit a card into the GIF long edge, keeping the ratio and even pixel sizes. */
export function gifSize(width: number, height: number): { width: number; height: number } {
  const long = Math.max(width, height);
  const scale = long > GIF_LONG_EDGE ? GIF_LONG_EDGE / long : 1;
  return { width: even(width * scale), height: even(height * scale) };
}

/**
 * Per-frame delays in centiseconds. Their sum is the loop length, so the GIF
 * takes the same time as one play of the video.
 */
export function gifFrameDelays(durationSeconds: number, fps = GIF_FPS): number[] {
  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0.05 ? durationSeconds : 5;
  const count = Math.max(1, Math.round(duration * fps));
  const total = Math.max(count, Math.round(duration * 100));
  const base = Math.floor(total / count);
  let extra = total - base * count;
  return Array.from({ length: count }, () => {
    const delay = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    return delay;
  });
}

/** A median-cut box of 15-bit color cells: its pixel count, summed real colors, and the channel it spreads most along. */
type ColorBox = { cells: number[]; count: number; red: number; green: number; blue: number; error: number; axis: 0 | 1 | 2 };

const CELL_SHIFT = [10, 5, 0] as const;

/** Totals a box. `error` is how far its cells' mean colors sit from the box mean (pixel-weighted), so the worst box splits first. */
function colorBox(cells: number[], counts: Uint32Array, sums: Float64Array): ColorBox {
  let count = 0;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const cell of cells) {
    count += counts[cell] ?? 0;
    red += sums[cell * 3] ?? 0;
    green += sums[cell * 3 + 1] ?? 0;
    blue += sums[cell * 3 + 2] ?? 0;
  }
  const mean = [red / count, green / count, blue / count];
  const spread = [0, 0, 0];
  for (const cell of cells) {
    const n = counts[cell] ?? 1;
    for (let channel = 0; channel < 3; channel += 1) {
      const delta = (sums[cell * 3 + channel] ?? 0) / n - (mean[channel] ?? 0);
      spread[channel] = (spread[channel] ?? 0) + n * delta * delta;
    }
  }
  const [r = 0, g = 0, b = 0] = spread;
  const axis = r >= g && r >= b ? 0 : g >= b ? 1 : 2;
  return { cells, count, red, green, blue, error: r + g + b, axis };
}

/** Splits a box at the pixel-weighted median of its widest channel. Null when its cells cannot be parted on it. */
function splitBox(box: ColorBox, counts: Uint32Array, sums: Float64Array): [ColorBox, ColorBox] | null {
  const shift = CELL_SHIFT[box.axis];
  const buckets = new Float64Array(32);
  for (const cell of box.cells) buckets[(cell >> shift) & 31] += counts[cell] ?? 0;
  let seen = 0;
  let cut = -1;
  let last = -1;
  for (let at = 0; at < 32; at += 1) {
    if (!buckets[at]) continue;
    if (cut < 0) {
      seen += buckets[at] ?? 0;
      if (seen * 2 >= box.count) cut = at;
    }
    last = at;
  }
  // Keep both halves filled: the median may be the box's last occupied step.
  if (cut === last) {
    cut = -1;
    for (let at = last - 1; at >= 0; at -= 1) {
      if (buckets[at]) {
        cut = at;
        break;
      }
    }
  }
  if (cut < 0) return null;
  const low: number[] = [];
  const high: number[] = [];
  for (const cell of box.cells) (((cell >> shift) & 31) <= cut ? low : high).push(cell);
  return [colorBox(low, counts, sums), colorBox(high, counts, sums)];
}

/**
 * 256-color index by median cut: the colors are split into boxes where the picture has the most variety, and each box's
 * color is the real mean of its pixels. Index 0 is transparent when the frame has a clear pixel.
 */
function indexFrame(pixels: Uint8ClampedArray, width: number, height: number): { indexed: Uint8Array; palette: number[]; transparent: number | null } {
  const count = width * height;
  if (pixels.length < count * 4) throw new Error("pixels");
  const counts = new Uint32Array(32 * 32 * 32);
  const sums = new Float64Array(32 * 32 * 32 * 3);
  const cellOf = new Uint16Array(count);
  let transparent = false;
  for (let index = 0; index < count; index += 1) {
    const offset = index * 4;
    if ((pixels[offset + 3] ?? 0) < 128) {
      transparent = true;
      continue;
    }
    const red = pixels[offset] ?? 0;
    const green = pixels[offset + 1] ?? 0;
    const blue = pixels[offset + 2] ?? 0;
    const cell = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
    cellOf[index] = cell;
    counts[cell] = (counts[cell] ?? 0) + 1;
    sums[cell * 3] = (sums[cell * 3] ?? 0) + red;
    sums[cell * 3 + 1] = (sums[cell * 3 + 1] ?? 0) + green;
    sums[cell * 3 + 2] = (sums[cell * 3 + 2] ?? 0) + blue;
  }
  const used: number[] = [];
  for (let cell = 0; cell < counts.length; cell += 1) if (counts[cell]) used.push(cell);
  const slots = transparent ? PALETTE_SIZE - 1 : PALETTE_SIZE;
  const boxes = used.length ? [colorBox(used, counts, sums)] : [];
  while (boxes.length < slots) {
    let worst = -1;
    for (let at = 0; at < boxes.length; at += 1) {
      const box = boxes[at];
      if (box && box.cells.length > 1 && box.error > 0 && (worst < 0 || box.error > (boxes[worst]?.error ?? 0))) worst = at;
    }
    const halves = worst < 0 ? null : splitBox(boxes[worst]!, counts, sums);
    if (!halves) break;
    boxes.splice(worst, 1, ...halves);
  }
  const first = transparent ? 1 : 0;
  const lookup = new Uint8Array(counts.length);
  const palette = new Array<number>(PALETTE_SIZE).fill(0);
  boxes.forEach((box, at) => {
    const color = (Math.round(box.red / box.count) << 16) | (Math.round(box.green / box.count) << 8) | Math.round(box.blue / box.count);
    palette[first + at] = color;
    for (const cell of box.cells) lookup[cell] = first + at;
  });
  const lastColor = palette[first + Math.max(0, boxes.length - 1)] ?? 0;
  for (let at = first + boxes.length; at < PALETTE_SIZE; at += 1) palette[at] = lastColor;
  if (transparent) palette[0] = 0;
  const indexed = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    if ((pixels[index * 4 + 3] ?? 0) < 128) continue;
    indexed[index] = lookup[cellOf[index] ?? 0] ?? first;
  }
  return { indexed, palette, transparent: transparent ? 0 : null };
}

/** An LZW frame is at most about 1.5 bytes a pixel; this adds its palette and headers. */
function frameRoom(width: number, height: number): number {
  return width * height * 2 + 4096;
}

/** Encodes frames one at a time. `loop: 0` repeats forever. `null` leaves the GIF as a single pass. */
export function createGifEncoder(width: number, height: number, frameCount: number, loop: number | null = 0): {
  add(pixels: Uint8ClampedArray, delay: number): void;
  finish(): Uint8Array<ArrayBuffer>;
} {
  // Room for two frames to start, grown as frames arrive: sized for every frame up front, a long GIF claimed hundreds of MB.
  let buffer = new Uint8Array(frameRoom(width, height) * Math.min(2, Math.max(1, frameCount)));
  const writer = new GifWriter(buffer, width, height, loop === null ? {} : { loop });
  return {
    add(pixels, delay) {
      const frame = indexFrame(pixels, width, height);
      const used = writer.getOutputBufferPosition();
      if (used + frameRoom(width, height) > buffer.length) {
        const grown = new Uint8Array(Math.max(used + frameRoom(width, height), buffer.length * 2));
        grown.set(buffer.subarray(0, used));
        buffer = grown;
        writer.setOutputBuffer(buffer);
      }
      const position = writer.addFrame(0, 0, width, height, frame.indexed, {
        palette: frame.palette,
        delay,
        // A frame with clear pixels clears itself away before the next one, or moving shapes leave trails there.
        disposal: frame.transparent === null ? 1 : 2,
        ...(frame.transparent === null ? {} : { transparent: frame.transparent }),
      });
      if (position > buffer.length) throw new Error("gif");
    },
    finish() {
      const end = writer.end();
      if (end > buffer.length) throw new Error("gif");
      return buffer.slice(0, end);
    },
  };
}
