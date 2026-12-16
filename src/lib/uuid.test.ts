import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createUuid } from "./uuid";

describe("createUuid", () => {
  it("builds a different valid UUID on each call", () => {
    const uuids = Array.from({ length: 50 }, createUuid);

    for (const uuid of uuids)
      expect(z.uuid().safeParse(uuid).success).toBe(true);
    expect(new Set(uuids).size).toBe(uuids.length);
  });
});
