/**
 * Image motions (이미지 14종). Images come from the shared slots, in order. Every draw, duration, and outro is
 * self-contained: it uses only its arguments, so code copy can paste its source as it is.
 */
import { rangeParam, selectParam, toggleParam, type MotionPreset } from "../shared/motions.ts";

const progressiveBlur: MotionPreset = {
  id: "img-progressive-blur",
  kind: "image",
  name: "프로그레시브 블러 리빌",
  summary: "흐린 이미지 위로 선명한 영역이 그라데이션으로 번져 나온다",
  timing: "intro",
  posterAt: 0.45,
  strength: rangeParam("blur", "최대 블러", 0, 80, 1, 36, "px"),
  params: [
    selectParam("direction", "방향", [["down", "위→아래"], ["up", "아래→위"], ["right", "왼→오"], ["center", "가운데에서"]], "down"),
    rangeParam("spread", "번짐 폭", 5, 80, 1, 35, "%"),
    rangeParam("rise", "떠오름", 0, 80, 1, 20, "px"),
    toggleParam("fade", "투명도도 함께", true),
  ],
  defaults: { imageSize: 78, ratio: "original" },
  slots: 1,
  duration: () => 2.4,
  draw: (ctx, frame, kit) => {
    const img = frame.images[0];
    if (!img) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, img);
    const e = kit.ease("out3", frame.t / 2.4);
    const x = 540 - w / 2;
    const y = 540 - h / 2 + (1 - e) * kit.num(v, "rise", 20);
    const tex = kit.texture(frame, "pblur:img", img, w, h);
    const sharp = kit.layer(frame, "pblur:sharp");
    kit.drawCard(sharp, frame, tex, x, y, w, h);
    const soft = kit.layer(frame, "pblur:soft");
    soft.setTransform(1, 0, 0, 1, 0, 0);
    if (kit.canFilter(soft)) soft.filter = `blur(${kit.num(v, "blur", 36) * (1 - e * 0.5) * frame.scale}px)`;
    soft.drawImage(sharp.canvas, 0, 0);
    soft.filter = "none";
    const spread = kit.num(v, "spread", 35) / 100;
    const front = kit.lerp(-spread, 1, e);
    const direction = String(v.direction);
    const mask =
      direction === "center"
        ? sharp.createRadialGradient(540, y + h / 2, 0, 540, y + h / 2, Math.hypot(w, h) / 2)
        : direction === "right"
          ? sharp.createLinearGradient(x, 0, x + w, 0)
          : direction === "up"
            ? sharp.createLinearGradient(0, y + h, 0, y)
            : sharp.createLinearGradient(0, y, 0, y + h);
    for (let i = 0; i <= 12; i += 1) mask.addColorStop(i / 12, `rgba(0,0,0,${1 - kit.smooth(front, front + spread, i / 12)})`);
    sharp.globalCompositeOperation = "destination-in";
    sharp.fillStyle = mask;
    sharp.fillRect(0, 0, 1080, 1080);
    const fade = v.fade !== false;
    kit.blit(ctx, frame, soft, (fade ? kit.clamp(e * 3) : 1) * (1 - kit.ease("in3", e)));
    kit.blit(ctx, frame, sharp, fade ? kit.clamp(e * 2.5) : 1);
  },
};

const cardStack: MotionPreset = {
  id: "img-card-stack",
  kind: "image",
  name: "카드 스택",
  summary: "겹친 카드 묶음에서 맨 위 카드가 밀려나 맨 아래로 들어간다",
  timing: "cycle",
  posterAt: 0.12,
  strength: rangeParam("scatter", "흩어짐 회전", 0, 20, 0.5, 6, "°"),
  params: [
    rangeParam("count", "장수", 2, 8, 1, 4),
    rangeParam("offset", "겹침 간격", 0, 80, 1, 22, "px"),
    selectParam("direction", "넘기는 방향", [["up", "위"], ["right", "오른쪽"], ["left", "왼쪽"]], "right"),
    rangeParam("step", "한 장 시간", 0.4, 3, 0.05, 1.2, "초"),
    rangeParam("depth", "깊이 축소", 0, 30, 1, 8, "%"),
  ],
  defaults: { imageSize: 60, ratio: "3:4" },
  slots: "count",
  duration: (input, kit) => input.count * (kit.num(input.values, "step", 1.2) + 0.8),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const step = kit.num(v, "step", 1.2);
    const period = step + 0.8;
    const s = Math.floor(frame.t / period);
    const e = kit.ease("inOut3", (frame.t - s * period) / step);
    const direction = String(v.direction);
    const sideX = direction === "right" ? 1 : direction === "left" ? -1 : 0;
    const sideY = direction === "up" ? -1 : 0;
    const offset = kit.num(v, "offset", 22);
    const depth = kit.num(v, "depth", 8) / 100;
    const scatter = kit.num(v, "scatter", 6);
    const centerY = 540 + ((n - 1) * offset) / 2;
    const cards = [];
    for (let d = 0; d < n; d += 1) {
      const index = (s + d) % n;
      const moving = d === 0;
      const arc = moving ? Math.sin(Math.PI * e) : 0;
      const level = moving ? e * (n - 1) : d - e;
      cards.push({
        index,
        order: moving ? (e < 0.5 ? -1 : n) : level,
        x: sideX * w * 0.95 * arc,
        y: -level * offset + sideY * h * 0.8 * arc,
        rot: (kit.hash(index, 11) * 2 - 1) * scatter + (sideX || 1) * 16 * arc,
        scale: 1 - level * depth,
      });
    }
    cards.sort((a, b) => b.order - a.order);
    for (const card of cards) {
      ctx.save();
      ctx.translate(540 + card.x, centerY + card.y);
      ctx.rotate((card.rot * Math.PI) / 180);
      ctx.scale(card.scale, card.scale);
      kit.drawCard(ctx, frame, kit.texture(frame, `stack:${card.index}`, frame.images[card.index], w, h), -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  },
};

const cardFan: MotionPreset = {
  id: "img-card-fan",
  kind: "image",
  name: "카드 팬",
  summary: "겹친 카드가 손에 쥔 카드처럼 부채꼴로 펼쳐졌다 접힌다",
  timing: "intro",
  posterAt: 0.6,
  strength: rangeParam("angle", "펼침 각도", 10, 150, 1, 70, "°"),
  params: [
    rangeParam("count", "장수", 3, 8, 1, 5),
    rangeParam("pivot", "축 거리", 0, 200, 1, 120, "%"),
    toggleParam("sequential", "차례로 펼치기", true),
    rangeParam("lift", "가운데 들어 올림", 0, 60, 1, 24, "px"),
    toggleParam("fold", "반복 때 접기", true),
  ],
  defaults: { imageSize: 46, ratio: "3:4" },
  slots: "count",
  duration: (input) => 1.2 + (input.values.sequential ? (input.count - 1) * 0.08 : 0),
  outro: (input) => (input.values.fold ? 1 + (input.values.sequential ? (input.count - 1) * 0.06 : 0) : 0),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const spread = kit.num(v, "angle", 70);
    const pivot = (kit.num(v, "pivot", 120) / 100) * h;
    const lift = kit.num(v, "lift", 24);
    const sequential = !!v.sequential;
    const intro = frame.timeline.intro;
    const baseY = 540 + h * 0.18;
    for (let i = 0; i < n; i += 1) {
      const target = n > 1 ? -spread / 2 + (i * spread) / (n - 1) : 0;
      const p =
        frame.t <= intro
          ? kit.ease("out3", (frame.t - (sequential ? i * 0.08 : 0)) / 1.2)
          : 1 - kit.ease("inOut3", (frame.t - intro - (sequential ? (n - 1 - i) * 0.06 : 0)) / 1);
      const up = lift * (1 - Math.abs(target) / Math.max(1, spread / 2)) * p;
      ctx.save();
      ctx.translate(540, baseY + pivot);
      ctx.rotate((target * p * Math.PI) / 180);
      ctx.translate(0, -pivot - up);
      kit.drawCard(ctx, frame, kit.texture(frame, `fan:${i}`, frame.images[i], w, h), -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  },
};

const cardFlip: MotionPreset = {
  id: "img-card-flip",
  kind: "image",
  name: "카드 플립",
  summary: "카드가 3D로 뒤집히며 다음 이미지가 나온다",
  timing: "cycle",
  posterAt: 0.26,
  strength: rangeParam("persp", "원근", 0, 100, 1, 55),
  params: [
    selectParam("axis", "축", [["y", "세로"], ["x", "가로"]], "y"),
    rangeParam("count", "장수", 2, 8, 1, 3),
    rangeParam("flip", "뒤집는 시간", 0.3, 2.5, 0.05, 0.9, "초"),
    selectParam("easing", "이징", [["inOut3", "부드럽게"], ["outBack", "튕김"]], "inOut3"),
  ],
  defaults: { imageSize: 62, ratio: "3:4" },
  slots: "count",
  duration: (input, kit) => input.count * (kit.num(input.values, "flip", 0.9) + 1.3),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const flip = kit.num(v, "flip", 0.9);
    const step = flip + 1.3;
    const s = Math.floor(frame.t / step);
    const angle = Math.PI * kit.ease(String(v.easing), (frame.t - s * step - 1.3) / flip);
    const front = kit.texture(frame, "flip:front", frame.images[s % n], w, h);
    const back = kit.texture(frame, "flip:back", frame.images[(s + 1) % n], w, h);
    const vertical = String(v.axis) !== "x";
    kit.floorShadow(ctx, frame, 540, 540 + h / 2 + 28, vertical ? w * Math.max(0.12, Math.abs(Math.cos(angle))) : w, vertical ? 1 : Math.max(0.2, Math.abs(Math.cos(angle))));
    kit.project(ctx, frame, front, 540, 540, w, h, angle, kit.num(v, "persp", 55), vertical ? "y" : "x", back);
  },
};

const spin360: MotionPreset = {
  id: "img-spin-360",
  kind: "image",
  name: "360° 회전",
  summary: "이미지가 한 축을 중심으로 한 바퀴 돈다",
  timing: "cycle",
  posterAt: 0.1,
  strength: rangeParam("persp", "원근", 0, 100, 1, 45),
  params: [
    selectParam("axis", "축", [["y", "세로"], ["x", "가로"], ["diagonal", "대각"]], "y"),
    rangeParam("turn", "한 바퀴", 1, 12, 0.1, 4, "초"),
    selectParam("back", "뒷면", [["mirror", "거울"], ["next", "다음 이미지"], ["solid", "단색"]], "next"),
    rangeParam("tilt", "기울임", 0, 30, 0.5, 8, "°"),
    toggleParam("reflection", "바닥 반사", false),
  ],
  defaults: { imageSize: 58, ratio: "original" },
  slots: 2,
  duration: (input, kit) => kit.num(input.values, "turn", 4),
  draw: (ctx, frame, kit) => {
    const img = frame.images[0];
    if (!img) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, img);
    const angle = (Math.PI * 2 * frame.t) / frame.timeline.period;
    const front = kit.texture(frame, "spin:front", img, w, h);
    const mode = String(v.back);
    let back: HTMLCanvasElement | null = null;
    if (mode === "next") back = kit.texture(frame, "spin:back", frame.images[1] ?? img, w, h);
    else if (mode === "solid") {
      const solid = kit.canvas(frame, "spin:solid", front.width, front.height);
      kit.roundRect(solid, 0, 0, front.width, front.height, kit.num(v, "radius", 24) * frame.scale);
      solid.fillStyle = "#16427C";
      solid.fill();
      back = solid.canvas;
    }
    const axis = String(v.axis);
    const centerY = v.reflection ? 500 : 540;
    const turn = ((kit.num(v, "tilt", 8) + (axis === "diagonal" ? 45 : 0)) * Math.PI) / 180;
    const paint = (g: CanvasRenderingContext2D) => {
      g.save();
      g.translate(540, centerY);
      g.rotate(turn);
      g.translate(-540, -centerY);
      kit.project(g, frame, front, 540, centerY, w, h, angle, kit.num(v, "persp", 45), axis === "x" ? "x" : "y", back);
      g.restore();
    };
    const floor = centerY + h / 2 + 24;
    kit.floorShadow(ctx, frame, 540, floor, axis === "x" ? w : w * Math.max(0.15, Math.abs(Math.cos(angle))));
    if (!v.reflection) {
      paint(ctx);
      return;
    }
    const main = kit.layer(frame, "spin:main");
    paint(main);
    kit.blit(ctx, frame, main);
    const mirror = kit.layer(frame, "spin:mirror");
    mirror.setTransform(1, 0, 0, 1, 0, 0);
    mirror.translate(0, (centerY + h / 2 + 6) * 2 * frame.scale);
    mirror.scale(1, -1);
    mirror.drawImage(main.canvas, 0, 0);
    mirror.setTransform(frame.scale, 0, 0, frame.scale, 0, 0);
    const fade = mirror.createLinearGradient(0, centerY + h / 2, 0, centerY + h);
    fade.addColorStop(0, "rgba(0,0,0,0.3)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    mirror.globalCompositeOperation = "destination-in";
    mirror.fillStyle = fade;
    mirror.fillRect(0, 0, 1080, 1080);
    kit.blit(ctx, frame, mirror);
  },
};

const carousel: MotionPreset = {
  id: "img-carousel",
  kind: "image",
  name: "3D 캐러셀",
  summary: "카드들이 원형 고리를 이루어 돈다",
  timing: "cycle",
  posterAt: 0.05,
  strength: rangeParam("darken", "뒤쪽 어둡게", 0, 100, 1, 55),
  params: [
    rangeParam("count", "장수", 3, 8, 1, 6),
    rangeParam("ring", "고리 반지름", 20, 60, 1, 38, "%"),
    rangeParam("camera", "카메라 높이", -30, 30, 0.5, 12, "°"),
    selectParam("direction", "방향", [["left", "왼쪽"], ["right", "오른쪽"]], "left"),
    rangeParam("turn", "한 바퀴", 3, 20, 0.5, 9, "초"),
    toggleParam("pause", "앞에서 잠깐 멈춤", true),
  ],
  defaults: { imageSize: 30, ratio: "3:4" },
  slots: "count",
  duration: (input, kit) => kit.num(input.values, "turn", 9),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const turn = frame.timeline.period;
    const ring = (kit.num(v, "ring", 38) / 100) * 1080;
    let phase = frame.t / turn;
    if (v.pause) {
      const stepTime = turn / n;
      const s = Math.floor(frame.t / stepTime);
      phase = (s + kit.ease("inOut3", (frame.t - s * stepTime) / (stepTime * 0.6))) / n;
    }
    const direction = String(v.direction) === "right" ? 1 : -1;
    const camera = (kit.num(v, "camera", 12) * Math.PI) / 180;
    const distance = 1080 * 2.2;
    const items = frame.images
      .map((img, i) => {
        const a = direction * phase * Math.PI * 2 + (i * Math.PI * 2) / n;
        const z = ring * Math.cos(a);
        return { img, i, a, x: ring * Math.sin(a), z, f: distance / (distance - z) };
      })
      .sort((p, q) => p.z - q.z);
    const darken = kit.num(v, "darken", 55) / 100;
    for (const item of items) {
      const sx = 540 + item.x * item.f;
      const sy = 540 + item.z * Math.sin(camera) * 0.5;
      kit.floorShadow(ctx, frame, sx, sy + (h * item.f) / 2 + 16, w * item.f * Math.max(0.2, Math.abs(Math.cos(item.a))), 0.8);
      const shade = darken * (1 - (item.z + ring) / (2 * ring));
      kit.project(ctx, frame, kit.texture(frame, `carousel:${item.i}`, item.img, w, h), sx, sy, w * item.f, h * item.f, item.a, 30, "y", null, shade);
    }
  },
};

const kenBurns: MotionPreset = {
  id: "img-ken-burns",
  kind: "image",
  name: "켄 번즈",
  summary: "천천히 확대되며 흘러가고, 여러 장이면 겹쳐 바뀐다",
  timing: "cycle",
  posterAt: 0.4,
  strength: rangeParam("zoomEnd", "끝 확대", 1, 1.8, 0.01, 1.25, "×"),
  params: [
    rangeParam("zoomStart", "시작 확대", 1, 1.5, 0.01, 1.05, "×"),
    selectParam(
      "direction",
      "이동 방향",
      [["random", "무작위"], ["n", "위"], ["ne", "오른쪽 위"], ["e", "오른쪽"], ["se", "오른쪽 아래"], ["s", "아래"], ["sw", "왼쪽 아래"], ["w", "왼쪽"], ["nw", "왼쪽 위"]],
      "random",
    ),
    rangeParam("distance", "이동 거리", 0, 20, 0.5, 6, "%"),
    rangeParam("count", "장수", 1, 8, 1, 3),
    selectParam("transition", "전환", [["fade", "크로스페이드"], ["cut", "바로"]], "fade"),
    rangeParam("fadeTime", "전환 시간", 0.2, 2, 0.05, 0.8, "초", { id: "transition", is: "fade" }),
  ],
  defaults: { imageSize: 86, ratio: "1:1" },
  slots: "count",
  duration: (input) => input.count * 3.6,
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const shot = 3.6;
    const fade = String(v.transition) === "fade" ? Math.min(kit.num(v, "fadeTime", 0.8), shot * 0.8) : 0;
    const W = w * frame.scale;
    const H = h * frame.scale;
    const card = kit.canvas(frame, "kb:card", W, H);
    kit.roundRect(card, 0, 0, W, H, kit.num(v, "radius", 24) * frame.scale);
    card.clip();
    const angles: Record<string, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
    const paint = (i: number, alpha: number) => {
      const img = frame.images[((i % n) + n) % n];
      const u = kit.clamp((frame.t - (i * shot - fade)) / (shot + fade));
      const zoom = kit.lerp(kit.num(v, "zoomStart", 1.05), kit.num(v, "zoomEnd", 1.25), kit.ease("sine", u));
      const direction = String(v.direction);
      const a = direction === "random" ? kit.hash(((i % n) + n) % n, 7) * Math.PI * 2 : ((angles[direction] ?? 0) * Math.PI) / 180;
      const travel = (kit.num(v, "distance", 6) / 100) * W * (u - 0.5) * 2;
      const fit = kit.fitRect(img, W, H, "cover");
      card.save();
      card.globalAlpha = alpha;
      card.translate(W / 2 + Math.cos(a) * travel, H / 2 + Math.sin(a) * travel);
      card.scale(zoom, zoom);
      card.drawImage(img, fit.sx, fit.sy, fit.sw, fit.sh, -W / 2, -H / 2, W, H);
      card.restore();
    };
    const s = Math.floor(frame.t / shot);
    const local = frame.t - s * shot;
    paint(s, 1);
    if (fade > 0 && local > shot - fade) paint(s + 1, kit.ease("sine", (local - (shot - fade)) / fade));
    else if (fade === 0 && local > shot - 0.0001) paint(s + 1, 1);
    kit.drawCard(ctx, frame, card.canvas, 540 - w / 2, 540 - h / 2, w, h);
  },
};

const maskWipe: MotionPreset = {
  id: "img-mask-wipe",
  kind: "image",
  name: "마스크 와이프",
  summary: "도형 마스크가 열리며 이미지가 드러나고 다음 이미지로 넘어간다",
  timing: "cycle",
  posterAt: 0.26,
  strength: rangeParam("soft", "가장자리 부드러움", 0, 120, 1, 24, "px"),
  params: [
    selectParam("shape", "모양", [["circle", "원"], ["diagonal", "사선"], ["horizontal", "가로"], ["blinds", "블라인드"], ["diamond", "다이아몬드"]], "circle"),
    selectParam("origin", "시작점", [["center", "가운데"], ["tl", "왼쪽 위"], ["br", "오른쪽 아래"], ["random", "무작위"]], "center"),
    rangeParam("blinds", "블라인드 칸 수", 2, 16, 1, 6, undefined, { id: "shape", is: "blinds" }),
    rangeParam("count", "장수", 1, 8, 1, 3),
    rangeParam("open", "여는 시간", 0.3, 3, 0.05, 1.1, "초"),
  ],
  defaults: { imageSize: 80, ratio: "1:1" },
  slots: "count",
  // One picture opens and closes again (two steps), so the loop comes back to empty.
  duration: (input, kit) => (input.count === 1 ? 2 : input.count) * (kit.num(input.values, "open", 1.1) + 1.4),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const open = kit.num(v, "open", 1.1);
    const step = open + 1.4;
    const s = Math.floor(frame.t / step);
    const opened = kit.ease("inOut3", (frame.t - s * step - 1.4) / open);
    const e = n === 1 && s % 2 === 1 ? 1 - opened : opened;
    const W = w * frame.scale;
    const H = h * frame.scale;
    const radius = kit.num(v, "radius", 24) * frame.scale;
    const draw = (g: CanvasRenderingContext2D, img: CanvasImageSource) => {
      const fit = kit.fitRect(img, W, H, String(v.fit));
      g.save();
      kit.roundRect(g, fit.dx, fit.dy, fit.dw, fit.dh, radius);
      g.clip();
      g.drawImage(img, fit.sx, fit.sy, fit.sw, fit.sh, fit.dx, fit.dy, fit.dw, fit.dh);
      g.restore();
    };
    const card = kit.canvas(frame, "wipe:card", W, H);
    if (n > 1) draw(card, frame.images[s % n]);
    if (e > 0) {
      const mask = kit.canvas(frame, "wipe:mask", W, H);
      draw(mask, frame.images[(s + 1) % n]);
      mask.globalCompositeOperation = "destination-in";
      const soft = Math.max(1, kit.num(v, "soft", 24) * frame.scale);
      const origin = String(v.origin);
      const ox = origin === "tl" ? 0 : origin === "br" ? W : origin === "random" ? kit.hash(s, 3) * W : W / 2;
      const oy = origin === "tl" ? 0 : origin === "br" ? H : origin === "random" ? kit.hash(s, 4) * H : H / 2;
      const ramp = (gradient: CanvasGradient, edge: number, width: number) => {
        for (let i = 0; i <= 16; i += 1) gradient.addColorStop(i / 16, `rgba(0,0,0,${1 - kit.smooth(edge - width, edge, i / 16)})`);
      };
      const shape = String(v.shape);
      if (shape === "circle" || shape === "diamond") {
        const reach = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy));
        if (shape === "circle") {
          const r = e * (reach + soft);
          const gradient = mask.createRadialGradient(ox, oy, 0, ox, oy, Math.max(1, r));
          ramp(gradient, 1, Math.min(1, soft / Math.max(1, r)));
          mask.fillStyle = gradient;
          mask.fillRect(0, 0, W, H);
        } else {
          const r = e * (reach * 1.45 + soft);
          if (kit.canFilter(mask)) mask.filter = `blur(${soft / 2}px)`;
          mask.fillStyle = "#000";
          mask.beginPath();
          mask.moveTo(ox, oy - r);
          mask.lineTo(ox + r, oy);
          mask.lineTo(ox, oy + r);
          mask.lineTo(ox - r, oy);
          mask.closePath();
          mask.fill();
          mask.filter = "none";
        }
      } else if (shape === "blinds") {
        const count = Math.round(kit.num(v, "blinds", 6));
        const band = W / count;
        for (let j = 0; j < count; j += 1) {
          const gradient = mask.createLinearGradient(j * band, 0, (j + 1) * band, 0);
          ramp(gradient, e * (1 + soft / band), soft / band);
          mask.fillStyle = gradient;
          mask.fillRect(j * band, 0, band + 1, H);
        }
      } else {
        const fromEnd = origin === "br";
        const across = shape === "diagonal" ? [fromEnd ? W : 0, fromEnd ? H : 0, fromEnd ? 0 : W, fromEnd ? 0 : H] : [fromEnd ? W : 0, 0, fromEnd ? 0 : W, 0];
        const length = shape === "diagonal" ? W + H : W;
        const gradient = mask.createLinearGradient(across[0], across[1], across[2], across[3]);
        ramp(gradient, e * (1 + soft / length), soft / length);
        mask.fillStyle = gradient;
        mask.fillRect(0, 0, W, H);
      }
      card.drawImage(mask.canvas, 0, 0);
    }
    kit.drawCard(ctx, frame, card.canvas, 540 - w / 2, 540 - h / 2, w, h);
  },
};

const slices: MotionPreset = {
  id: "img-slices",
  kind: "image",
  name: "슬라이스",
  summary: "이미지가 띠로 나뉘어 엇갈려 들어와 한 장이 된다",
  timing: "intro",
  posterAt: 0.5,
  strength: rangeParam("distance", "이동 거리", 0, 100, 1, 60, "%"),
  params: [
    rangeParam("pieces", "조각 수", 3, 24, 1, 9),
    selectParam("direction", "방향", [["vertical", "세로 띠"], ["horizontal", "가로 띠"]], "vertical"),
    selectParam("from", "들어오는 쪽", [["top", "위"], ["bottom", "아래"], ["alternate", "번갈아"]], "alternate"),
    rangeParam("stagger", "엇갈림", 0, 300, 5, 60, "ms"),
    rangeParam("gap", "틈", 0, 20, 0.5, 0, "px"),
    toggleParam("exit", "반복 때 흩어지며 나감", true),
  ],
  defaults: { imageSize: 74, ratio: "original" },
  slots: 1,
  duration: (input, kit) => 0.9 + ((Math.round(kit.num(input.values, "pieces", 9)) - 1) * kit.num(input.values, "stagger", 60)) / 1000,
  outro: (input, kit) => (input.values.exit ? 0.7 + ((Math.round(kit.num(input.values, "pieces", 9)) - 1) * kit.num(input.values, "stagger", 60)) / 1000 : 0),
  draw: (ctx, frame, kit) => {
    const img = frame.images[0];
    if (!img) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, img);
    const tex = kit.texture(frame, "slices:img", img, w, h);
    const x0 = 540 - w / 2;
    const y0 = 540 - h / 2;
    const pieces = Math.round(kit.num(v, "pieces", 9));
    const vertical = String(v.direction) !== "horizontal";
    const stagger = kit.num(v, "stagger", 60) / 1000;
    const travel = (kit.num(v, "distance", 60) / 100) * 1080 * 0.6;
    const gap = kit.num(v, "gap");
    const from = String(v.from);
    const intro = frame.timeline.intro;
    const progress: number[] = [];
    for (let j = 0; j < pieces; j += 1) {
      progress.push(frame.t <= intro ? kit.ease("out3", (frame.t - j * stagger) / 0.9) : 1 - kit.ease("in3", (frame.t - intro - j * stagger) / 0.7));
    }
    const settled = Math.min(...progress);
    const s = kit.num(v, "shadow", 30) / 100;
    if (settled > 0 && s > 0) {
      ctx.save();
      ctx.globalAlpha = settled;
      ctx.shadowColor = `rgba(0,0,0,${0.2 + 0.4 * s})`;
      ctx.shadowBlur = (8 + 64 * s) * frame.scale;
      ctx.shadowOffsetX = 20000 * frame.scale;
      ctx.shadowOffsetY = (4 + 26 * s) * frame.scale;
      ctx.drawImage(tex, x0 - 20000, y0, w, h);
      ctx.restore();
    }
    for (let j = 0; j < pieces; j += 1) {
      const p = progress[j];
      if (p <= 0) continue;
      const sign = from === "top" ? -1 : from === "bottom" ? 1 : j % 2 ? 1 : -1;
      const shift = (1 - p) * travel * sign;
      ctx.globalAlpha = p;
      if (vertical) {
        const band = w / pieces;
        const source = tex.width / pieces;
        ctx.drawImage(tex, j * source, 0, source, tex.height, x0 + j * band + gap / 2, y0 + shift, band - gap, h);
      } else {
        const band = h / pieces;
        const source = tex.height / pieces;
        ctx.drawImage(tex, 0, j * source, tex.width, source, x0 + shift, y0 + j * band + gap / 2, w, band - gap);
      }
    }
    ctx.globalAlpha = 1;
  },
};

const marquee: MotionPreset = {
  id: "img-marquee",
  kind: "image",
  name: "무한 마퀴",
  summary: "카드 띠가 끊김 없이 흘러간다(필름 스트립)",
  timing: "cycle",
  posterAt: 0.3,
  strength: rangeParam("tilt", "띠 기울기", -25, 25, 0.5, -8, "°"),
  params: [
    rangeParam("rows", "줄 수", 1, 3, 1, 2),
    selectParam("direction", "방향", [["left", "왼쪽"], ["right", "오른쪽"], ["alternate", "줄마다 번갈아"]], "alternate"),
    rangeParam("pace", "흐르는 속도", 20, 400, 5, 90, "px/초"),
    rangeParam("gap", "카드 간격", 0, 80, 1, 24, "px"),
    toggleParam("fade", "가장자리 페이드", true),
    rangeParam("count", "장수", 3, 8, 1, 6),
  ],
  defaults: { imageSize: 30, ratio: "3:4" },
  slots: "count",
  duration: (input, kit) => {
    const size = kit.cardSize(input.values, input.images[0]);
    return (Math.max(1, input.count) * (size.w + kit.num(input.values, "gap", 24))) / Math.max(1, kit.num(input.values, "pace", 90));
  },
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const gap = kit.num(v, "gap", 24);
    const rows = Math.round(kit.num(v, "rows", 2));
    const pitch = w + gap;
    const length = n * pitch;
    const moved = (kit.num(v, "pace", 90) * frame.t) % length;
    const target = v.fade ? kit.layer(frame, "marquee:all") : ctx;
    target.save();
    target.translate(540, 540);
    target.rotate((kit.num(v, "tilt", -8) * Math.PI) / 180);
    target.translate(-540, -540);
    const top = 540 - (rows * (h + gap) - gap) / 2;
    const direction = String(v.direction);
    for (let r = 0; r < rows; r += 1) {
      const sign = direction === "left" ? -1 : direction === "right" ? 1 : r % 2 === 0 ? -1 : 1;
      const start = sign < 0 ? -moved : moved - length;
      for (let i = -2 * n; i < 4 * n; i += 1) {
        const x = start + i * pitch;
        if (x + w < -760 || x > 1840) continue;
        const index = (((i + r * 2) % n) + n) % n;
        kit.drawCard(target, frame, kit.texture(frame, `marquee:${index}`, frame.images[index], w, h), x, top + r * (h + gap), w, h);
      }
    }
    target.restore();
    if (target !== ctx) {
      const edge = target.createLinearGradient(0, 0, 1080, 0);
      edge.addColorStop(0, "rgba(0,0,0,0)");
      edge.addColorStop(0.14, "rgba(0,0,0,1)");
      edge.addColorStop(0.86, "rgba(0,0,0,1)");
      edge.addColorStop(1, "rgba(0,0,0,0)");
      target.globalCompositeOperation = "destination-in";
      target.fillStyle = edge;
      target.fillRect(0, 0, 1080, 1080);
      kit.blit(ctx, frame, target);
    }
  },
};

/* presentation/effects-spec/02-image-gallery-3d: A–D, as motions (no dragging or clicking; each loop ends where it began). */

const fisheyeGrid: MotionPreset = {
  id: "img-fisheye-grid",
  kind: "image",
  name: "볼록 그리드",
  summary: "끝없는 카드 격자가 볼록 렌즈처럼 휘어진 채 이리저리 흐르고, 가장자리는 흐려진다",
  timing: "cycle",
  posterAt: 0.12,
  strength: rangeParam("bulge", "볼록 세기", 0, 100, 1, 60),
  params: [
    rangeParam("count", "장수", 2, 8, 1, 8),
    rangeParam("gap", "카드 간격", 0, 60, 1, 16, "px"),
    rangeParam("wander", "움직이는 거리", 0, 4, 0.1, 1.6, "칸"),
    rangeParam("turn", "한 바퀴", 3, 20, 0.5, 8, "초"),
    rangeParam("edgeBlur", "가장자리 블러", 0, 60, 1, 22, "px"),
  ],
  defaults: { imageSize: 30, ratio: "3:4", radius: 20, shadow: 0 },
  slots: "count",
  duration: (input, kit) => kit.num(input.values, "turn", 8),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const gap = kit.num(v, "gap", 16);
    const pitchX = w + gap;
    const pitchY = h + gap;
    const k = kit.num(v, "bulge", 60) / 100;
    // The grid is panned along a closed figure eight, like a hand dragging it around; the loop ends where it began.
    const u = (Math.PI * 2 * frame.t) / frame.timeline.period;
    const reach = kit.num(v, "wander", 1.6);
    const panX = reach * pitchX * Math.sin(u);
    const panY = reach * 0.6 * pitchY * Math.sin(2 * u + Math.PI / 3);
    const speed = Math.hypot(reach * pitchX * Math.cos(u), reach * 1.2 * pitchY * Math.cos(2 * u + Math.PI / 3));
    const top = Math.hypot(reach * pitchX, reach * 1.2 * pitchY);
    // A grid point lands on screen where p · (1 + k|p|²) = q (q: the point from the pan, in half squares): solved for p.
    const toScreen = (gx: number, gy: number) => {
      const qx = (gx - panX) / 540;
      const qy = (gy - panY) / 540;
      const rq = Math.hypot(qx, qy);
      if (rq < 1e-9) return [540, 540];
      let r = rq;
      for (let i = 0; i < 8; i += 1) r -= (k * r * r * r + r - rq) / (3 * k * r * r + 1);
      return [540 + (qx * r * 540) / rq, 540 + (qy * r * 540) / rq];
    };
    const sharp = kit.layer(frame, "fisheye:sharp");
    const extent = 540 * Math.SQRT2 * (1 + 2 * k) + Math.max(w, h);
    const cols = 4;
    const rows = 5;
    for (let row = Math.floor((panY - extent) / pitchY); row <= Math.ceil((panY + extent) / pitchY); row += 1) {
      for (let col = Math.floor((panX - extent) / pitchX); col <= Math.ceil((panX + extent) / pitchX); col += 1) {
        const x0 = col * pitchX - w / 2;
        const y0 = row * pitchY - h / 2;
        const points: number[][] = [];
        for (let j = 0; j <= rows; j += 1) for (let i = 0; i <= cols; i += 1) points.push(toScreen(x0 + (w * i) / cols, y0 + (h * j) / rows));
        const xs = points.map((p) => p[0]);
        const ys = points.map((p) => p[1]);
        if (Math.max(...xs) < -20 || Math.min(...xs) > 1100 || Math.max(...ys) < -20 || Math.min(...ys) > 1100) continue;
        // Neighbors never share a picture: one column on is the next picture, one row on three further.
        const index = (((col + 3 * row) % n) + n) % n;
        const tex = kit.texture(frame, `fisheye:${index}`, frame.images[index], w, h);
        const sw = tex.width / cols;
        const sh = tex.height / rows;
        // Each card is bent as small patches, each placed by three of its corners. A patch reaches 3 pixels into the next
        // one (drawn after it), so no seam shows between them.
        for (let j = 0; j < rows; j += 1) {
          for (let i = 0; i < cols; i += 1) {
            const p = points[j * (cols + 1) + i];
            const right = points[j * (cols + 1) + i + 1];
            const down = points[(j + 1) * (cols + 1) + i];
            sharp.save();
            sharp.transform((right[0] - p[0]) / sw, (right[1] - p[1]) / sw, (down[0] - p[0]) / sh, (down[1] - p[1]) / sh, p[0], p[1]);
            const overX = i < cols - 1 ? 3 : 0;
            const overY = j < rows - 1 ? 3 : 0;
            sharp.drawImage(tex, i * sw, j * sh, sw + overX, sh + overY, 0, 0, sw + overX, sh + overY);
            sharp.restore();
          }
        }
      }
    }
    // Toward the edges a blurred copy takes over, more while the grid moves fast.
    const blur = kit.num(v, "edgeBlur", 22) * (0.45 + 0.55 * (top > 0 ? speed / top : 0)) * frame.scale;
    const edge = (g: CanvasRenderingContext2D, outer: boolean) => {
      g.setTransform(frame.scale, 0, 0, frame.scale, 0, 0);
      const mask = g.createRadialGradient(540, 540, 0, 540, 540, 764);
      for (let i = 0; i <= 12; i += 1) {
        const m = kit.smooth(0.3, 0.95, i / 12);
        mask.addColorStop(i / 12, `rgba(0,0,0,${outer ? m : 1 - m})`);
      }
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = mask;
      g.fillRect(0, 0, 1080, 1080);
    };
    const out = kit.layer(frame, "fisheye:out");
    if (blur > 0.3 && kit.canFilter(out)) {
      const soft = kit.layer(frame, "fisheye:soft");
      soft.setTransform(1, 0, 0, 1, 0, 0);
      soft.filter = `blur(${blur}px)`;
      soft.drawImage(sharp.canvas, 0, 0);
      soft.filter = "none";
      edge(soft, true);
      edge(sharp, false);
      out.setTransform(1, 0, 0, 1, 0, 0);
      out.drawImage(soft.canvas, 0, 0);
      out.globalCompositeOperation = "lighter";
    } else out.setTransform(1, 0, 0, 1, 0, 0);
    out.drawImage(sharp.canvas, 0, 0);
    kit.drawCard(ctx, frame, out.canvas, 0, 0, 1080, 1080);
  },
};

const arcCarousel: MotionPreset = {
  id: "img-arc-carousel",
  kind: "image",
  name: "아치 캐러셀",
  summary: "카드들이 큰 바퀴 위쪽 아치를 따라 바깥으로 기울며 계속 돌고, 가장자리 카드는 끌리듯 흐려진다",
  timing: "cycle",
  posterAt: 0.1,
  strength: rangeParam("blur", "가장자리 흐림", 0, 80, 1, 24, "px"),
  params: [
    rangeParam("count", "장수", 3, 8, 1, 8),
    rangeParam("spacing", "카드 간격", 10, 40, 0.5, 19, "°"),
    rangeParam("wheel", "바퀴 반지름", 40, 160, 1, 90, "%"),
    rangeParam("tilt", "기울기", 0, 150, 1, 90, "%"),
    rangeParam("spin", "도는 속도", 10, 120, 1, 38, "°/초"),
    selectParam("direction", "방향", [["right", "왼쪽→오른쪽"], ["left", "오른쪽→왼쪽"]], "right"),
  ],
  defaults: { imageSize: 34, ratio: "3:4", shadow: 15 },
  slots: "count",
  duration: (input, kit) => (input.count * kit.num(input.values, "spacing", 19)) / kit.num(input.values, "spin", 38),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const spacing = kit.num(v, "spacing", 19);
    const span = n * spacing;
    const sign = String(v.direction) === "left" ? -1 : 1;
    const R = (kit.num(v, "wheel", 90) / 100) * 1080;
    const tilt = kit.num(v, "tilt", 90) / 100;
    const blurMax = kit.num(v, "blur", 24);
    // The card at the top of the wheel; the others hang lower along the rim.
    const apexY = 540 - h * 0.12;
    const reachAngle = Math.asin(kit.clamp(540 / R)) || Math.PI / 2;
    const cards = frame.images.map((img, i) => {
      const deg = ((((i * spacing + sign * kit.num(v, "spin", 38) * frame.t + span / 2) % span) + span) % span) - span / 2;
      const a = (deg * Math.PI) / 180;
      return { img, i, a, edge: Math.abs(a) / reachAngle };
    });
    cards.sort((p, q) => q.edge - p.edge);
    const trail = kit.layer(frame, "arc:trail");
    for (const card of cards) {
      const x = 540 + R * Math.sin(card.a);
      const y = apexY + R * (1 - Math.cos(card.a));
      if (Math.abs(x - 540) > 540 + Math.max(w, h) || y - h > 1080) continue;
      const scale = 1 - 0.15 * Math.min(1, card.edge);
      const tex = kit.texture(frame, `arc:${card.i}`, card.img, w, h);
      const place = (g: CanvasRenderingContext2D, along: number) => {
        g.translate(x + Math.cos(card.a) * along, y + Math.sin(card.a) * along);
        g.rotate(card.a * tilt);
        g.scale(scale, scale);
      };
      // Motion blur: copies along the rim, each 1/taps strong, added up so the middle stays solid (no shadow: it blurs away).
      const length = kit.smooth(0.35, 0.9, card.edge) * blurMax;
      const taps = length < 1 ? 1 : Math.min(10, Math.ceil(length / 4) + 1);
      if (taps === 1) {
        ctx.save();
        place(ctx, 0);
        kit.drawCard(ctx, frame, tex, -w / 2, -h / 2, w, h);
        ctx.restore();
        continue;
      }
      trail.setTransform(1, 0, 0, 1, 0, 0);
      trail.clearRect(0, 0, trail.canvas.width, trail.canvas.height);
      trail.setTransform(frame.scale, 0, 0, frame.scale, 0, 0);
      trail.globalCompositeOperation = "lighter";
      trail.globalAlpha = 1 / taps;
      for (let tap = 0; tap < taps; tap += 1) {
        trail.save();
        place(trail, (tap / (taps - 1) - 0.5) * length);
        trail.drawImage(tex, -w / 2, -h / 2, w, h);
        trail.restore();
      }
      trail.globalAlpha = 1;
      trail.globalCompositeOperation = "source-over";
      kit.blit(ctx, frame, trail);
    }
  },
};

const coverflow: MotionPreset = {
  id: "img-coverflow",
  kind: "image",
  name: "커버플로우",
  summary: "가운데 카드 양옆으로 비스듬히 겹친 카드들이 늘어서 있고, 한 칸씩 가운데로 넘어온다",
  timing: "cycle",
  posterAt: 0.05,
  strength: rangeParam("swing", "옆 카드 회전", 0, 80, 1, 45, "°"),
  params: [
    rangeParam("count", "장수", 3, 8, 1, 8),
    rangeParam("step", "한 칸 시간", 0.3, 3, 0.05, 0.75, "초"),
    rangeParam("move", "넘어가는 시간", 0.1, 2, 0.05, 0.45, "초"),
    rangeParam("side", "양옆 장수", 2, 8, 1, 7),
    selectParam("direction", "방향", [["left", "오른쪽→왼쪽"], ["right", "왼쪽→오른쪽"]], "left"),
  ],
  defaults: { imageSize: 30, ratio: "3:4" },
  slots: "count",
  duration: (input, kit) => input.count * kit.num(input.values, "step", 0.75),
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    const { w, h } = kit.cardSize(v, frame.images[0]);
    const step = kit.num(v, "step", 0.75);
    const move = Math.min(step, kit.num(v, "move", 0.45));
    const s = Math.floor(frame.t / step);
    // One step every `step` seconds: the move first, then a rest.
    const moved = s + kit.ease("inOut3", (frame.t - s * step) / move);
    const current = String(v.direction) === "right" ? -moved : moved;
    const side = Math.round(kit.num(v, "side", 7));
    const swing = (kit.num(v, "swing", 45) * Math.PI) / 180;
    const shadow = kit.num(v, "shadow", 30) / 100;
    const cards: { index: number; o: number }[] = [];
    for (let k = -side - 1; k <= side + 1; k += 1) {
      const i = Math.floor(current) + k;
      const o = i - current;
      if (Math.abs(o) < side + 0.999) cards.push({ index: ((i % n) + n) % n, o });
    }
    cards.sort((p, q) => Math.abs(q.o) - Math.abs(p.o));
    for (const card of cards) {
      const d = Math.abs(card.o);
      const sign = card.o < 0 ? -1 : 1;
      const near = Math.min(d, 1);
      const x = 540 + sign * (near * w * 0.55 + Math.pow(d, 0.8) * w * 0.32);
      const scale = 1 - Math.min(d, 6) * 0.09;
      const alpha = 1 - kit.smooth(side - 2, side, d);
      if (alpha <= 0.01) continue;
      const tex = kit.texture(frame, `cover:${card.index}`, frame.images[card.index], w, h);
      const cw = w * scale;
      const ch = h * scale;
      // The middle card alone casts a soft shadow (drawn on its own, far left, so only the shadow lands here).
      if (d < 1 && shadow > 0) {
        ctx.save();
        ctx.globalAlpha = (1 - d) * alpha;
        ctx.shadowColor = `rgba(0,0,0,${0.2 + 0.4 * shadow})`;
        ctx.shadowBlur = (8 + 64 * shadow) * frame.scale;
        ctx.shadowOffsetX = 20000 * frame.scale;
        ctx.shadowOffsetY = (4 + 26 * shadow) * frame.scale;
        ctx.drawImage(tex, x - cw / 2 - 20000, 540 - ch / 2, cw, ch);
        ctx.restore();
      }
      ctx.globalAlpha = alpha;
      kit.project(ctx, frame, tex, x, 540, cw, ch, sign * near * swing, 60, "y", null);
      ctx.globalAlpha = 1;
    }
  },
};

const panelRing: MotionPreset = {
  id: "img-panel-ring",
  kind: "image",
  name: "3D 링",
  summary: "가로 패널들이 위에서 내려다본 원통 링을 이루어 돌고, 링 안쪽 면은 옅게 비친다",
  timing: "cycle",
  posterAt: 0.1,
  strength: rangeParam("persp", "원근", 0, 100, 1, 85),
  params: [
    rangeParam("panels", "패널 수", 6, 24, 1, 12),
    rangeParam("count", "장수", 1, 8, 1, 6),
    rangeParam("camera", "카메라 높이", 0, 40, 0.5, 14, "°"),
    rangeParam("pace", "도는 속도", 0.2, 4, 0.05, 1, "패널/초"),
    rangeParam("inside", "안쪽 면 진하기", 0, 100, 1, 30, "%"),
    rangeParam("gap", "패널 틈", 0, 20, 0.5, 4, "px"),
    selectParam("direction", "방향", [["right", "왼쪽→오른쪽"], ["left", "오른쪽→왼쪽"]], "right"),
  ],
  defaults: { imageSize: 80, ratio: "1:1", radius: 4, shadow: 30 },
  slots: "count",
  // The loop ends once the pictures line up again: after `count` panels when they divide the ring, else a full turn.
  duration: (input, kit) => {
    const panels = Math.round(kit.num(input.values, "panels", 12));
    const count = Math.max(1, input.count);
    return (panels % count === 0 ? count : panels) / kit.num(input.values, "pace", 1);
  },
  draw: (ctx, frame, kit) => {
    const n = frame.images.length;
    if (!n) return;
    const v = frame.values;
    // 이미지 크기 is the ring's width; 비율 shapes the panels, which fill their side of the ring less the gap.
    const card = kit.cardSize(v, frame.images[0]);
    const N = Math.round(kit.num(v, "panels", 12));
    const R = (kit.num(v, "imageSize", 80) / 100) * 540;
    const side = 2 * R * Math.tan(Math.PI / N);
    const w = Math.max(1, side - kit.num(v, "gap", 4));
    const h = (w * card.h) / card.w;
    const corner = R / Math.cos(Math.PI / N);
    const pitch = (kit.num(v, "camera", 14) * Math.PI) / 180;
    const D = R * kit.lerp(8, 1.8, kit.num(v, "persp", 85) / 100);
    const sign = String(v.direction) === "left" ? -1 : 1;
    const turn = (sign * Math.PI * 2 * frame.t * kit.num(v, "pace", 1)) / N;
    // World: Y up, Z toward the camera, which looks down at `pitch` from distance D.
    const view = (X: number, Y: number, Z: number) => {
      const depth = Y * Math.sin(pitch) + Z * Math.cos(pitch);
      const f = D / (D - depth);
      return { x: X * f, y: -(Y * Math.cos(pitch) - Z * Math.sin(pitch)) * f, depth };
    };
    // Center the ring between its back top edge and its front bottom edge.
    const cy = 530 - (view(0, h / 2, -R).y + view(0, -h / 2, R).y) / 2;
    const at = (X: number, Y: number, Z: number) => {
      const p = view(X, Y, Z);
      return [540 + p.x, cy + p.y];
    };
    // The panel is a little narrower than its side of the ring: the gap between panels.
    const inset = (side - w) / 2 / side;
    const strips = 10;
    const rows = 4;
    type Panel = { i: number; point: (u: number) => number[]; front: boolean; depth: number };
    const panels: Panel[] = [];
    for (let i = 0; i < N; i += 1) {
      const a = (i * Math.PI * 2) / N + turn;
      const c0 = [corner * Math.sin(a - Math.PI / N), corner * Math.cos(a - Math.PI / N)];
      const c1 = [corner * Math.sin(a + Math.PI / N), corner * Math.cos(a + Math.PI / N)];
      const point = (u: number) => [kit.lerp(c0[0], c1[0], u), kit.lerp(c0[1], c1[1], u)];
      const t0 = at(point(inset)[0], h / 2, point(inset)[1]);
      const t1 = at(point(1 - inset)[0], h / 2, point(1 - inset)[1]);
      const b0 = at(point(inset)[0], -h / 2, point(inset)[1]);
      // Seen from outside, the top edge runs left to right with the bottom below it; seen from inside it is mirrored.
      const front = (t1[0] - t0[0]) * (b0[1] - t0[1]) - (t1[1] - t0[1]) * (b0[0] - t0[0]) > 0;
      panels.push({ i, point, front, depth: view(R * Math.sin(a), 0, R * Math.cos(a)).depth });
    }
    // A panel as small patches, each placed by three of its corners; a patch reaches 3 pixels into the next one, so no
    // seam shows, and the rows keep the bottom edge straight where perspective tilts it away from the top one.
    const paint = (g: CanvasRenderingContext2D, panel: Panel) => {
      const index = panel.i % n;
      const tex = kit.texture(frame, `ring:${index}`, frame.images[index], w, h);
      const sw = tex.width / strips;
      const sh = tex.height / rows;
      const corner3 = (j: number, r: number) => {
        const u = inset + ((1 - 2 * inset) * j) / strips;
        const p = panel.point(u);
        return at(p[0], h / 2 - (h * r) / rows, p[1]);
      };
      for (let r = 0; r < rows; r += 1) {
        for (let j = 0; j < strips; j += 1) {
          const p = corner3(j, r);
          const right = corner3(j + 1, r);
          const down = corner3(j, r + 1);
          const overX = j < strips - 1 ? 3 : 0;
          const overY = r < rows - 1 ? 3 : 0;
          g.save();
          g.transform((right[0] - p[0]) / sw, (right[1] - p[1]) / sw, (down[0] - p[0]) / sh, (down[1] - p[1]) / sh, p[0], p[1]);
          g.drawImage(tex, j * sw, r * sh, sw + overX, sh + overY, 0, 0, sw + overX, sh + overY);
          g.restore();
        }
      }
    };
    const floor = at(0, -h / 2, 0);
    kit.floorShadow(ctx, frame, floor[0], floor[1] + R * Math.sin(pitch) * 0.6, R * 1.6);
    // The inside of the ring shows through faintly, washed out, behind the panels that face the camera.
    const inside = kit.layer(frame, "ring:inside");
    for (const panel of panels) if (!panel.front) paint(inside, panel);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = kit.num(v, "inside", 30) / 100;
    if (kit.canFilter(ctx)) ctx.filter = "saturate(40%)";
    ctx.drawImage(inside.canvas, 0, 0);
    ctx.restore();
    panels
      .filter((panel) => panel.front)
      .sort((p, q) => p.depth - q.depth)
      .forEach((panel) => paint(ctx, panel));
  },
};

export const IMAGE_MOTIONS: readonly MotionPreset[] = [progressiveBlur, cardStack, cardFan, cardFlip, spin360, carousel, kenBurns, maskWipe, slices, marquee, fisheyeGrid, arcCarousel, coverflow, panelRing];
