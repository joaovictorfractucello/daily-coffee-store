import { describe, expect, it } from "vitest";
import {
  cpfField,
  formatOrderCode,
  formatOrderName,
  formatPhone,
  isValidCpf,
  parseOrderCode,
  phoneField,
} from "./checkout-schemas";

describe("isValidCpf", () => {
  it("accepts valid CPFs, with or without mask", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
    expect(isValidCpf("11144477735")).toBe(true);
  });

  it("refuses wrong check digits, wrong length and repeated digits", () => {
    expect(isValidCpf("52998224724")).toBe(false);
    expect(isValidCpf("5299822472")).toBe(false);
    expect(isValidCpf("11111111111")).toBe(false);
    expect(isValidCpf("")).toBe(false);
  });
});

describe("cpfField", () => {
  it("keeps only the digits", () => {
    expect(cpfField.parse(" 529.982.247-25 ")).toBe("52998224725");
  });

  it("does not echo the CPF in the validation error", () => {
    const result = cpfField.safeParse("529.982.247-24");
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain(
      "529.982.247-24",
    );
  });
});

describe("phoneField", () => {
  it("accepts mobile and landline numbers with area code", () => {
    expect(phoneField.parse("(11) 98765-4321")).toBe("11987654321");
    expect(phoneField.parse("11 3456-7890")).toBe("1134567890");
  });

  it("refuses numbers without area code or with an invalid one", () => {
    expect(phoneField.safeParse("98765-4321").success).toBe(false);
    expect(phoneField.safeParse("(01) 98765-4321").success).toBe(false);
    expect(phoneField.safeParse("119876543210").success).toBe(false);
  });
});

describe("formatPhone", () => {
  it("formats mobile and landline numbers", () => {
    expect(formatPhone("11987654321")).toBe("(11) 98765-4321");
    expect(formatPhone("1134567890")).toBe("(11) 3456-7890");
  });
});

describe("order code", () => {
  it("formats the sequential number", () => {
    expect(formatOrderCode(123)).toBe("DC-000123");
    expect(formatOrderName("DC-000123")).toBe("Pedido #123");
    expect(formatOrderCode(1234567)).toBe("DC-1234567");
  });

  it("parses the code back, ignoring case and zeros", () => {
    expect(parseOrderCode("DC-000123")).toBe(123);
    expect(parseOrderCode("dc-123")).toBe(123);
  });

  it("returns null for anything else", () => {
    expect(parseOrderCode("DC-000000")).toBeNull();
    expect(parseOrderCode("123")).toBeNull();
    expect(parseOrderCode("DC-12a")).toBeNull();
    expect(parseOrderCode("DC-1234567890")).toBeNull();
  });
});
