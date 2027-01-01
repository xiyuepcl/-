// 零依赖 PWA 图标生成器：用纯 Node（zlib）光栅化一枚「趋势折线」图标并编码为 PNG。
// 运行：npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(OUT, { recursive: true });

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const C1 = [0x60, 0xa5, 0xfa];
const C2 = [0x25, 0x63, 0xeb];
const PTS = [[0.24, 0.66], [0.42, 0.5], [0.56, 0.58], [0.76, 0.34]];
const STROKE = 0.075;

function distSeg(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function inRoundRect(x, y, r) {
  if (x < 0 || y < 0 || x > 1 || y > 1) return false;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}
function isWhite(x, y) {
  for (let i = 0; i < PTS.length - 1; i++) if (distSeg(x, y, PTS[i], PTS[i + 1]) <= STROKE / 2) return true;
  for (let i = 0; i < PTS.length; i++) {
    const rad = i === PTS.length - 1 ? 0.07 : 0.055;
    if (Math.hypot(x - PTS[i][0], y - PTS[i][1]) <= rad) return true;
  }
  return false;
}

function render(size, radius) {
  const SS = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0, wh = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (!inRoundRect(x, y, radius)) continue;
          bg++;
          if (isWhite(x, y)) wh++;
        }
      }
      const n = SS * SS;
      const t = (px + py) / (2 * size);
      const base = C1.map((c, i) => c + (C2[i] - c) * t);
      const w = bg ? wh / bg : 0;
      const o = (py * size + px) * 4;
      buf[o] = Math.round(base[0] + (255 - base[0]) * w);
      buf[o + 1] = Math.round(base[1] + (255 - base[1]) * w);
      buf[o + 2] = Math.round(base[2] + (255 - base[2]) * w);
      buf[o + 3] = Math.round((bg / n) * 255);
    }
  }
  return encodePNG(size, size, buf);
}

const jobs = [
  ['pwa-192.png', 192, 0.22],
  ['pwa-512.png', 512, 0.22],
  ['pwa-maskable-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
];
for (const [name, size, r] of jobs) {
  writeFileSync(join(OUT, name), render(size, r));
  console.log('✓', name);
}
