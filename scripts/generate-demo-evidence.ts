import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// Minimal 5x7 bitmap font (uppercase, digits, punctuation)
const FONT_5X7: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ">": ["10000", "01000", "00100", "00010", "00100", "01000", "10000"],
  ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
};

type RGB = [number, number, number];

class Canvas {
  readonly width: number;
  readonly height: number;
  readonly data: Buffer;

  constructor(width: number, height: number, bg: RGB) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 3);
    this.fillRect(0, 0, width, height, bg);
  }

  setPixel(x: number, y: number, color: RGB) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const offset = (iy * this.width + ix) * 3;
    this.data[offset] = color[0];
    this.data[offset + 1] = color[1];
    this.data[offset + 2] = color[2];
  }

  fillRect(x: number, y: number, w: number, h: number, color: RGB) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const offset = (py * this.width + px) * 3;
        this.data[offset] = color[0];
        this.data[offset + 1] = color[1];
        this.data[offset + 2] = color[2];
      }
    }
  }

  strokeRect(
    x: number,
    y: number,
    w: number,
    h: number,
    thickness: number,
    color: RGB
  ) {
    this.fillRect(x, y, w, thickness, color);
    this.fillRect(x, y + h - thickness, w, thickness, color);
    this.fillRect(x, y, thickness, h, color);
    this.fillRect(x + w - thickness, y, thickness, h, color);
  }

  drawText(text: string, x: number, y: number, scale: number, color: RGB) {
    const upper = text.toUpperCase();
    let cursorX = x;
    for (const ch of upper) {
      const glyph = FONT_5X7[ch] ?? FONT_5X7[" "];
      for (let row = 0; row < glyph.length; row++) {
        const line = glyph[row];
        for (let col = 0; col < line.length; col++) {
          if (line[col] === "1") {
            this.fillRect(
              cursorX + col * scale,
              y + row * scale,
              scale,
              scale,
              color
            );
          }
        }
      }
      cursorX += 6 * scale;
    }
  }

  drawBarcode(x: number, y: number, width: number, height: number, seed: number) {
    const black: RGB = [24, 24, 27];
    let cx = x;
    let s = seed;
    while (cx < x + width - 6) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const barW = 2 + (s % 5);
      const gapW = 2 + ((s >> 4) % 4);
      if (cx + barW <= x + width) {
        this.fillRect(cx, y, barW, height, black);
      }
      cx += barW + gapW;
    }
  }

  toPng(): Buffer {
    const raw = Buffer.alloc((this.width * 3 + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      const rowStart = y * (this.width * 3 + 1);
      raw[rowStart] = 0; // filter type None
      this.data.copy(
        raw,
        rowStart + 1,
        y * this.width * 3,
        (y + 1) * this.width * 3
      );
    }

    const compressed = zlib.deflateSync(raw, { level: 9 });
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace

    return Buffer.concat([
      signature,
      makeChunk("IHDR", ihdr),
      makeChunk("IDAT", compressed),
      makeChunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

interface EvidenceSpec {
  fileName: string;
  trackingNumber: string;
  courier: string;
  route: string;
  actualWeightLabel: string;
  billedWeightLabel: string;
  orderId: string;
  seed: number;
}

const SPECS: EvidenceSpec[] = [
  {
    fileName: "evidence-1.png",
    trackingNumber: "SG-JNE-2026-001",
    courier: "JNE REG",
    route: "BOGOR > JAKARTA SELATAN",
    actualWeightLabel: "1200g",
    billedWeightLabel: "3000g",
    orderId: "SHP-SG-2026-0012",
    seed: 101,
  },
  {
    fileName: "evidence-2.png",
    trackingNumber: "SG-JNT-2026-002",
    courier: "J&T EXPRESS",
    route: "BOGOR > BANDUNG",
    actualWeightLabel: "1000g",
    billedWeightLabel: "2500g",
    orderId: "TTS-SG-2026-0013",
    seed: 202,
  },
  {
    fileName: "evidence-3.png",
    trackingNumber: "SG-SCP-2026-003",
    courier: "SICEPAT REG",
    route: "BOGOR > SURABAYA",
    actualWeightLabel: "850g",
    billedWeightLabel: "2000g",
    orderId: "SHP-SG-2026-0014",
    seed: 303,
  },
];

function renderEvidence(spec: EvidenceSpec): Buffer {
  const CREAM: RGB = [247, 245, 238];
  const CHARCOAL: RGB = [26, 26, 26];
  const DARK_SURFACE: RGB = [35, 35, 35];
  const LIME: RGB = [226, 250, 132];
  const WHITE: RGB = [255, 255, 255];
  const BORDER: RGB = [212, 212, 216];
  const MUTED: RGB = [107, 114, 128];
  const KRAFT: RGB = [214, 184, 146];
  const KRAFT_DARK: RGB = [184, 152, 112];
  const RED_BADGE: RGB = [220, 38, 38];

  const c = new Canvas(960, 560, CREAM);

  // Header strip
  c.fillRect(0, 0, 960, 68, CHARCOAL);
  c.fillRect(28, 20, 12, 28, LIME);
  c.drawText("SETTLEGUARD SHIPPING EVIDENCE", 52, 24, 3, WHITE);
  c.drawText("SYNTHETIC - NO REAL PII", 656, 28, 2, LIME);

  // Left panel: Parcel & Waybill Label
  c.fillRect(32, 96, 510, 428, KRAFT);
  c.fillRect(32, 480, 510, 44, KRAFT_DARK);
  c.strokeRect(32, 96, 510, 428, 4, CHARCOAL);

  // Shipping label sticker
  c.fillRect(62, 124, 450, 340, WHITE);
  c.strokeRect(62, 124, 450, 340, 3, CHARCOAL);
  c.fillRect(62, 124, 450, 54, CHARCOAL);
  c.drawText(`COURIER: ${spec.courier}`, 82, 141, 3, LIME);

  c.drawText("WAYBILL ID", 82, 198, 2, MUTED);
  c.drawText(spec.trackingNumber, 82, 222, 4, CHARCOAL);

  // Barcode
  c.drawBarcode(82, 266, 405, 58, spec.seed);

  c.fillRect(82, 340, 410, 2, BORDER);
  c.drawText("SENDER: KOPI NUSANTARA SINTETIS", 82, 356, 2, CHARCOAL);
  c.drawText(`ROUTE: ${spec.route}`, 82, 382, 2, CHARCOAL);
  c.drawText(`ORDER: ${spec.orderId}`, 82, 408, 2, MUTED);
  c.drawText(`BILLED WEIGHT: ${spec.billedWeightLabel}`, 82, 434, 2, RED_BADGE);

  // Right panel: Digital Parcel Scale
  c.fillRect(574, 96, 354, 428, DARK_SURFACE);
  c.strokeRect(574, 96, 354, 428, 4, CHARCOAL);

  c.drawText("DIGITAL SCALE", 626, 126, 3, WHITE);
  c.drawText("CALIBRATED SYNTHETIC UNIT", 600, 158, 2, MUTED);

  // LCD screen
  c.fillRect(606, 196, 290, 126, LIME);
  c.strokeRect(606, 196, 290, 126, 4, CHARCOAL);
  c.drawText("ACTUAL WEIGHT", 626, 214, 2, CHARCOAL);
  const weightTextWidth = spec.actualWeightLabel.length * 6 * 7 - 7;
  const weightX = Math.floor(606 + (290 - weightTextWidth) / 2);
  c.drawText(spec.actualWeightLabel, weightX, 248, 7, CHARCOAL);

  // Discrepancy summary box
  c.fillRect(606, 348, 290, 96, CHARCOAL);
  c.strokeRect(606, 348, 290, 96, 2, LIME);
  c.drawText("RESI BILLED :", 624, 368, 2, WHITE);
  c.drawText(spec.billedWeightLabel, 788, 368, 2, RED_BADGE);
  c.drawText("SCALE ACTUAL:", 624, 404, 2, WHITE);
  c.drawText(spec.actualWeightLabel, 788, 404, 2, LIME);

  // Status badge
  c.fillRect(606, 464, 290, 38, RED_BADGE);
  c.drawText("WEIGHT DISCREPANCY", 630, 476, 2, WHITE);

  return c.toPng();
}

function main() {
  const outDir = path.resolve(process.cwd(), "public/demo");
  fs.mkdirSync(outDir, { recursive: true });

  for (const spec of SPECS) {
    const png = renderEvidence(spec);
    const outPath = path.join(outDir, spec.fileName);
    fs.writeFileSync(outPath, png);
    console.log(
      `[generate:evidence] Wrote ${outPath} (${png.byteLength} bytes)`
    );
  }
}

main();
