import sharp from "sharp";
import { UploadValidationError } from "./parse";

// Keep human evidence separate from the agent's OCR inputs.
export async function manualPhoto(form: FormData, rows: Record<string, unknown>[]) {
  if (!form.has("photo")) return undefined;
  const file = form.get("photo");
  const order = form.get("photo_order");
  if (!(file instanceof File) || !file.size || typeof order !== "string" || !order.trim() ||
      !rows.some(row => String(row.order_id).trim() === order.trim())) {
    throw new UploadValidationError("Pilih satu foto dan isi ID pesanan yang ada di laporan.");
  }
  if (file.size > 1024 * 1024) throw new UploadValidationError("Foto maksimal 1 MB.", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const jpeg = file.type === "image/jpeg" && bytes.subarray(0, 3).toString("hex") === "ffd8ff";
  const png = file.type === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (!jpeg && !png) throw new UploadValidationError("Jenis dan isi foto harus sesuai JPEG atau PNG.");
  try {
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== (jpeg ? "jpeg" : "png") || (meta.pages ?? 1) !== 1) throw Error();
    // Re-encode pixels only, removing EXIF, coordinates and original filename.
    const data = await image.rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" }).jpeg({ quality: 85 }).toBuffer();
    if (data.length > 1024 * 1024) throw Error();
    return { order_id: order.trim(), url: "data:image/jpeg;base64," + data.toString("base64") };
  } catch {
    throw new UploadValidationError("Foto tidak terbaca atau terlalu besar. Gunakan JPEG atau PNG statis hingga 16 megapiksel.");
  }
}
