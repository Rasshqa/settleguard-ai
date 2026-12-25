import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  formatRupiah,
  type AuditFinding,
  type HitlApproval,
  type StoreContext,
} from "@/lib/domain/types";
import {
  PMK37_PPH22_BPS,
  PMK37_THRESHOLD_IDR,
  evaluateTaxThresholdRadar,
} from "@/lib/rules/audit-rules";

export interface PdfBatchMeta {
  id: string;
  thread_id: string;
  store_name: string;
  marketplace: string;
  file_name: string;
  total_orders: number;
  gross_revenue_idr: number;
  detected_leakage_idr: number;
}

export interface GenerateDisputePackPdfInput {
  batch: PdfBatchMeta;
  storeContext: StoreContext;
  approval: HitlApproval;
  findings: AuditFinding[];
}

export interface GenerateTaxDeclarationPdfInput {
  batch: PdfBatchMeta;
  storeContext: StoreContext;
  approval: HitlApproval;
}

// Brand colors (Charcoal, Lime, Cream, Muted)
const COLOR_CHARCOAL = rgb(0x23 / 255, 0x23 / 255, 0x23 / 255);
const COLOR_LIME = rgb(0xe2 / 255, 0xfa / 255, 0x84 / 255);
const COLOR_INK = rgb(0x18 / 255, 0x18 / 255, 0x1b / 255);
const COLOR_MUTED = rgb(0x6b / 255, 0x72 / 255, 0x80 / 255);
const COLOR_CREAM = rgb(0xf7 / 255, 0xf5 / 255, 0xee / 255);
const COLOR_BORDER = rgb(0xe5 / 255, 0xe1 / 255, 0xd6 / 255);
const COLOR_WHITE = rgb(1, 1, 1);
const COLOR_EMERALD_BG = rgb(0xec / 255, 0xfd / 255, 0xf5 / 255);
const COLOR_EMERALD_TEXT = rgb(0x06 / 255, 0x5f / 255, 0x46 / 255);
const COLOR_AMBER_BG = rgb(0xff / 255, 0xfb / 255, 0xeb / 255);
const COLOR_AMBER_TEXT = rgb(0x92 / 255, 0x40 / 255, 0x0e / 255);
const COLOR_ROSE_BG = rgb(0xff / 255, 0xf1 / 255, 0xf2 / 255);
const COLOR_ROSE_TEXT = rgb(0x9f / 255, 0x12 / 255, 0x39 / 255);

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_MARGIN = 46;

/**
 * Converts common Unicode punctuation/symbols into WinAnsi-safe ASCII equivalents
 * and strips unsupported glyphs/emojis so pdf-lib StandardFonts never throw.
 */
export function sanitizeWinAnsi(text: string): string {
  const replaced = String(text ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u2013\u2014\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u2023\u25E6\u2043]/g, "-")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u00D7/g, "x")
    .replace(/\u00F7/g, "/")
    .replace(/\u00B1/g, "+/-")
    .replace(/\u2260/g, "!=")
    .replace(/\u2248/g, "~")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");

  let out = "";
  for (const ch of replaced) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      ch === "\n" ||
      ch === "\r" ||
      ch === "\t" ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff)
    ) {
      out += ch;
    }
  }
  return out;
}

function asInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatDateId(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return sanitizeWinAnsi(String(iso ?? ""));
  return sanitizeWinAnsi(
    new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(date)
  );
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizeWinAnsi(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const paragraphs = safe.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = "";
        }
        // Handle single very long token (e.g. UUID / hash / URL).
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          currentLine = word;
        } else {
          let chunk = "";
          for (const char of word) {
            const nextChunk = chunk + char;
            if (font.widthOfTextAtSize(nextChunk, fontSize) <= maxWidth) {
              chunk = nextChunk;
            } else {
              if (chunk) lines.push(chunk);
              chunk = char;
            }
          }
          currentLine = chunk;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

interface PdfCursor {
  doc: PDFDocument;
  page: PDFPage;
  y: number;
  fontRegular: PDFFont;
  fontBold: PDFFont;
  fontMono: PDFFont;
  docTitle: string;
}

function drawContinuationHeader(cursor: PdfCursor): void {
  cursor.page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 34,
    width: PAGE_WIDTH,
    height: 34,
    color: COLOR_CHARCOAL,
  });
  cursor.page.drawText(sanitizeWinAnsi(`SETTLEGUARD AI  |  ${cursor.docTitle}`), {
    x: MARGIN_X,
    y: PAGE_HEIGHT - 22,
    size: 8.5,
    font: cursor.fontBold,
    color: COLOR_LIME,
  });
  cursor.y = PAGE_HEIGHT - 56;
}

function ensureSpace(cursor: PdfCursor, requiredHeight: number): void {
  if (cursor.y - requiredHeight < FOOTER_MARGIN) {
    cursor.page = cursor.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    drawContinuationHeader(cursor);
  }
}

function drawPrimaryBanner(
  cursor: PdfCursor,
  kicker: string,
  title: string,
  subtitle: string
): void {
  const bannerHeight = 96;
  cursor.page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - bannerHeight,
    width: PAGE_WIDTH,
    height: bannerHeight,
    color: COLOR_CHARCOAL,
  });
  cursor.page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - bannerHeight,
    width: PAGE_WIDTH,
    height: 4,
    color: COLOR_LIME,
  });

  cursor.page.drawText(sanitizeWinAnsi(kicker), {
    x: MARGIN_X,
    y: PAGE_HEIGHT - 28,
    size: 8.5,
    font: cursor.fontBold,
    color: COLOR_LIME,
  });
  cursor.page.drawText(sanitizeWinAnsi(title), {
    x: MARGIN_X,
    y: PAGE_HEIGHT - 54,
    size: 18,
    font: cursor.fontBold,
    color: COLOR_WHITE,
  });
  cursor.page.drawText(sanitizeWinAnsi(subtitle), {
    x: MARGIN_X,
    y: PAGE_HEIGHT - 74,
    size: 9.5,
    font: cursor.fontRegular,
    color: rgb(0xd4 / 255, 0xd4 / 255, 0xd8 / 255),
  });

  cursor.y = PAGE_HEIGHT - bannerHeight - 22;
}

function drawWrappedText(
  cursor: PdfCursor,
  text: string,
  options: {
    x?: number;
    maxWidth?: number;
    size?: number;
    lineHeight?: number;
    font?: PDFFont;
    color?: ReturnType<typeof rgb>;
  } = {}
): void {
  const x = options.x ?? MARGIN_X;
  const maxWidth = options.maxWidth ?? CONTENT_WIDTH;
  const size = options.size ?? 9.5;
  const lineHeight = options.lineHeight ?? 14;
  const font = options.font ?? cursor.fontRegular;
  const color = options.color ?? COLOR_INK;

  const lines = wrapTextLines(text, font, size, maxWidth);
  for (const line of lines) {
    ensureSpace(cursor, lineHeight + 2);
    if (line.length > 0) {
      cursor.page.drawText(line, { x, y: cursor.y, size, font, color });
    }
    cursor.y -= lineHeight;
  }
}

function drawSectionHeading(cursor: PdfCursor, heading: string): void {
  ensureSpace(cursor, 34);
  cursor.page.drawText(sanitizeWinAnsi(heading), {
    x: MARGIN_X,
    y: cursor.y,
    size: 10.5,
    font: cursor.fontBold,
    color: COLOR_CHARCOAL,
  });
  cursor.y -= 6;
  cursor.page.drawLine({
    start: { x: MARGIN_X, y: cursor.y },
    end: { x: MARGIN_X + CONTENT_WIDTH, y: cursor.y },
    thickness: 1,
    color: COLOR_BORDER,
  });
  cursor.y -= 14;
}

function drawVerifierBadge(
  cursor: PdfCursor,
  verifierStatus: Record<string, unknown>,
  decision: string
): void {
  ensureSpace(cursor, 36);
  const fallbackUsed = Boolean(verifierStatus.fallback_used);
  const pillHeight = 24;

  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - pillHeight + 8,
    width: CONTENT_WIDTH,
    height: pillHeight,
    color: COLOR_EMERALD_BG,
    borderColor: COLOR_EMERALD_TEXT,
    borderWidth: 0.75,
  });

  const label = fallbackUsed
    ? "VERIFIED: Selisih Rp0 (Neuro-Symbolic Verifier - Deterministic Fallback)"
    : "VERIFIED: Selisih Rp0 (Neuro-Symbolic Verifier - Two-Layer Passed)";

  cursor.page.drawText(sanitizeWinAnsi(label), {
    x: MARGIN_X + 10,
    y: cursor.y - 7,
    size: 8.5,
    font: cursor.fontBold,
    color: COLOR_EMERALD_TEXT,
  });

  const decisionText = sanitizeWinAnsi(`STATUS: ${decision}`);
  const decWidth = cursor.fontMono.widthOfTextAtSize(decisionText, 8);
  cursor.page.drawText(decisionText, {
    x: MARGIN_X + CONTENT_WIDTH - decWidth - 10,
    y: cursor.y - 7,
    size: 8,
    font: cursor.fontMono,
    color: COLOR_EMERALD_TEXT,
  });

  cursor.y -= 32;
}

function drawKeyValueGrid(
  cursor: PdfCursor,
  rows: Array<{ label: string; value: string; mono?: boolean }>
): void {
  const rowHeight = 16;
  const boxHeight = rows.length * rowHeight + 14;
  ensureSpace(cursor, boxHeight + 6);

  const topY = cursor.y + 8;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: topY - boxHeight,
    width: CONTENT_WIDTH,
    height: boxHeight,
    color: COLOR_CREAM,
    borderColor: COLOR_BORDER,
    borderWidth: 0.75,
  });

  let innerY = cursor.y - 4;
  for (const row of rows) {
    cursor.page.drawText(sanitizeWinAnsi(row.label), {
      x: MARGIN_X + 10,
      y: innerY,
      size: 8.5,
      font: cursor.fontBold,
      color: COLOR_MUTED,
    });
    const font = row.mono ? cursor.fontMono : cursor.fontRegular;
    const valLines = wrapTextLines(row.value, font, 8.5, CONTENT_WIDTH - 160);
    cursor.page.drawText(valLines[0] ?? "", {
      x: MARGIN_X + 150,
      y: innerY,
      size: 8.5,
      font,
      color: COLOR_INK,
    });
    innerY -= rowHeight;
  }

  cursor.y = topY - boxHeight - 16;
}

function drawFinancialSummaryTable(
  cursor: PdfCursor,
  rows: Array<{ label: string; value: string; highlight?: boolean }>
): void {
  const rowHeight = 20;
  ensureSpace(cursor, rowHeight * rows.length + 14);

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const yBottom = cursor.y - rowHeight + 6;
    const bg = row.highlight
      ? COLOR_CHARCOAL
      : i % 2 === 0
        ? COLOR_WHITE
        : COLOR_CREAM;

    cursor.page.drawRectangle({
      x: MARGIN_X,
      y: yBottom,
      width: CONTENT_WIDTH,
      height: rowHeight,
      color: bg,
      borderColor: COLOR_BORDER,
      borderWidth: 0.5,
    });

    cursor.page.drawText(sanitizeWinAnsi(row.label), {
      x: MARGIN_X + 10,
      y: yBottom + 6,
      size: row.highlight ? 9.5 : 9,
      font: row.highlight ? cursor.fontBold : cursor.fontRegular,
      color: row.highlight ? COLOR_LIME : COLOR_INK,
    });

    const valText = sanitizeWinAnsi(row.value);
    const valWidth = cursor.fontMono.widthOfTextAtSize(valText, row.highlight ? 9.5 : 9);
    cursor.page.drawText(valText, {
      x: MARGIN_X + CONTENT_WIDTH - valWidth - 10,
      y: yBottom + 6,
      size: row.highlight ? 9.5 : 9,
      font: cursor.fontMono,
      color: row.highlight ? COLOR_LIME : COLOR_INK,
    });

    cursor.y -= rowHeight;
  }

  cursor.y -= 14;
}

function stampFooters(doc: PDFDocument, fontRegular: PDFFont, fontBold: PDFFont): void {
  const pages = doc.getPages();
  const total = pages.length;
  for (let i = 0; i < total; i += 1) {
    const page = pages[i];
    page.drawLine({
      start: { x: MARGIN_X, y: 34 },
      end: { x: MARGIN_X + CONTENT_WIDTH, y: 34 },
      thickness: 0.5,
      color: COLOR_BORDER,
    });
    page.drawText(
      sanitizeWinAnsi(
        "SYNTHETIC DEMO DISCLAIMER: Dokumen ini dibuat oleh SettleGuard AI menggunakan data sintetis/fiktif untuk simulasi audit & demonstrasi."
      ),
      {
        x: MARGIN_X,
        y: 22,
        size: 6.8,
        font: fontRegular,
        color: COLOR_MUTED,
      }
    );
    const pageNum = `Halaman ${i + 1} / ${total}`;
    const numWidth = fontBold.widthOfTextAtSize(pageNum, 7);
    page.drawText(pageNum, {
      x: MARGIN_X + CONTENT_WIDTH - numWidth,
      y: 22,
      size: 7,
      font: fontBold,
      color: COLOR_MUTED,
    });
  }
}

function findingTypeLabel(findingType: string): string {
  switch (findingType) {
    case "ADMIN_DISCOUNT_MISSING":
      return "Diskon Admin UMKM";
    case "COD_RETURN_OVERCHARGE":
      return "Retur COD";
    case "SHIPPING_DISCREPANCY":
      return "Selisih Ongkir";
    case "MARGIN_EROSION":
      return "Erosi Margin SKU";
    default:
      return findingType;
  }
}

/**
 * Generates Gate 1 Dispute Pack PDF purely in-memory with pdf-lib.
 */
export async function generateDisputePackPdf(
  input: GenerateDisputePackPdfInput
): Promise<Uint8Array> {
  const { batch, storeContext, approval, findings } = input;
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);

  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const cursor: PdfCursor = {
    doc,
    page,
    y: PAGE_HEIGHT,
    fontRegular,
    fontBold,
    fontMono,
    docTitle: "DISPUTE PACK (GATE 1)",
  };

  drawPrimaryBanner(
    cursor,
    "SETTLEGUARD AI  |  GATE 1 ARTIFACT",
    "PAKET BANDING / DISPUTE PACK",
    "Permen UMKM No. 3/2026, Biaya Retur COD & Forensik Selisih Ongkos Kirim"
  );

  const activePayload = asRecord(
    approval.final_payload ?? approval.proposed_payload
  );
  const structured = asRecord(activePayload.structured_numbers);
  const verifierStatus = asRecord(
    approval.proposed_payload.verifier_status ?? activePayload.verifier_status
  );

  drawVerifierBadge(cursor, verifierStatus, approval.decision);

  drawSectionHeading(cursor, "1. IDENTITAS TOKO & METADATA BATCH");
  drawKeyValueGrid(cursor, [
    { label: "Nama Toko", value: storeContext.store_name },
    { label: "Pemilik (Sintetis)", value: storeContext.owner_name },
    { label: "NPWP Fiktif", value: storeContext.fictional_npwp, mono: true },
    { label: "Alamat", value: storeContext.address },
    { label: "Batch ID", value: batch.id, mono: true },
    { label: "Thread ID", value: batch.thread_id, mono: true },
    { label: "Platform / File", value: `${batch.marketplace}  |  ${batch.file_name}` },
    { label: "Tanggal Persetujuan", value: formatDateId(approval.resolved_at) },
    {
      label: "Idempotency Key",
      value: approval.idempotency_key ?? "-",
      mono: true,
    },
  ]);

  const totalOrders = asInt(structured.total_orders, batch.total_orders);
  const grossRevenue = asInt(structured.gross_revenue_idr, batch.gross_revenue_idr);
  const adminLeak = asInt(structured.admin_discount_leakage_idr, 0);
  const codLeak = asInt(structured.cod_return_leakage_idr, 0);
  const shippingLeak = asInt(structured.shipping_discrepancy_idr, 0);
  const totalLeak = asInt(
    structured.total_leakage_idr,
    batch.detected_leakage_idr
  );

  drawSectionHeading(cursor, "2. RINGKASAN FINANSIAL TERVERIFIKASI (INTEGER RUPIAH)");
  drawFinancialSummaryTable(cursor, [
    { label: "Total Pesanan Diaudit", value: `${totalOrders} order` },
    { label: "Omzet Gross Batch", value: formatRupiah(grossRevenue) },
    {
      label: "Kekurangan Diskon Admin UMKM (Permen UMKM 3/2026)",
      value: formatRupiah(adminLeak),
    },
    {
      label: "Beban Berlebih Retur COD",
      value: formatRupiah(codLeak),
    },
    {
      label: "Selisih Ongkos Kirim (Bukti Timbang)",
      value: formatRupiah(shippingLeak),
    },
    {
      label: "TOTAL KLAIM / KEBOCORAN TERDETEKSI",
      value: formatRupiah(totalLeak),
      highlight: true,
    },
  ]);

  drawSectionHeading(cursor, "3. NARASI SURAT BANDING");
  const narrative =
    typeof activePayload.narrative_text === "string" &&
    activePayload.narrative_text.trim()
      ? activePayload.narrative_text
      : "Mohon peninjauan ulang atas selisih potongan penyelesaian transaksi sebagaimana terlampir pada ringkasan audit deterministik.";
  drawWrappedText(cursor, narrative, { size: 9.5, lineHeight: 14.5 });
  cursor.y -= 8;

  if (approval.decision === "EDITED") {
    ensureSpace(cursor, 28);
    drawWrappedText(
      cursor,
      "Catatan: Narasi banding telah melalui penyuntingan manual oleh peninjau (HUMAN_USER). Riwayat perubahan tercatat pada Hash-Chained Audit Trail.",
      { size: 8, lineHeight: 12, color: COLOR_MUTED }
    );
    cursor.y -= 4;
  }

  if (approval.reviewer_note) {
    ensureSpace(cursor, 28);
    drawWrappedText(cursor, `Catatan Peninjau: ${approval.reviewer_note}`, {
      size: 8.5,
      lineHeight: 12.5,
      font: cursor.fontBold,
      color: COLOR_CHARCOAL,
    });
    cursor.y -= 8;
  }

  // Filter non-margin dispute findings for Gate 1 table.
  const disputeFindings = findings.filter(
    (f) => f.finding_type !== "MARGIN_EROSION"
  );

  drawSectionHeading(
    cursor,
    `4. RINCIAN TEMUAN AUDIT (${disputeFindings.length} ITEM)`
  );

  if (disputeFindings.length === 0) {
    drawWrappedText(
      cursor,
      "Tidak ada temuan klaim potongan/ongkir pada batch ini.",
      { size: 9, lineHeight: 13, color: COLOR_MUTED }
    );
  } else {
    // Table header
    const colWidths = [96, 118, 72, 72, 72, CONTENT_WIDTH - 430];
    const headers = ["Order / Resi", "Kategori", "Seharusnya", "Tertagih", "Selisih", "Referensi"];

    const drawFindingsHeader = () => {
      ensureSpace(cursor, 22);
      const yBottom = cursor.y - 16;
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: yBottom,
        width: CONTENT_WIDTH,
        height: 18,
        color: COLOR_CHARCOAL,
      });
      let x = MARGIN_X + 6;
      for (let i = 0; i < headers.length; i += 1) {
        cursor.page.drawText(headers[i], {
          x,
          y: yBottom + 5,
          size: 7.5,
          font: cursor.fontBold,
          color: COLOR_LIME,
        });
        x += colWidths[i];
      }
      cursor.y -= 18;
    };

    drawFindingsHeader();

    for (let idx = 0; idx < disputeFindings.length; idx += 1) {
      const f = disputeFindings[idx];
      if (cursor.y - 24 < FOOTER_MARGIN) {
        cursor.page = cursor.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        drawContinuationHeader(cursor);
        drawFindingsHeader();
      }

      const details = asRecord(f.details);
      const refId = String(
        details.tracking_number ?? details.order_id ?? f.id.slice(0, 8)
      );
      const rowY = cursor.y - 16;
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: rowY,
        width: CONTENT_WIDTH,
        height: 18,
        color: idx % 2 === 0 ? COLOR_WHITE : COLOR_CREAM,
        borderColor: COLOR_BORDER,
        borderWidth: 0.4,
      });

      const cells = [
        { text: refId.slice(0, 18), font: cursor.fontMono },
        { text: findingTypeLabel(f.finding_type).slice(0, 22), font: cursor.fontRegular },
        { text: formatRupiah(f.expected_amount_idr), font: cursor.fontMono },
        { text: formatRupiah(f.actual_amount_idr), font: cursor.fontMono },
        { text: formatRupiah(f.discrepancy_idr), font: cursor.fontMono },
        {
          text: sanitizeWinAnsi(f.regulation_ref ?? "-").slice(0, 18),
          font: cursor.fontRegular,
        },
      ];

      let x = MARGIN_X + 6;
      for (let i = 0; i < cells.length; i += 1) {
        cursor.page.drawText(sanitizeWinAnsi(cells[i].text), {
          x,
          y: rowY + 5,
          size: 7.2,
          font: cells[i].font,
          color: COLOR_INK,
        });
        x += colWidths[i];
      }
      cursor.y -= 18;
    }
    cursor.y -= 14;
  }

  // Signature block
  ensureSpace(cursor, 90);
  cursor.y -= 10;
  cursor.page.drawText(sanitizeWinAnsi(`Bogor/Jakarta, ${formatDateId(approval.resolved_at)}`), {
    x: MARGIN_X,
    y: cursor.y,
    size: 9,
    font: cursor.fontRegular,
    color: COLOR_INK,
  });
  cursor.y -= 14;
  cursor.page.drawText("Hormat kami,", {
    x: MARGIN_X,
    y: cursor.y,
    size: 9,
    font: cursor.fontRegular,
    color: COLOR_INK,
  });
  cursor.y -= 42;
  cursor.page.drawLine({
    start: { x: MARGIN_X, y: cursor.y },
    end: { x: MARGIN_X + 200, y: cursor.y },
    thickness: 0.75,
    color: COLOR_CHARCOAL,
  });
  cursor.y -= 12;
  cursor.page.drawText(sanitizeWinAnsi(storeContext.owner_name), {
    x: MARGIN_X,
    y: cursor.y,
    size: 9,
    font: cursor.fontBold,
    color: COLOR_INK,
  });
  cursor.y -= 11;
  cursor.page.drawText(sanitizeWinAnsi(storeContext.store_name), {
    x: MARGIN_X,
    y: cursor.y,
    size: 8.5,
    font: cursor.fontRegular,
    color: COLOR_MUTED,
  });

  stampFooters(doc, fontRegular, fontBold);
  return doc.save();
}

/**
 * Generates Gate 2 PMK 37/2025 Tax Declaration PDF purely in-memory with pdf-lib.
 */
export async function generateTaxDeclarationPdf(
  input: GenerateTaxDeclarationPdfInput
): Promise<Uint8Array> {
  const { batch, storeContext, approval } = input;
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);

  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const cursor: PdfCursor = {
    doc,
    page,
    y: PAGE_HEIGHT,
    fontRegular,
    fontBold,
    fontMono,
    docTitle: "TAX DECLARATION PMK 37/2025 (GATE 2)",
  };

  drawPrimaryBanner(
    cursor,
    "SETTLEGUARD AI  |  GATE 2 ARTIFACT",
    "SURAT PERNYATAAN OMZET UMKM",
    "Pemenuhan Kewajiban Pelaporan Peredaran Bruto - PMK 37/2025"
  );

  const activePayload = asRecord(
    approval.final_payload ?? approval.proposed_payload
  );
  const editedProfile = asRecord(activePayload.store_profile);
  const structured = asRecord(activePayload.structured_numbers);
  const verifierStatus = asRecord(
    approval.proposed_payload.verifier_status ?? activePayload.verifier_status
  );

  const storeName =
    typeof editedProfile.store_name === "string" && editedProfile.store_name.trim()
      ? editedProfile.store_name.trim()
      : storeContext.store_name;
  const fictionalNpwp =
    typeof editedProfile.fictional_npwp === "string" &&
    editedProfile.fictional_npwp.trim()
      ? editedProfile.fictional_npwp.trim()
      : storeContext.fictional_npwp;
  const ownerName =
    typeof editedProfile.owner_name === "string" && editedProfile.owner_name.trim()
      ? editedProfile.owner_name.trim()
      : storeContext.owner_name;
  const address =
    typeof editedProfile.address === "string" && editedProfile.address.trim()
      ? editedProfile.address.trim()
      : storeContext.address;

  drawVerifierBadge(cursor, verifierStatus, approval.decision);

  drawSectionHeading(cursor, "1. IDENTITAS WAJIB PAJAK / PELAKU UMKM (SINTETIS)");
  drawKeyValueGrid(cursor, [
    { label: "Nama Usaha / Toko", value: storeName },
    { label: "Nama Pemilik", value: ownerName },
    { label: "NPWP Fiktif", value: fictionalNpwp, mono: true },
    { label: "Alamat Usaha", value: address },
    { label: "Batch ID", value: batch.id, mono: true },
    { label: "Tanggal Pernyataan", value: formatDateId(approval.resolved_at) },
    {
      label: "Idempotency Key",
      value: approval.idempotency_key ?? "-",
      mono: true,
    },
  ]);

  const ytdPrior = asInt(
    structured.ytd_prior_revenue_idr,
    storeContext.ytd_prior_revenue_idr
  );
  const batchGross = asInt(
    structured.batch_gross_revenue_idr,
    batch.gross_revenue_idr
  );
  const radarFallback = evaluateTaxThresholdRadar(ytdPrior, batchGross);
  const ytdTotal = asInt(
    structured.ytd_total_revenue_idr,
    radarFallback.ytd_total_revenue_idr
  );
  const threshold = asInt(structured.threshold_idr, PMK37_THRESHOLD_IDR);
  const excess = Math.max(0, ytdTotal - threshold);
  const estimatedPph22 = asInt(
    structured.estimated_pph22_idr,
    Math.floor((excess * PMK37_PPH22_BPS) / 10000)
  );
  const taxStatus = String(structured.tax_status ?? radarFallback.tax_status);

  const statusColor =
    taxStatus === "EXCEEDED_THRESHOLD"
      ? { bg: COLOR_ROSE_BG, text: COLOR_ROSE_TEXT, label: "MELEBIHI AMBANG BATAS (EXCEEDED_THRESHOLD)" }
      : taxStatus === "APPROACHING_THRESHOLD"
        ? { bg: COLOR_AMBER_BG, text: COLOR_AMBER_TEXT, label: "MENDEKATI AMBANG BATAS (APPROACHING_THRESHOLD)" }
        : { bg: COLOR_EMERALD_BG, text: COLOR_EMERALD_TEXT, label: "AMAN / DI BAWAH AMBANG BATAS (SAFE)" };

  drawSectionHeading(
    cursor,
    "2. RINCIAN PEREDARAN BRUTO TAHUNAN (VS AMBANG BATAS Rp500.000.000)"
  );

  ensureSpace(cursor, 28);
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - 16,
    width: CONTENT_WIDTH,
    height: 22,
    color: statusColor.bg,
    borderColor: statusColor.text,
    borderWidth: 0.75,
  });
  cursor.page.drawText(sanitizeWinAnsi(`STATUS PAJAK PMK 37/2025: ${statusColor.label}`), {
    x: MARGIN_X + 10,
    y: cursor.y - 9,
    size: 8.5,
    font: cursor.fontBold,
    color: statusColor.text,
  });
  cursor.y -= 30;

  drawFinancialSummaryTable(cursor, [
    { label: "Omzet YTD Sebelumnya", value: formatRupiah(ytdPrior) },
    { label: "Omzet Gross Batch Ini", value: formatRupiah(batchGross) },
    { label: "Total Omzet Kumulatif YTD", value: formatRupiah(ytdTotal) },
    { label: "Ambang Batas Bebas PPh 22 (PMK 37/2025)", value: formatRupiah(threshold) },
    { label: "Kelebihan di Atas Ambang Batas", value: formatRupiah(excess) },
    {
      label: "ESTIMASI PPh 22 (0,5% / 50 bps atas kelebihan)",
      value: formatRupiah(estimatedPph22),
      highlight: true,
    },
  ]);

  drawSectionHeading(cursor, "3. PERNYATAAN RESMI PELAKU UMKM");
  const narrative =
    typeof activePayload.narrative_text === "string" &&
    activePayload.narrative_text.trim()
      ? activePayload.narrative_text
      : `Dengan ini saya menyatakan bahwa total peredaran bruto kumulatif ${storeName} sampai dengan batch ini adalah ${formatRupiah(ytdTotal)}.`;
  drawWrappedText(cursor, narrative, { size: 9.5, lineHeight: 14.5 });
  cursor.y -= 8;

  if (approval.decision === "EDITED") {
    ensureSpace(cursor, 28);
    drawWrappedText(
      cursor,
      "Catatan: Identitas toko dan/atau teks pernyataan telah melalui penyuntingan manual oleh peninjau (HUMAN_USER). Diff perubahan tercatat di Hash-Chained Audit Trail.",
      { size: 8, lineHeight: 12, color: COLOR_MUTED }
    );
    cursor.y -= 4;
  }

  if (approval.reviewer_note) {
    ensureSpace(cursor, 28);
    drawWrappedText(cursor, `Catatan Peninjau: ${approval.reviewer_note}`, {
      size: 8.5,
      lineHeight: 12.5,
      font: cursor.fontBold,
      color: COLOR_CHARCOAL,
    });
    cursor.y -= 8;
  }

  drawSectionHeading(cursor, "4. PENGESAHAN PERNYATAAN");
  ensureSpace(cursor, 110);
  drawWrappedText(
    cursor,
    "Surat pernyataan ini dihasilkan dari data transaksi yang telah lolos Neuro-Symbolic Verification dengan selisih Rp0 untuk keperluan pelaporan dan simulasi kepatuhan PMK 37/2025.",
    { size: 8.5, lineHeight: 12.5, color: COLOR_MUTED }
  );
  cursor.y -= 14;
  cursor.page.drawText(sanitizeWinAnsi(`Bogor/Jakarta, ${formatDateId(approval.resolved_at)}`), {
    x: MARGIN_X,
    y: cursor.y,
    size: 9,
    font: cursor.fontRegular,
    color: COLOR_INK,
  });
  cursor.y -= 14;
  cursor.page.drawText("Yang menyatakan,", {
    x: MARGIN_X,
    y: cursor.y,
    size: 9,
    font: cursor.fontRegular,
    color: COLOR_INK,
  });
  cursor.y -= 46;
  cursor.page.drawLine({
    start: { x: MARGIN_X, y: cursor.y },
    end: { x: MARGIN_X + 220, y: cursor.y },
    thickness: 0.75,
    color: COLOR_CHARCOAL,
  });
  cursor.y -= 12;
  cursor.page.drawText(sanitizeWinAnsi(ownerName), {
    x: MARGIN_X,
    y: cursor.y,
    size: 9.5,
    font: cursor.fontBold,
    color: COLOR_INK,
  });
  cursor.y -= 12;
  cursor.page.drawText(
    sanitizeWinAnsi(`${storeName}  |  NPWP (Fiktif): ${fictionalNpwp}`),
    {
      x: MARGIN_X,
      y: cursor.y,
      size: 8.5,
      font: cursor.fontRegular,
      color: COLOR_MUTED,
    }
  );

  stampFooters(doc, fontRegular, fontBold);
  return doc.save();
}
