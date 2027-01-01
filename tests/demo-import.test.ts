import { afterEach, expect, it, vi } from "vitest";
import { allowsLocalImport } from "@/lib/upload/local-import";

afterEach(() => vi.unstubAllEnvs());

it("keeps custom reports behind the development, opt-in and loopback checks", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SG_LOCAL_IMPORT", "1");
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1:5432/demo_test");
  expect(allowsLocalImport()).toBe(true);

  vi.stubEnv("SG_LOCAL_IMPORT", "0");
  expect(allowsLocalImport()).toBe(false);

  vi.stubEnv("SG_LOCAL_IMPORT", "1");
  for (const url of [undefined, "invalid", "postgresql://remote.invalid/demo_test"]) {
    vi.stubEnv("DATABASE_URL", url);
    expect(allowsLocalImport()).toBe(false);
  }

  vi.stubEnv("DATABASE_URL", "postgresql://localhost/demo_test");
  expect(allowsLocalImport()).toBe(true);
  vi.stubEnv("NODE_ENV", "production");
  expect(allowsLocalImport()).toBe(false);
});
