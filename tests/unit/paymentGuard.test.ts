import { describe, expect, it } from "vitest";
import { findPaymentMismatch, withPaymentLock } from "../../server/paymentGuard";

const record = { externalReference: "ref-1", amount: "149.90" };
const paid = {
  external_reference: "ref-1",
  transaction_amount: 149.9,
  currency_id: "BRL",
};

describe("findPaymentMismatch", () => {
  it("accepts the payment made for this record", () => {
    expect(findPaymentMismatch(paid, record)).toBeNull();
  });

  it("refuses a payment that belongs to another purchase", () => {
    expect(
      findPaymentMismatch({ ...paid, external_reference: "ref-2" }, record),
    ).toBe("reference");
    expect(
      findPaymentMismatch({ ...paid, external_reference: null }, record),
    ).toBe("reference");
  });

  it("refuses a smaller or unknown amount", () => {
    expect(
      findPaymentMismatch({ ...paid, transaction_amount: 149.89 }, record),
    ).toBe("amount");
    expect(
      findPaymentMismatch({ ...paid, transaction_amount: undefined }, record),
    ).toBe("amount");
  });

  it("refuses another currency", () => {
    expect(findPaymentMismatch({ ...paid, currency_id: "ARS" }, record)).toBe(
      "currency",
    );
  });
});

describe("withPaymentLock", () => {
  it("runs tasks for the same payment one at a time", async () => {
    let orders = 0;
    const createOnce = () =>
      withPaymentLock("same", async () => {
        const seen = orders;
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (seen === 0) orders += 1;
      });
    await Promise.all([createOnce(), createOnce(), createOnce()]);
    expect(orders).toBe(1);
  });

  it("keeps working after a task fails", async () => {
    const failing = withPaymentLock("fails", async () => {
      throw new Error("boom");
    });
    const next = withPaymentLock("fails", async () => "ok");
    await expect(failing).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ok");
  });
});
