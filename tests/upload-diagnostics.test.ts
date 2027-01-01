import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/audits/upload/route";
import * as rateLimit from "@/lib/rate-limit";

afterEach(() => {
  vi.restoreAllMocks();
});

const sensitiveMessage = "postgres://demo:fixture@localhost/private";

it.each([
  ["42703", "db_schema", "42703"],
  ["42P01", "db_schema", "42P01"],
  ["42P10", "db_schema", "42P10"],
  ["08006", "db_connection", "08006"],
  ["ECONNREFUSED", "db_connection", undefined],
  ["ETIMEDOUT", "db_timeout", undefined],
  [undefined, "db_timeout", undefined, "timeout exceeded when trying to connect"],
  [undefined, "db_timeout", undefined, "Connection terminated due to connection timeout"],
  [undefined, "unknown", undefined, "private data: timeout"],
  ["ALICE", "unknown", undefined],
  ["42703\npassword=fixture", "unknown", undefined],
])("limits upload diagnostics for %s to server-owned fields", async (code, category, sqlstate, message = sensitiveMessage) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = Object.assign(new Error(message), {
    code, detail: "owner@example.invalid", query: "INSERT INTO private_data",
  });
  vi.spyOn(rateLimit, "checkAndConsumeRateLimit").mockRejectedValueOnce(failure);
  const response = await POST(new Request("http://localhost/api/v1/audits/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Correlation-ID": "owner@example.invalid",
      "Idempotency-Key": "private-key",
    },
    body: JSON.stringify({ use_demo: true, preset: "standard" }),
  }));

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Terjadi kesalahan internal saat memproses unggahan." });
  const id = response.headers.get("X-Correlation-ID");
  expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  expect(log.mock.calls).toStrictEqual([[
    "[POST /api/v1/audits/upload]",
    { correlation_id: id, category, ...(sqlstate && { sqlstate }) },
  ]]);
});
