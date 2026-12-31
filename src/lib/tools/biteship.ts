import { recordProviderResult } from "@/lib/tools/provenance";
export interface BiteshipRateResult {
  expected_shipping_idr: number;
  billed_weight_kg: number;
  source: "biteship_live" | "local_fallback";
  courier: string;
  origin_city: string;
  destination_city: string;
}

const BITESHIP_RATES_URL = "https://api.biteship.com/v1/rates/couriers";
const BITESHIP_TIMEOUT_MS = 4000;

const CITY_POSTAL_CODES: Record<string, number> = {
  bogor: 16111,
  jakarta: 10110,
  "jakarta pusat": 10110,
  "jakarta selatan": 12110,
  "jakarta barat": 11410,
  "jakarta timur": 13110,
  "jakarta utara": 14110,
  depok: 16411,
  tangerang: 15111,
  "tangerang selatan": 15411,
  bekasi: 17111,
  bandung: 40111,
  cirebon: 45111,
  semarang: 50132,
  solo: 57111,
  surakarta: 57111,
  yogyakarta: 55111,
  surabaya: 60111,
  malang: 65111,
  denpasar: 80111,
  medan: 20111,
  palembang: 30111,
  makassar: 90111,
};

const JABODETABEK = new Set([
  "bogor",
  "jakarta",
  "jakarta pusat",
  "jakarta selatan",
  "jakarta barat",
  "jakarta timur",
  "jakarta utara",
  "depok",
  "tangerang",
  "tangerang selatan",
  "bekasi",
]);

const WEST_JAVA = new Set(["bandung", "cirebon", "cimahi", "sukabumi", "garut"]);
const CENTRAL_EAST_JAVA = new Set([
  "semarang",
  "solo",
  "surakarta",
  "yogyakarta",
  "surabaya",
  "malang",
  "sidoarjo",
  "kediri",
]);

type CourierKey = "jne" | "jnt" | "sicepat" | "anteraja";

// Deterministic Indonesian per-kg base tariffs (integer Rupiah) by zone:
// [zone1: jabodetabek/same, zone2: west java, zone3: central/east java, zone4: outer islands]
const LOCAL_TARIFF_TABLE: Record<CourierKey, [number, number, number, number]> = {
  jne: [10_000, 14_000, 19_000, 32_000],
  jnt: [10_000, 14_000, 18_000, 30_000],
  sicepat: [9_500, 13_500, 18_000, 29_000],
  anteraja: [9_000, 13_000, 17_500, 28_000],
};

function normalizeCourierKey(courier: string): CourierKey {
  const c = courier.trim().toLowerCase();
  if (c.includes("j&t") || c.includes("jnt")) return "jnt";
  if (c.includes("sicepat") || c.includes("scp")) return "sicepat";
  if (c.includes("anteraja") || c.includes("antar")) return "anteraja";
  return "jne";
}

function getZoneIndex(origin: string, destination: string): 0 | 1 | 2 | 3 {
  const o = origin.trim().toLowerCase();
  const d = destination.trim().toLowerCase();

  if (o === d || (JABODETABEK.has(o) && JABODETABEK.has(d))) {
    return 0;
  }
  if (
    (JABODETABEK.has(o) && WEST_JAVA.has(d)) ||
    (WEST_JAVA.has(o) && JABODETABEK.has(d))
  ) {
    return 1;
  }
  if (
    CENTRAL_EAST_JAVA.has(d) ||
    CENTRAL_EAST_JAVA.has(o) ||
    WEST_JAVA.has(d) ||
    WEST_JAVA.has(o)
  ) {
    return 2;
  }
  return 3;
}

/**
 * Pure integer billed-weight calculation in kilograms (ceiling of grams / 1000, min 1 kg).
 */
export function computeBilledWeightKg(weightGram: number): number {
  const safeGram = Math.max(0, Math.trunc(weightGram));
  if (safeGram === 0) return 1;
  return Math.max(1, Math.floor((safeGram + 999) / 1000));
}

export function calculateLocalCourierRate(
  origin: string,
  destination: string,
  weightGram: number,
  courier: string
): BiteshipRateResult {
  const courierKey = normalizeCourierKey(courier);
  const billed_weight_kg = computeBilledWeightKg(weightGram);
  const zoneIdx = getZoneIndex(origin, destination);
  const ratePerKg = LOCAL_TARIFF_TABLE[courierKey][zoneIdx];

  return {
    expected_shipping_idr: ratePerKg * billed_weight_kg,
    billed_weight_kg,
    source: "local_fallback",
    courier,
    origin_city: origin,
    destination_city: destination,
  };
}

interface BiteshipPricingItem {
  courier_code?: string;
  price?: number;
}

interface BiteshipApiResponse {
  success?: boolean;
  pricing?: BiteshipPricingItem[];
}

/**
 * Checks courier shipping rate via Biteship Sandbox API with a strict 4-second timeout.
 * Falls back seamlessly to the local deterministic tariff table on missing key,
 * timeout, network error, HTTP failure, or empty pricing response.
 */
export async function checkBiteshipRate(
  origin: string,
  destination: string,
  weightGram: number,
  courier: string
) {
  const result = await requestShippingRate(origin, destination, weightGram, courier);
  return recordProviderResult("biteship", result, result.source === "biteship_live");
}

async function requestShippingRate(
  origin: string,
  destination: string,
  weightGram: number,
  courier: string
): Promise<BiteshipRateResult> {
  const localFallback = calculateLocalCourierRate(
    origin,
    destination,
    weightGram,
    courier
  );

  const apiKey = process.env.BITESHIP_API_KEY?.trim();
  if (!apiKey || !Number.isSafeInteger(weightGram) || weightGram < 1 || weightGram > 1_000_000 ||
      !/^(jne|j&t|jnt|sicepat|scp|anteraja|antar)$/i.test(courier.trim())) {
    return localFallback;
  }

  const originPostal =
    CITY_POSTAL_CODES[origin.trim().toLowerCase()];
  const destPostal =
    CITY_POSTAL_CODES[destination.trim().toLowerCase()];
  if (!Number.isInteger(originPostal) || !Number.isInteger(destPostal)) return localFallback;
  const courierCode = normalizeCourierKey(courier);
  const safeWeightGram = Math.max(1, Math.trunc(weightGram));

  try {
    const response = await fetch(BITESHIP_RATES_URL, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        origin_postal_code: originPostal,
        destination_postal_code: destPostal,
        couriers: courierCode,
        items: [
          {
            name: "Paket UMKM SettleGuard",
            value: 100_000,
            weight: safeWeightGram,
            quantity: 1,
          },
        ],
      }),
      signal: AbortSignal.timeout(BITESHIP_TIMEOUT_MS),
    });

    if (!response.ok) {
      return localFallback;
    }

    const data = (await response.json()) as BiteshipApiResponse;
    if (data?.success !== true || !data.pricing || !Array.isArray(data.pricing) || data.pricing.length === 0) {
      return localFallback;
    }

    const validPrices = data.pricing
      .map((item) =>
        item?.courier_code === courierCode && typeof item.price === "number" && Number.isSafeInteger(item.price) && item.price > 0 && item.price <= 1e11
          ? Math.trunc(item.price)
          : null
      )
      .filter((p): p is number => p !== null);

    if (validPrices.length === 0) {
      return localFallback;
    }

    const minPrice = Math.min(...validPrices);
    return {
      expected_shipping_idr: minPrice,
      billed_weight_kg: localFallback.billed_weight_kg,
      source: "biteship_live",
      courier,
      origin_city: origin,
      destination_city: destination,
    };
  } catch {
    console.warn("[biteship] Live rate lookup failed/timed out, using local_fallback");
    return localFallback;
  }
}
