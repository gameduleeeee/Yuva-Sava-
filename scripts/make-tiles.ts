import sharp from "sharp";

// Verilen bolgeyi ayna kenarlarla caro dosedimine cevirir (kenarlar birebir uyar)
async function makeTile(name: string, file: string, crop: { left: number; top: number; width: number; height: number }) {
  const base = await sharp(file).extract(crop).png().toBuffer();
  const { data, info } = await sharp(base).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const W = w * 2, H = h * 2;
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = x < w ? x : W - 1 - x;
      const sy = y < h ? y : H - 1 - y;
      const si = (sy * w + sx) * 4, di = (y * W + x) * 4;
      out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = 255;
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`public/sprites/${name}.png`);
  console.log(name, W, H);
}

// Tasi dosedim: yol resminin tasli orta bolumu
await makeTile("stone_tile", "public/sprites/path.png", { left: 44, top: 60, width: 78, height: 78 });
// Cim dosedim: cim adasinin ic bolumu
await makeTile("grass_tile", "public/sprites/grass.png", { left: 48, top: 35, width: 140, height: 120 });

// Onizleme: 2x2 dosedim
for (const [name, size] of [["stone_tile", 300], ["grass_tile", 300]] as const) {
  const buf = await sharp(`public/sprites/${name}.png`).resize(size, size).removeAlpha().jpeg({ quality: 85 }).toBuffer();
  await sharp({ create: { width: size * 2, height: size * 2, channels: 3, background: "#000" } })
    .composite([{ input: buf, left: 0, top: 0 }, { input: buf, left: size, top: 0 }, { input: buf, left: 0, top: size }, { input: buf, left: size, top: size }])
    .jpeg({ quality: 80 }).toFile(`.cloud-attachments/_tile_${name}.jpg`);
}
