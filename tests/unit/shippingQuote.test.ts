import { describe, expect, it } from "vitest";
import {
  QUOTE_TTL_MS,
  describeShippingMethod,
  normalizeQuantity,
  signShippingQuote,
  verifyShippingQuote,
} from "../../server/shippingQuote";

const secret = "test-secret";
const now = 1_700_000_000_000;
const quote = { price: 23.9, service: "SEDEX", serviceCode: "04014" };
const items = [
  { productId: "wine", quantity: 2 },
  { productId: "beer", quantity: 1 },
];
const token = signShippingQuote(quote, "36015-260", items, secret, now);

describe("signed shipping quotes", () => {
  it("returns the quoted price for the same ZIP code and items", () => {
    expect(verifyShippingQuote(token, "36015260", items, secret, now)).toEqual(
      quote,
    );
  });

  it("ignores item order and how a quantity is split between lines", () => {
    const reordered = [
      { productId: "beer", quantity: 1 },
      { productId: "wine", quantity: 1 },
      { productId: "wine", quantity: 1 },
    ];
    expect(
      verifyShippingQuote(token, "36015260", reordered, secret, now),
    ).toEqual(quote);
  });

  it("rejects a price changed by the browser", () => {
    const [body, signature] = token.split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    const forged = Buffer.from(
      JSON.stringify({ ...payload, price: 0 }),
    ).toString("base64url");
    expect(
      verifyShippingQuote(
        `${forged}.${signature}`,
        "36015260",
        items,
        secret,
        now,
      ),
    ).toBeNull();
  });

  it("rejects another ZIP code, another cart, another secret and expiry", () => {
    const more = [...items, { productId: "whisky", quantity: 1 }];
    expect(verifyShippingQuote(token, "69900000", items, secret, now)).toBeNull();
    expect(verifyShippingQuote(token, "36015260", more, secret, now)).toBeNull();
    expect(verifyShippingQuote(token, "36015260", items, "other", now)).toBeNull();
    expect(
      verifyShippingQuote(
        token,
        "36015260",
        items,
        secret,
        now + QUOTE_TTL_MS + 1,
      ),
    ).toBeNull();
  });

  it.each([undefined, null, 0, "", "abc", "a.b.c", {}])(
    "rejects a malformed token: %j",
    (value) => {
      expect(
        verifyShippingQuote(value, "36015260", items, secret, now),
      ).toBeNull();
    },
  );

  it("does not confuse a kit with a product that has the same id", () => {
    const kit = signShippingQuote(quote, "36015260", [{ kitId: "x" }], secret, now);
    expect(
      verifyShippingQuote(kit, "36015260", [{ productId: "x" }], secret, now),
    ).toBeNull();
  });
});

describe("describeShippingMethod", () => {
  it("keeps the labels the admin already reads", () => {
    expect(describeShippingMethod(quote)).toBe("SEDEX");
    expect(
      describeShippingMethod({ price: 1, service: "Express", serviceCode: "loggi_1" }),
    ).toBe("Loggi - Express");
    expect(
      describeShippingMethod({
        price: 1,
        service: "Jadlog .Package",
        serviceCode: "melhorenvio_3",
      }),
    ).toBe("Melhor Envio - Jadlog .Package [me:3]");
  });
});

describe("normalizeQuantity", () => {
  it.each([
    [2, 2],
    ["3", 3],
    [2.7, 2],
    [0, 1],
    [-5, 1],
    [1000, 99],
    ["abc", 1],
    [undefined, 1],
  ])("turns %j into %i", (input, expected) => {
    expect(normalizeQuantity(input)).toBe(expected);
  });
});
