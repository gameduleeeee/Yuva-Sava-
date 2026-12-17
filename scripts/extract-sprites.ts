import sharp from "sharp";
import { mkdirSync, writeFileSync } from "fs";

const src = ".cloud-attachments/60fc42e6ad6cd066163aeb278253a182cd2686b77dd439a97c907eea71b94dfb.webp";
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;

// [ad, x0, y0, x1, y1]
const boxes: [string, number, number, number, number][] = [
  ["house", 15, 10, 355, 330],
  ["board", 338, 52, 530, 300],
  ["field", 538, 52, 822, 300],
  ["market", 832, 48, 1080, 304],
  ["path", 18, 316, 232, 540],
  ["grass", 210, 328, 468, 534],
  ["oak", 474, 280, 636, 528],
  ["pine", 628, 280, 768, 530],
  ["rocks", 760, 338, 925, 515],
  ["fence", 918, 350, 1080, 508],
  ["wall", 16, 536, 250, 712],
  ["crate", 258, 580, 358, 692],
  ["barrel", 372, 575, 462, 686],
  ["cart", 478, 550, 642, 695],
  ["bush", 642, 580, 765, 700],
  ["flowers", 768, 586, 870, 700],
  ["lamp", 852, 534, 946, 708],
  ["sign", 965, 526, 1072, 710],
];

mkdirSync("public/sprites", { recursive: true });
const metaOut: Record<string, { w: number; h: number }> = {};
const T = 58, LO = 16;

for (const [name, x0, y0, x1, y1] of boxes) {
  const w = x1 - x0, h = y1 - y0;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * W + (x0 + x)) * 4;
      const di = (y * w + x) * 4;
      buf[di] = data[si]; buf[di + 1] = data[si + 1]; buf[di + 2] = data[si + 2];
      buf[di + 3] = 255;
    }
  }
  // Kenarlardan siyaha yakin pikselleri yayarak seffaflastir
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => { if (!seen[p]) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!;
    const di = p * 4;
    const L = Math.max(buf[di], buf[di + 1], buf[di + 2]);
    if (L > T) continue;
    buf[di + 3] = Math.round(Math.pow(Math.max(0, Math.min(1, (L - 30) / (T - 30))), 1.5) * 255);
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  // Kucuk kopuk parcalari (komsu sprite artiklari) sil
  {
    const vis = new Uint8Array(w * h);
    const comps: number[][] = [];
    for (let st = 0; st < w * h; st++) {
      if (vis[st] || buf[st * 4 + 3] <= 20) continue;
      const px: number[] = []; const q = [st]; vis[st] = 1;
      while (q.length) {
        const p = q.pop()!; px.push(p);
        const x = p % w, y = (p / w) | 0;
        if (x > 0 && !vis[p - 1] && buf[(p - 1) * 4 + 3] > 20) { vis[p - 1] = 1; q.push(p - 1); }
        if (x < w - 1 && !vis[p + 1] && buf[(p + 1) * 4 + 3] > 20) { vis[p + 1] = 1; q.push(p + 1); }
        if (y > 0 && !vis[p - w] && buf[(p - w) * 4 + 3] > 20) { vis[p - w] = 1; q.push(p - w); }
        if (y < h - 1 && !vis[p + w] && buf[(p + w) * 4 + 3] > 20) { vis[p + w] = 1; q.push(p + w); }
      }
      comps.push(px);
    }
    const maxA = Math.max(0, ...comps.map((c) => c.length));
    for (const c of comps) if (c.length < maxA * 0.12) for (const p of c) buf[p * 4 + 3] = 0;
  }
  // Alfa sinirina gore kirp
  let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (buf[(y * w + x) * 4 + 3] > 20) {
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
      if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
  }
  bx0 = Math.max(0, bx0 - 2); by0 = Math.max(0, by0 - 2);
  bx1 = Math.min(w - 1, bx1 + 2); by1 = Math.min(h - 1, by1 + 2);
  const cw = bx1 - bx0 + 1, ch = by1 - by0 + 1;
  const out = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const si = ((by0 + y) * w + (bx0 + x)) * 4;
      const di = (y * cw + x) * 4;
      out[di] = buf[si]; out[di + 1] = buf[si + 1]; out[di + 2] = buf[si + 2]; out[di + 3] = buf[si + 3];
    }
  }
  await sharp(out, { raw: { width: cw, height: ch, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`public/sprites/${name}.png`);
  metaOut[name] = { w: cw, h: ch };
  console.log(name, cw, ch);
}
writeFileSync("public/sprites/meta.json", JSON.stringify(metaOut, null, 1));
