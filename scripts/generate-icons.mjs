import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.resolve(process.cwd(), 'public', 'icon');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function insideRoundedRect(x, y, left, top, right, bottom, r) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = x < left + r ? left + r : x > right - r ? right - r : x;
  const cy = y < top + r ? top + r : y > bottom - r ? bottom - r : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const t = c1 / c2;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function sampleIcon(u, v) {
  // u, v in [0, 1]
  // Outer rounded square container (#1A1917 with subtle warm rim #2E2C28)
  const inBadge = insideRoundedRect(u, v, 0.04, 0.04, 0.96, 0.96, 0.22);
  if (!inBadge) return [0, 0, 0, 0];

  const inInner = insideRoundedRect(u, v, 0.075, 0.075, 0.925, 0.925, 0.185);
  let color = inInner ? [24, 23, 21, 255] : [48, 45, 41, 255];

  // Bookmark ribbon silhouette centered in [0.28..0.72] x [0.19..0.81]
  const inRibbonRect = insideRoundedRect(u, v, 0.28, 0.19, 0.72, 0.81, 0.06);
  // Bottom triangular notch: peak at (0.5, 0.64), corners at (0.28, 0.81) and (0.72, 0.81)
  const notchY = 0.64 + (Math.abs(u - 0.5) / 0.22) * (0.81 - 0.64);
  const inRibbon = inRibbonRect && v <= notchY;

  if (inRibbon) {
    // Rich burnt vermilion terracotta (#E86A33)
    color = [232, 106, 51, 255];
  }

  // Diagonal slash cutting across the bookmark: from (0.20, 0.22) to (0.80, 0.78)
  const distSlash = pointToSegmentDist(u, v, 0.2, 0.23, 0.8, 0.77);
  if (distSlash < 0.065) {
    // Dark cutout gap around the slash when crossing the ribbon
    color = [24, 23, 21, 255];
  }
  if (distSlash < 0.036) {
    // Crisp warm alabaster slash stroke (#F7F6F3)
    color = [247, 246, 243, 255];
  }

  return color;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [sr, sg, sb, sa] = sampleIcon(u, v);
          r += sr * (sa / 255);
          g += sg * (sa / 255);
          b += sb * (sa / 255);
          a += sa;
        }
      }
      const total = samples * samples;
      const alpha = a / total;
      const idx = (y * size + x) * 4;
      if (alpha > 0.5) {
        rgba[idx] = Math.round((r / total) / (alpha / 255));
        rgba[idx + 1] = Math.round((g / total) / (alpha / 255));
        rgba[idx + 2] = Math.round((b / total) / (alpha / 255));
        rgba[idx + 3] = Math.round(alpha);
      }
    }
  }
  return encodePng(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const filePath = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(filePath, renderIcon(size));
  console.log(`Generated ${filePath} (${size}x${size})`);
}
