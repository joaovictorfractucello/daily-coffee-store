import { describe, expect, it } from "vitest";
import {
  ASAAS_PRODUCTION_URL,
  ASAAS_SANDBOX_URL,
  asaasKeyIssue,
} from "./asaas-environment";

describe("asaasKeyIssue", () => {
  it("accepts a sandbox key with the sandbox URL", () => {
    expect(asaasKeyIssue(ASAAS_SANDBOX_URL, "$aact_hmlg_abc123")).toBeNull();
  });

  it("accepts a production key with the production URL", () => {
    expect(asaasKeyIssue(ASAAS_PRODUCTION_URL, "$aact_prod_abc123")).toBeNull();
  });

  it("refuses a production key with the sandbox URL (and the opposite)", () => {
    expect(asaasKeyIssue(ASAAS_SANDBOX_URL, "$aact_prod_abc123")).toMatch(
      /\$aact_hmlg_/,
    );
    expect(asaasKeyIssue(ASAAS_PRODUCTION_URL, "$aact_hmlg_abc123")).toMatch(
      /\$aact_prod_/,
    );
  });

  it("explains the lost $ (the local .env expands $name)", () => {
    expect(asaasKeyIssue(ASAAS_SANDBOX_URL, "aact_hmlg_abc123")).toMatch(
      /\\\$aact_/,
    );
  });
});
