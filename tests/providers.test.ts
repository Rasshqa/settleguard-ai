import { afterEach, expect, it, vi } from "vitest";
import { checkBiteshipRate } from "@/lib/tools/biteship";
import { extractWeighingEvidence } from "@/lib/tools/vision-extractor";
import { draftActionPlansWithGemini, type DraftActionPlansInput } from "@/lib/agent/drafter";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@langchain/google-genai", () => ({
  ChatGoogleGenerativeAI: class { withStructuredOutput() { return { invoke }; } },
}));
afterEach(() => {
  invoke.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const rate = () => checkBiteshipRate("Bogor", "Bandung", 2000, "JNE");
function fallback(result: unknown) {
  expect(result).toMatchObject({
    provenance: {
      correlation_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
      observed_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      outcome: "fallback",
    },
  });
  expect(JSON.stringify(result)).not.toContain("PRIVATE_SENTINEL");
}
it("skips missing credentials and unsupported provider arguments", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("BITESHIP_API_KEY", "");
  const offline = await rate();
  vi.stubEnv("BITESHIP_API_KEY", "stub");
  await checkBiteshipRate("unknown", "Bogor", 100, "JNE");
  await checkBiteshipRate("Bogor", "Bandung", -1, "JNE");
  await checkBiteshipRate("Bogor", "Bandung", 10, "unknown");
  expect(fetch).not.toHaveBeenCalled();
  fallback(offline);
});
it.each([429, 503, 200, 0])("records safe fallback for shipping failure %i", async code => {
  vi.stubEnv("BITESHIP_API_KEY", "stub");
  const fetch = vi.fn();
  if (!code) fetch.mockRejectedValue(new Error("timeout PRIVATE_SENTINEL"));
  else fetch.mockResolvedValue(Response.json({ success: true, pricing: [
    { courier_code: "jne", price: 1.5 }, { courier_code: "jnt", price: 10 },
  ] }, { status: code }));
  vi.stubGlobal("fetch", fetch);
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  const result = await rate();
  expect(result.source).toBe("local_fallback");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  expect(JSON.stringify(log.mock.calls)).not.toContain("PRIVATE_SENTINEL");
  fallback(result);
});
it("does not send arbitrary remote images to Vision", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  const result = await extractWeighingEvidence("https://example.invalid/image.png");
  expect(invoke).not.toHaveBeenCalled();
  fallback(result);
});
it("bounds Vision retry and rejects invalid weights", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  invoke.mockResolvedValue({ weight_gram: 2000000, tracking_number: "A", confidence: 1 });
  const result = await extractWeighingEvidence("/demo/evidence-1.png");
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  fallback(result);
});
it("retries a transient draft failure once and redacts provider errors", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  invoke.mockRejectedValue(new Error("429 PRIVATE_SENTINEL"));
  const result = await draftActionPlansWithGemini({
    findings: [], skuRecommendations: [], storeContext: {}, summary: {}, batch: {},
  } as unknown as DraftActionPlansInput);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  fallback(result);
});

it("does not attribute another parcel's weight to the expected tracking number", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  invoke.mockResolvedValue({ weight_gram: 1100, tracking_number: "OTHER", confidence: 1 });
  const evidence = await extractWeighingEvidence("/demo/evidence-1.png", {
    tracking_number: "SG-JNE-2026-001",
  });
  expect(evidence.source).not.toBe("gemini_vision");
  expect(evidence.tracking_number).toBe("SG-JNE-2026-001");
  fallback(evidence);
});

it("keeps the profile, file name and internal identifiers out of the draft prompt", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  invoke.mockResolvedValue({});
  await draftActionPlansWithGemini({
    findings: [], skuRecommendations: [], summary: { total_orders: 17 },
    batch: { marketplace: "mixed", id: "PRIVATE_SENTINEL", thread_id: "PRIVATE_SENTINEL", file_name: "PRIVATE_SENTINEL" },
    storeContext: { store_name: "PRIVATE_SENTINEL", owner_name: "PRIVATE_SENTINEL" },
  } as unknown as DraftActionPlansInput);
  expect(invoke.mock.calls[0][0]).toContain('"total_orders": 17');
  expect(invoke.mock.calls[0][0]).not.toContain("PRIVATE_SENTINEL");
});

it("accepts a matching tracking number and preserves measured weight", async () => {
  vi.stubEnv("GEMINI_API_KEY", "stub");
  invoke.mockResolvedValue({ weight_gram: 1100, tracking_number: " sg-jne-2026-001 ", confidence: 1 });
  const result = await extractWeighingEvidence("/demo/evidence-1.png");
  expect(result).toMatchObject({ source: "gemini_vision", weight_gram: 1100, provenance: { outcome: "live" } });
});

it("does not substitute a different demo parcel when the provider is offline", async () => {
  vi.stubEnv("GEMINI_API_KEY", "");
  const result = await extractWeighingEvidence("/demo/evidence-1.png", { tracking_number: "OTHER" });
  expect(result).toMatchObject({ source: "fallback_unavailable", weight_gram: 0, tracking_number: "OTHER" });
});
