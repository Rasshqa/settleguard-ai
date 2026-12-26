import fs from "node:fs/promises";
import path from "node:path";
import { HumanMessage } from "@langchain/core/messages";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";
import { SYNTHETIC_EVIDENCE_META } from "@/lib/demo/bundles";

export const WeighingEvidenceZod = z.object({
  weight_gram: z.number().int().positive(),
  tracking_number: z.string(),
  confidence: z.number().min(0).max(1),
});

export interface WeighingEvidenceFallbackMeta {
  tracking_number?: string;
  actual_weight_gram?: number;
  confidence?: number;
}

export interface WeighingEvidenceResult {
  weight_gram: number;
  tracking_number: string;
  confidence: number;
  source: "gemini_vision" | "synthetic_fallback" | "fallback_unavailable";
  fallback_used: boolean;
}

function getMimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

async function resolveImageDataUrl(imageUrl: string): Promise<string> {
  if (imageUrl.startsWith("data:")) {
    return imageUrl;
  }
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
    return imageUrl;
  }
  if (imageUrl.startsWith("/demo/")) {
    const publicDemoRoot = path.resolve(process.cwd(), "public", "demo");
    const fileName = path.basename(imageUrl);
    const resolved = path.resolve(publicDemoRoot, fileName);
    if (!resolved.startsWith(publicDemoRoot + path.sep)) {
      throw new Error("Invalid demo image path");
    }
    const bytes = await fs.readFile(resolved);
    const mime = getMimeTypeForPath(resolved);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }
  throw new Error("Unsupported image URL format for Gemini Vision");
}

function buildFallbackResult(
  imageUrl: string,
  fallbackMeta?: WeighingEvidenceFallbackMeta
): WeighingEvidenceResult {
  const synthetic = SYNTHETIC_EVIDENCE_META[imageUrl];

  if (
    fallbackMeta &&
    typeof fallbackMeta.actual_weight_gram === "number" &&
    fallbackMeta.actual_weight_gram > 0
  ) {
    return {
      weight_gram: Math.trunc(fallbackMeta.actual_weight_gram),
      tracking_number:
        (fallbackMeta.tracking_number ?? synthetic?.tracking_number ?? "").trim(),
      confidence:
        typeof fallbackMeta.confidence === "number"
          ? Math.max(0, Math.min(1, fallbackMeta.confidence))
          : synthetic?.confidence ?? 0.95,
      source: "synthetic_fallback",
      fallback_used: true,
    };
  }

  if (synthetic) {
    return {
      weight_gram: synthetic.actual_weight_gram,
      tracking_number: synthetic.tracking_number,
      confidence: synthetic.confidence,
      source: "synthetic_fallback",
      fallback_used: true,
    };
  }

  return {
    weight_gram: 0,
    tracking_number: (fallbackMeta?.tracking_number ?? "").trim(),
    confidence: 0,
    source: "fallback_unavailable",
    fallback_used: true,
  };
}

/**
 * Extracts parcel tracking number and actual scale weight (grams) from a
 * Shipping Evidence image using Gemini 2.5 Flash Vision with strict Zod output.
 * Retries once on transient errors and degrades gracefully without throwing.
 */
export async function extractWeighingEvidence(
  imageUrl: string,
  fallbackMeta?: WeighingEvidenceFallbackMeta
): Promise<WeighingEvidenceResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !imageUrl?.trim()) {
    return buildFallbackResult(imageUrl, fallbackMeta);
  }

  try {
    const resolvedUrl = await resolveImageDataUrl(imageUrl.trim());
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const model = new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey,
      temperature: 0,
      maxRetries: 0,
    });

    const structuredModel = model.withStructuredOutput(WeighingEvidenceZod);
    const message = new HumanMessage({
      content: [
        {
          type: "text",
          text: "Read this parcel waybill and digital scale Shipping Evidence photo. Extract the tracking number (tracking_number), actual measured weight in integer grams (weight_gram), and confidence between 0 and 1. Convert kg to grams if displayed in kg.",
        },
        {
          type: "image_url",
          image_url: resolvedUrl,
        },
      ],
    });

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const rawExtracted = await structuredModel.invoke([message]);
        const parsed = WeighingEvidenceZod.safeParse(rawExtracted);
        if (!parsed.success) {
          throw new Error(
            `Gemini Vision output failed schema validation: ${parsed.error.message}`
          );
        }
        const extracted = parsed.data;
        return {
          weight_gram: Math.trunc(extracted.weight_gram),
          tracking_number: extracted.tracking_number.trim(),
          confidence: extracted.confidence,
          source: "gemini_vision",
          fallback_used: false,
        };
      } catch (err) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }
        console.warn(
          "[vision-extractor] Gemini Vision failed after retry, using fallback:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  } catch (err) {
    console.warn(
      "[vision-extractor] Image read/Vision setup failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
  }

  return buildFallbackResult(imageUrl, fallbackMeta);
}
