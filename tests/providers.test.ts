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
