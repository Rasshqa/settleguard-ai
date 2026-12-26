"use client";

export interface ScaleEvidenceParams {
  tracking_number: string;
  courier: string;
  origin_city: string;
  destination_city: string;
  actual_weight_gram: number;
  billed_weight_gram?: number | null;
}

/**
 * Draws a synthetic parcel waybill and digital scale readout PNG data URL
 * so custom-edited shipping test cases show matching visual evidence.
 */
export function generateSyntheticScaleEvidenceDataUrl(
  params: ScaleEvidenceParams
): string {
  if (typeof document === "undefined") {
    return "/demo/evidence-1.png";
  }

  const width = 640;
  const height = 400;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return "/demo/evidence-1.png";
  }

  const actualGram = Math.max(1, Math.trunc(params.actual_weight_gram));
  const actualKg = (actualGram / 1000).toFixed(2);
  const tracking = (params.tracking_number || "SG-UJI-RESI").toUpperCase();
  const courier = (params.courier || "JNE").toUpperCase();
  const route = `${params.origin_city || "Bogor"} -> ${params.destination_city || "Jakarta Selatan"}`;

  // Dark frame background
  ctx.fillStyle = "#1A1A1A";
  ctx.fillRect(0, 0, width, height);

  // Subtle top bar
  ctx.fillStyle = "#232323";
  ctx.fillRect(0, 0, width, 48);
  ctx.fillStyle = "#E2FA84";
  ctx.font = "bold 14px monospace";
  ctx.fillText("BUKTI TIMBANG SIMULASI (SETTLEGUARD)", 24, 30);

  // Waybill card (Warm Cream)
  ctx.fillStyle = "#F7F5EE";
  ctx.fillRect(24, 72, 330, 300);
  ctx.strokeStyle = "#DDD8CA";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 72, 330, 300);

  ctx.fillStyle = "#232323";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("LABEL PENGIRIMAN", 44, 102);
  ctx.fillStyle = "#595852";
  ctx.fillRect(44, 114, 290, 2);

  ctx.fillStyle = "#595852";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("NOMOR RESI", 44, 142);
  ctx.fillStyle = "#1A1A1A";
  ctx.font = "bold 20px monospace";
  ctx.fillText(tracking.slice(0, 20), 44, 170);

  ctx.fillStyle = "#595852";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("KURIR", 44, 208);
  ctx.fillStyle = "#1A1A1A";
  ctx.font = "bold 18px monospace";
  ctx.fillText(courier, 44, 234);

  ctx.fillStyle = "#595852";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("RUTE PENGIRIMAN", 44, 272);
  ctx.fillStyle = "#1A1A1A";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(route.slice(0, 30), 44, 296);

  // Faux barcode bars
  const barcodeY = 318;
  let barX = 44;
  for (let i = 0; i < 36; i += 1) {
    const barW = i % 5 === 0 ? 4 : i % 2 === 0 ? 3 : 1.5;
    if (i % 3 !== 1) {
      ctx.fillStyle = "#1A1A1A";
      ctx.fillRect(barX, barcodeY, barW, 34);
    }
    barX += barW + 4.2;
    if (barX > 325) break;
  }

  // Digital scale unit (Charcoal)
  ctx.fillStyle = "#232323";
  ctx.fillRect(380, 72, 236, 300);
  ctx.strokeStyle = "#595852";
  ctx.lineWidth = 2;
  ctx.strokeRect(380, 72, 236, 300);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("TIMBANGAN DIGITAL", 404, 108);

  // LED readout box
  ctx.fillStyle = "#1A1A1A";
  ctx.fillRect(402, 128, 192, 108);
  ctx.strokeStyle = "#E2FA84";
  ctx.lineWidth = 2;
  ctx.strokeRect(402, 128, 192, 108);

  ctx.fillStyle = "#E2FA84";
  ctx.font = "bold 40px monospace";
  ctx.fillText(`${actualKg} kg`, 418, 184);

  ctx.fillStyle = "#F7F5EE";
  ctx.font = "bold 18px monospace";
  ctx.fillText(`(${actualGram} g)`, 418, 218);

  // Comparison note
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "12px sans-serif";
  ctx.fillText("Berat asli terukur", 404, 274);
  ctx.fillStyle = "#F7F5EE";
  ctx.font = "bold 16px monospace";
  ctx.fillText(`${actualGram} gram`, 404, 298);

  if (typeof params.billed_weight_gram === "number" && params.billed_weight_gram > 0) {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "12px sans-serif";
    ctx.fillText("Berat ditagih kurir", 404, 330);
    ctx.fillStyle = "#F87171";
    ctx.font = "bold 16px monospace";
    ctx.fillText(`${Math.trunc(params.billed_weight_gram)} gram`, 404, 354);
  }

  return canvas.toDataURL("image/png");
}
