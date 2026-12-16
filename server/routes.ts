import type { Express } from "express";
import { createServer, type Server } from "http";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import passport from "./auth";
import { storage } from "./storage";
import {
  requireAuth,
  requireAdmin,
  loginRateLimiter,
  forgotPasswordRateLimiter,
  registerRateLimiter,
  couponValidateRateLimiter,
  tokenRateLimiter,
  resendVerificationRateLimiter,
  shippingRateLimiter,
  preferenceRateLimiter,
  paymentVerifyRateLimiter,
  webhookRateLimiter,
  supportRateLimiter,
} from "./middleware";
import { findPaymentMismatch, withPaymentLock } from "./paymentGuard";
import { getAppSecret, getPublicBaseUrl } from "./security";
import {
  describeShippingMethod,
  normalizeQuantity,
  signShippingQuote,
  verifyShippingQuote,
} from "./shippingQuote";
import {
  insertGroupSchema,
  insertCollectionSchema,
  insertProductSchema,
  insertAddressSchema,
  insertCouponSchema,
  insertKitSchema,
  insertKitItemSchema,
  type Order,
  type Payment,
  type Product,
} from "@shared/schema";
import { z } from "zod";
import {
  createPaymentPreference,
  getPaymentDetails,
  isMercadoPagoConfigured,
  searchPaymentsByExternalReference,
} from "./mercadopago";
import { calculateShipping, calculatePackageDimensions } from "./correios";
import { isLoggiEnabled, getLoggiQuote, createLoggiShipment, getLoggiLabel, getLoggiTracking } from "./loggi";
import {
  isMelhorEnvioEnabled,
  getMelhorEnvioQuote,
  addToMelhorEnvioCart,
  checkoutMelhorEnvioCart,
  generateMelhorEnvioLabel,
  printMelhorEnvioLabel,
  getMelhorEnvioTracking,
  cancelMelhorEnvioShipment,
  buildMelhorEnvioTrackingUrl,
} from "./melhorenvio";
import { registerObjectStorageRoutes } from "./replit_integrations/object_storage";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusUpdateEmail,
  sendAdminNewOrderEmail,
  getStatusInfo,
  sendSupportMessageEmail,
  sendLowStockAlert,
} from "./email";

const generateToken = (): string => crypto.randomBytes(32).toString("hex");

const formatCurrency = (value: number | string): string => {
  const numValue = typeof value === "string" ? parseFloat(value) : value;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(numValue);
};

const triggerLowStockAlerts = async (storage: any): Promise<void> => {
  try {
    const lowStockProducts = await storage.getLowStockProducts();
    if (lowStockProducts.length === 0) return;
    const admins = await storage.getAdminUsers();
    for (const admin of admins) {
      await sendLowStockAlert(admin.email, lowStockProducts.map((p: any) => ({
        name: p.name,
        currentStock: p.stock,
        minStock: p.minStock,
      })));
    }
    for (const p of lowStockProducts) {
      await storage.markStockAlertSent(p.id);
    }
  } catch (err) {
    console.error('Error triggering low stock alerts:', err);
  }
};

// ─── Promotion helpers ────────────────────────────────────────────────────────

async function fetchActivePromos() {
  const now = new Date();
  const all = await storage.getAllPromotions();
  return all.filter(
    (p) =>
      p.isActive &&
      new Date(p.startDate) <= now &&
      new Date(p.endDate) >= now,
  );
}

function calcCashbackPct(
  product: { id: string; collectionId: string | null },
  cashbackRules: any[],
  collectionGroupMap: Record<string, string>,
): number {
  const groupId = product.collectionId ? collectionGroupMap[product.collectionId] : null;
  // Hierarchy: group > collection > product
  if (groupId) {
    const rule = cashbackRules.find(r => r.targetType === 'group' && r.targetId === groupId);
    if (rule) return parseFloat(rule.percentage);
  }
  const collRule = cashbackRules.find(r => r.targetType === 'collection' && r.targetId === product.collectionId);
  if (collRule) return parseFloat(collRule.percentage);
  const prodRule = cashbackRules.find(r => r.targetType === 'product' && r.targetId === product.id);
  if (prodRule) return parseFloat(prodRule.percentage);
  return 0;
}

/** Returns the price to display/use as the base for a product.
 *  If the product has sizePrices, the first entry is the canonical display price.
 *  selectedSize overrides this when computing cart/checkout prices.
 */
function getProductDisplayPrice(
  product: { price: string; sizePrices?: string | null },
  selectedSize?: string | null,
): number {
  if (product.sizePrices) {
    try {
      const sp = JSON.parse(product.sizePrices) as Record<string, string>;
      if (selectedSize && sp[selectedSize] && sp[selectedSize] !== '') {
        return parseFloat(sp[selectedSize]);
      }
      // First variation is the canonical display price
      const firstKey = Object.keys(sp)[0];
      if (firstKey && sp[firstKey] && sp[firstKey] !== '') {
        return parseFloat(sp[firstKey]);
      }
    } catch { /* ignore */ }
  }
  return parseFloat(product.price);
}

function calcEffectivePrice(
  product: { id: string; price: string; collectionId: string | null; sizePrices?: string | null },
  activePromos: any[],
  collectionGroupMap: Record<string, string>,
  selectedSize?: string | null,
): { effectivePrice: number; promoLabel: string | null; promoDiscountType: string | null; promoDiscountValue: string | null; displayPrice: number } {
  const original = getProductDisplayPrice(product, selectedSize);
  const groupId = product.collectionId
    ? collectionGroupMap[product.collectionId]
    : null;

  const applicable = activePromos.filter((p) => {
    if (p.targetType === "all") return true;
    if (p.targetType === "product" && p.targetId === product.id) return true;
    if (
      p.targetType === "collection" &&
      p.targetId === product.collectionId
    )
      return true;
    if (p.targetType === "group" && p.targetId === groupId) return true;
    return false;
  });

  if (!applicable.length) return { effectivePrice: original, promoLabel: null, promoDiscountType: null, promoDiscountValue: null, displayPrice: original };

  let bestPrice = original;
  let bestPromo: any = null;

  for (const promo of applicable) {
    const disc =
      promo.discountType === "percentage"
        ? original * (1 - parseFloat(promo.discountValue) / 100)
        : Math.max(0, original - parseFloat(promo.discountValue));
    if (disc < bestPrice) {
      bestPrice = disc;
      bestPromo = promo;
    }
  }

  if (!bestPromo) return { effectivePrice: original, promoLabel: null, promoDiscountType: null, promoDiscountValue: null, displayPrice: original };

  const label =
    bestPromo.discountType === "percentage"
      ? `${parseFloat(bestPromo.discountValue).toFixed(0)}% OFF`
      : `R$ ${parseFloat(bestPromo.discountValue)
          .toFixed(2)
          .replace(".", ",")} OFF`;

  return {
    effectivePrice: Math.round(bestPrice * 100) / 100,
    promoLabel: label,
    promoDiscountType: bestPromo.discountType,
    promoDiscountValue: bestPromo.discountValue,
    displayPrice: original,
  };
}

async function resolveKitPrice(kitId: string, storage: any): Promise<{ price: number; name: string; image: string | null } | null> {
  const kit = await storage.getKit(kitId);
  if (!kit) return null;
  const promoPrice = kit.promotionPrice ? parseFloat(kit.promotionPrice) : null;
  const basePrice = parseFloat(kit.price);
  return {
    price: promoPrice && promoPrice > 0 ? promoPrice : basePrice,
    name: kit.name,
    image: kit.image,
  };
}

// ─────────────────────────────────────────────────────────────────────────────

const formatDate = (date: Date): { date: string; time: string } => {
  return {
    date: new Intl.DateTimeFormat("pt-BR").format(date),
    time: new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date),
  };
};

const getPaymentMethodText = (method: string): string => {
  const methods: Record<string, string> = {
    credit_card: "Cartão de Crédito",
    debit_card: "Cartão de Débito",
    pix: "PIX",
    boleto: "Boleto",
    mercadopago: "Mercado Pago",
  };
  return methods[method] || method || "Não especificado";
};

const sendOrderNotifications = async (
  orderId: string,
  baseUrl: string,
  isNewOrder: boolean = true,
  oldStatus?: string,
) => {
  try {
    const order = await storage.getOrder(orderId);
    if (!order) return;

    const items = await storage.getOrderItems(orderId);
    const statusInfo = getStatusInfo(order.status);

    const formattedItems = items.map((item) => ({
      name: item.productName,
      size: item.selectedSize || "Único",
      quantity: item.quantity,
      priceFormatted: formatCurrency(parseFloat(item.price) * item.quantity),
    }));

    const customerEmail = order.shippingEmail;
    const customerName = order.shippingName;

    const subtotal = items.reduce(
      (sum, item) => sum + parseFloat(item.price) * item.quantity,
      0,
    );
    const shipping = parseFloat(order.shippingCost || "0");
    const discount = parseFloat(order.discountAmount || "0");
    const total = parseFloat(order.totalAmount);

    if (isNewOrder) {
      await sendOrderConfirmationEmail(customerEmail, {
        customerName,
        orderNumber: order.orderNumber || order.id.slice(0, 8).toUpperCase(),
        statusClass: statusInfo.class,
        statusText: statusInfo.text,
        items: formattedItems,
        subtotal: formatCurrency(subtotal),
        discount: discount > 0 ? formatCurrency(discount) : undefined,
        couponCode: order.couponCode || undefined,
        shipping: shipping > 0 ? formatCurrency(shipping) : "Grátis",
        shippingMethod: order.shippingMethod || "Padrão",
        total: formatCurrency(total),
        shippingName: customerName,
        shippingAddress: order.shippingAddress,
        shippingCity: order.shippingCity,
        shippingZip: order.shippingZip,
        shippingPhone: order.shippingPhone || undefined,
        paymentMethod: getPaymentMethodText(order.paymentMethod || ""),
        orderUrl: `${baseUrl}/pedidos`,
      });

      const admins = await storage.getAdminUsers();
      const { date, time } = formatDate(order.createdAt || new Date());

      for (const admin of admins) {
        await sendAdminNewOrderEmail(admin.email, {
          orderNumber: order.orderNumber || order.id.slice(0, 8).toUpperCase(),
          total: formatCurrency(total),
          statusClass: statusInfo.class,
          statusText: statusInfo.text,
          paymentMethod: getPaymentMethodText(order.paymentMethod || ""),
          customerName,
          customerEmail,
          customerPhone: order.shippingPhone || undefined,
          shippingName: customerName,
          shippingAddress: order.shippingAddress,
          shippingCity: order.shippingCity,
          shippingZip: order.shippingZip,
          shippingPhone: order.shippingPhone || undefined,
          items: formattedItems,
          subtotal: formatCurrency(subtotal),
          discount: discount > 0 ? formatCurrency(discount) : undefined,
          couponCode: order.couponCode || undefined,
          shipping: shipping > 0 ? formatCurrency(shipping) : "Grátis",
          shippingMethod: order.shippingMethod || "Padrão",
          adminUrl: `${baseUrl}/admin/pedidos`,
          orderDate: date,
          orderTime: time,
        });
      }
    } else if (oldStatus !== order.status) {
      await sendOrderStatusUpdateEmail(customerEmail, {
        customerName,
        orderNumber: order.orderNumber || order.id.slice(0, 8).toUpperCase(),
        statusTitle: statusInfo.title,
        statusMessage: statusInfo.message,
        statusIcon: statusInfo.icon,
        statusClass: statusInfo.class,
        statusText: statusInfo.text,
        trackingCode: order.trackingCode || undefined,
        trackingUrl: (() => {
          if ((order as any).melhorEnvioCartId || (order.shippingMethod || "").toLowerCase().includes("melhor envio")) {
            const ref = (order as any).melhorEnvioProtocol || order.trackingCode;
            if (ref) return buildMelhorEnvioTrackingUrl(ref);
          }
          return order.trackingCode
            ? `https://www.linkcorreios.com.br/?id=${order.trackingCode}`
            : undefined;
        })(),
        orderUrl: `${baseUrl}/pedidos`,
      });
    }
  } catch (error) {
    console.error("Error sending order notifications:", error);
  }
};

const sendSupportNotification = async (
  ticketId: string,
  messageId: string,
  type: "new_ticket" | "new_message",
  baseUrl: string,
) => {
  try {
    const ticket = await storage.getSupportTicket(ticketId);
    if (!ticket) return;

    const messages = await storage.getTicketMessages(ticketId);
    const latestMessage = messages.find((m) => m.id === messageId);
    if (!latestMessage) return;

    const isNewTicket = type === "new_ticket";
    const emailData = {
      ticketId: ticket.id.slice(0, 8).toUpperCase(),
      ticketSubject: ticket.subject,
      senderName: latestMessage.senderName,
      senderEmail: latestMessage.senderEmail,
      messageContent: latestMessage.message,
      isNewTicket,
      ticketUrl: "",
    };

    // Notification logic: always send to the recipient, not the sender
    if (latestMessage.senderType === "customer") {
      // Message from customer -> notify admins
      const admins = await storage.getAdminUsers();
      for (const admin of admins) {
        await sendSupportMessageEmail(admin.email, {
          ...emailData,
          ticketUrl: `${baseUrl}/admin/support/${ticket.id}`,
        });
      }
    } else if (latestMessage.senderType === "admin") {
      // Message from admin -> notify customer
      await sendSupportMessageEmail(ticket.customerEmail, {
        ...emailData,
        ticketUrl: `${baseUrl}/account/support?ticket=${ticket.id}`,
      });
    }

    console.log(`Support notification sent for ticket ${ticketId}`);
  } catch (error) {
    console.error("Error sending support notification:", error);
  }
};

// ─── Payment → order ──────────────────────────────────────────────────────────

type GatewaySnapshot = {
  id?: string | number | null;
  status?: string | null;
  status_detail?: string | null;
  payment_method_id?: string | null;
  payment_type_id?: string | null;
  transaction_amount?: number | null;
  currency_id?: string | null;
  external_reference?: string | null;
  payer?: { email?: string | null } | null;
};

type SettleResult =
  | { outcome: "not_found" | "mismatch" | "incomplete" }
  | { outcome: "not_approved"; status: string }
  | { outcome: "order"; order: Order; created: boolean };

const savedAmount = (value: unknown, fallback = 0): number =>
  typeof value === "number" && value >= 0 ? value : fallback;

/**
 * Applies what Mercado Pago reports to our payment record and, once it is
 * approved, creates the order exactly once. Shared by the webhook and by the
 * "success" page, which usually arrive at the same time.
 */
async function settlePayment(
  recordId: string,
  gateway: GatewaySnapshot | null,
): Promise<SettleResult> {
  return withPaymentLock(recordId, async () => {
    let payment = await storage.getPayment(recordId);
    if (!payment) return { outcome: "not_found" };

    if (gateway) {
      const mismatch = findPaymentMismatch(gateway, payment);
      if (mismatch) {
        console.error(
          `[payments] Mercado Pago payment ${gateway.id} refused for record ${payment.id}: ${mismatch} does not match`,
        );
        return { outcome: "mismatch" };
      }

      // A buyer may have several attempts for the same record. A late notice
      // about a refused attempt must not undo the one that was approved.
      const staleAttempt =
        payment.status === "approved" &&
        gateway.status !== "approved" &&
        !!payment.mercadoPagoId &&
        payment.mercadoPagoId !== String(gateway.id);

      if (!staleAttempt) {
        payment =
          (await storage.updatePayment(payment.id, {
            mercadoPagoId: gateway.id ? String(gateway.id) : null,
            status: gateway.status || "unknown",
            statusDetail: gateway.status_detail || null,
            paymentMethod: gateway.payment_method_id || null,
            paymentType: gateway.payment_type_id || null,
            payerEmail: gateway.payer?.email || payment.payerEmail,
          })) ?? payment;
      }
    }

    if (payment.orderId) {
      const existing = await storage.getOrder(payment.orderId);
      if (existing) {
        // Only a still-pending order moves forward. Repeated notifications must
        // not pull a shipped order back to "processing" or resend e-mails.
        if (payment.status === "approved" && existing.status === "pending") {
          const updated = await storage.updateOrderStatus(
            existing.id,
            "processing",
          );
          sendOrderNotifications(existing.id, getPublicBaseUrl(), true).catch(
            console.error,
          );
          return { outcome: "order", order: updated ?? existing, created: false };
        }
        return { outcome: "order", order: existing, created: false };
      }
    }

    if (payment.status !== "approved") {
      return { outcome: "not_approved", status: payment.status };
    }

    const order = await createOrderFromPayment(payment);
    return order
      ? { outcome: "order", order, created: true }
      : { outcome: "incomplete" };
  });
}

/** Builds the order from the data saved when the buyer started the payment. */
async function createOrderFromPayment(payment: Payment): Promise<Order | null> {
  if (!payment.pendingOrderData) {
    console.error(`[payments] ${payment.id} approved without order data`);
    return null;
  }

  let pending: any;
  try {
    pending = JSON.parse(payment.pendingOrderData);
  } catch {
    console.error(`[payments] ${payment.id} has unreadable order data`);
    return null;
  }

  const { shippingInfo, items, fiscalData } = pending;
  if (!shippingInfo || !Array.isArray(items) || items.length === 0) {
    console.error(`[payments] ${payment.id} has incomplete order data`);
    return null;
  }

  // Prices were computed by this server (promotions included) when the buyer
  // started the payment, so they are reused instead of today's catalog price.
  let itemsTotal = 0;
  const orderItems: Array<{
    orderId: string;
    productId: string;
    productName: string;
    quantity: number;
    price: string;
    selectedSize: string | null;
  }> = [];
  for (const item of items) {
    const product = await storage.getProduct(item.productId);
    if (!product) {
      console.error(
        `[payments] ${payment.id} approved but product ${item.productId} no longer exists`,
      );
      return null;
    }
    const quantity = normalizeQuantity(item.quantity);
    const price = parseFloat(item.price || product.price);
    itemsTotal += price * quantity;
    orderItems.push({
      orderId: "",
      productId: product.id,
      productName: item.productName || product.name,
      quantity,
      price: price.toFixed(2),
      selectedSize: item.selectedSize || null,
    });
  }

  const subtotal = savedAmount(pending.subtotal) || itemsTotal;
  const couponDiscount = savedAmount(pending.discountAmount);
  const cashbackDiscount = savedAmount(pending.cashbackDiscount);
  const referralReward = savedAmount(pending.referralRewardAmount);
  const referredDiscount = savedAmount(pending.referredDiscount);
  const totalDiscount =
    couponDiscount + cashbackDiscount + referralReward + referredDiscount;
  const shippingCost = savedAmount(pending.shippingCost, 25);
  const total = Math.max(0, subtotal - totalDiscount + shippingCost);

  const ownerId: string | null = pending.userId || payment.userId || null;
  // A guest order still earns cashback when its e-mail belongs to an account
  // that proved it owns that address.
  let rewardUserId = ownerId;
  if (!rewardUserId && shippingInfo.shippingEmail) {
    const byEmail = await storage.getUserByEmail(shippingInfo.shippingEmail);
    if (byEmail?.emailVerified) rewardUserId = byEmail.id;
  }

  const orderData: any = {
    orderNumber: `${(process.env.ORDER_PREFIX || "EG").toUpperCase()}${Date.now().toString(36).toUpperCase()}`,
    totalAmount: total.toFixed(2),
    subtotalAmount: subtotal.toFixed(2),
    discountAmount: totalDiscount.toFixed(2),
    couponDiscountAmount: couponDiscount.toFixed(2),
    cashbackDiscountAmount: cashbackDiscount.toFixed(2),
    referralDiscountAmount: referralReward.toFixed(2),
    referredDiscountAmount: referredDiscount.toFixed(2),
    couponCode: pending.couponCode || null,
    status: "processing",
    shippingName: shippingInfo.shippingName,
    shippingEmail: shippingInfo.shippingEmail,
    shippingAddress: shippingInfo.shippingAddress,
    shippingCity: shippingInfo.shippingCity,
    shippingZip: shippingInfo.shippingZip,
    shippingCountry: shippingInfo.shippingCountry,
    shippingPhone: shippingInfo.shippingPhone || null,
    shippingCost: shippingCost.toFixed(2),
    shippingMethod: pending.shippingMethod || "Padrão",
    paymentMethod: payment.paymentMethod || "mercadopago",
    fiscalPersonType: fiscalData?.personType || null,
    fiscalCpf: fiscalData?.cpf || null,
    fiscalCnpj: fiscalData?.cnpj || null,
    fiscalRazaoSocial: fiscalData?.razaoSocial || null,
    fiscalInscricaoEstadual: fiscalData?.inscricaoEstadual || null,
  };

  const order = ownerId
    ? await storage.createOrder({ ...orderData, userId: ownerId }, orderItems)
    : await storage.createGuestOrder(orderData, orderItems);
  await storage.updatePayment(payment.id, { orderId: order.id });

  // The order exists from here on: a failure in any follow-up below is logged
  // but must never make the purchase look like it failed.
  const followUp = async (label: string, task: () => Promise<unknown>) => {
    try {
      await task();
    } catch (error) {
      console.error(`[payments] order ${order.id}: ${label} failed`, error);
    }
  };

  if (ownerId) {
    await followUp("clear cart", () => storage.clearCart(ownerId));
  }

  const sized = orderItems.filter((item) => item.selectedSize);
  if (sized.length > 0) {
    await followUp("decrement variation stock", () =>
      storage.decrementSizeStock(
        sized.map((item) => ({
          productId: item.productId,
          size: item.selectedSize!,
          quantity: item.quantity,
        })),
      ),
    );
  }
  for (const item of orderItems) {
    if (item.selectedSize) continue;
    await followUp("decrement stock", () =>
      storage.decrementSimpleProductStock(item.productId, item.quantity),
    );
  }
  triggerLowStockAlerts(storage).catch(console.error);

  if (pending.couponId) {
    await followUp("count coupon use", () =>
      storage.incrementCouponUsage(pending.couponId),
    );
    if (couponDiscount > 0) {
      await followUp("record coupon redemption", () =>
        storage.createCouponRedemption({
          couponId: pending.couponId,
          orderId: order.id,
          userId: ownerId,
          discountAmount: couponDiscount.toFixed(2),
          orderTotalBeforeDiscount: subtotal.toFixed(2),
        }),
      );
    }
  }

  if (cashbackDiscount > 0 && ownerId) {
    await followUp("debit cashback", async () => {
      await storage.addCashbackTransaction({
        userId: ownerId,
        orderId: order.id,
        type: "spent",
        amount: String(cashbackDiscount),
        description: `Cashback usado no pedido #${order.orderNumber}`,
      });
      await storage.updateUserCashbackBalance(ownerId, -cashbackDiscount);
    });
  }

  if (pending.referralRewardId && referralReward > 0) {
    await followUp("use referral reward", () =>
      storage.useReferralReward(pending.referralRewardId, order.id),
    );
  }

  if (rewardUserId) {
    const userId = rewardUserId;
    await followUp("credit cashback", () =>
      storage.creditCashbackForOrder(order.id, userId),
    );
    if (pending.referralCode) {
      await followUp("process referral", () =>
        storage.processReferralForOrder(
          order.id,
          pending.referralCode,
          shippingInfo.shippingEmail,
          userId,
          total,
        ),
      );
    }
  }

  sendOrderNotifications(order.id, getPublicBaseUrl(), true).catch(
    console.error,
  );
  console.log(`[payments] order ${order.id} created from payment ${payment.id}`);
  return order;
}

/** Orders and payments made with an e-mail belong to whoever proved they own it. */
function ownsRecord(
  user: any,
  ownerId: string | null | undefined,
  email: string | null | undefined,
): boolean {
  if (!user) return false;
  if (ownerId && ownerId === user.id) return true;
  return (
    !!user.emailVerified &&
    !!email &&
    email.toLowerCase() === user.email?.toLowerCase()
  );
}

const verifiedEmail = (user: any): string | undefined =>
  user?.emailVerified ? user.email : undefined;

const shortText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z.string().trim().max(max).nullish().transform((value) => value || null);

const checkoutShippingSchema = z.object({
  shippingName: shortText(200),
  shippingEmail: z.string().trim().email().max(254),
  shippingAddress: shortText(500),
  shippingCity: shortText(120),
  shippingZip: z
    .string()
    .trim()
    .max(12)
    .refine((value) => value.replace(/\D/g, "").length === 8),
  shippingCountry: z.string().trim().max(60).default("Brasil"),
  shippingPhone: optionalText(30),
});

const checkoutFiscalSchema = z
  .object({
    personType: z.enum(["PF", "PJ"]).nullish(),
    cpf: optionalText(20),
    cnpj: optionalText(20),
    razaoSocial: optionalText(300),
    inscricaoEstadual: optionalText(100),
  })
  .nullish();

/** True when the product has variations and this is not one of them. */
function isUnknownVariation(product: Product, selectedSize: unknown): boolean {
  if (!selectedSize) return false;
  if (typeof selectedSize !== "string") return true;
  const known = new Set<string>();
  for (const source of [product.sizes, product.sizePrices]) {
    if (!source) continue;
    try {
      const parsed = typeof source === "string" ? JSON.parse(source) : source;
      const keys = Array.isArray(parsed) ? parsed : Object.keys(parsed);
      keys.forEach((key: unknown) => known.add(String(key)));
    } catch {
      /* ignore malformed catalog data */
    }
  }
  return known.size > 0 && !known.has(selectedSize);
}

const registerSchema = z.object({
  email: z.string({ required_error: "Informe seu e-mail" }).trim().email("Informe um e-mail válido").max(254),
  password: z
    .string({ required_error: "Informe uma senha" })
    .min(6, "A senha deve ter no mínimo 6 caracteres")
    .max(200, "A senha é longa demais"),
  name: z.string().trim().max(200).nullish(),
});

const supportTicketSchema = z.object({
  subject: shortText(200),
  message: shortText(5000),
  orderId: z.string().trim().max(64).nullish(),
});

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  registerObjectStorageRoutes(app);

  app.post("/api/auth/register", registerRateLimiter, async (req, res, next) => {
    try {
      const { email, password, name } = registerSchema.parse(req.body);

      const existingUser = await storage.getUserByEmail(email);
      if (existingUser) {
        return res.status(400).json({ error: "Este e-mail já está cadastrado" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const verificationToken = generateToken();
      const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

      // Always set role to "customer" on self-registration — never allow client to set role
      const user = await storage.createUser({
        email,
        password: hashedPassword,
        name,
        role: "customer",
      });

      await storage.updateUserEmailVerification(user.id, {
        emailVerificationToken: verificationToken,
        emailVerificationExpires: verificationExpires,
      });

      const baseUrl = getPublicBaseUrl(req);
      const verificationUrl = `${baseUrl}/verificar-email?token=${verificationToken}`;

      await sendVerificationEmail(email, {
        name: name || "Cliente",
        verificationUrl,
      });

      req.login(user, (err) => {
        if (err) return next(err);
        res.json({
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailVerified: false,
          message:
            "Conta criada com sucesso. Verifique seu e-mail para ativar sua conta.",
        });
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors[0]?.message || "Dados inválidos" });
      }
      next(error);
    }
  });

  app.post("/api/auth/login", loginRateLimiter, (req, res, next) => {
    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) return next(err);
      if (!user) {
        return res
          .status(401)
          .json({ error: info?.message || "E-mail ou senha incorretos" });
      }

      req.login(user, (err) => {
        if (err) return next(err);
        res.json({
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          emailVerified: user.emailVerified,
        });
      });
    })(req, res, next);
  });

  app.post("/api/auth/logout", (req, res) => {
    req.logout((err) => {
      if (err) {
        return res.status(500).json({ error: "Logout failed" });
      }
      res.json({ message: "Logged out successfully" });
    });
  });

  app.post("/api/auth/verify-email", tokenRateLimiter, async (req, res, next) => {
    try {
      const { token } = req.body;

      if (!token || typeof token !== "string") {
        return res
          .status(400)
          .json({ error: "Token de verificação é obrigatório" });
      }

      const user = await storage.getUserByVerificationToken(token);

      if (!user) {
        return res.status(400).json({ error: "Token de verificação inválido" });
      }

      if (
        user.emailVerificationExpires &&
        new Date() > user.emailVerificationExpires
      ) {
        return res
          .status(400)
          .json({ error: "Token de verificação expirado. Solicite um novo." });
      }

      await storage.updateUserEmailVerification(user.id, {
        emailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });

      // Guest orders placed with this e-mail only join the account now that the
      // customer proved the address is theirs.
      await storage
        .linkGuestOrdersToUser(user.email, user.id)
        .catch((e) => console.error("Error linking guest orders:", e));

      res.json({ message: "E-mail verificado com sucesso!" });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/resend-verification", resendVerificationRateLimiter, async (req, res, next) => {
    try {
      const sessionUser = req.user as any;
      const email = sessionUser?.email || req.body.email;

      if (!email || typeof email !== "string") {
        return res.status(400).json({ error: "E-mail é obrigatório" });
      }

      const user = sessionUser
        ? sessionUser
        : await storage.getUserByEmail(email);

      if (!user) {
        return res.json({
          message:
            "Se o e-mail estiver cadastrado, você receberá um link de verificação.",
        });
      }

      if (user.emailVerified) {
        // Only tell the account itself, so strangers cannot probe addresses.
        return sessionUser
          ? res.status(400).json({ error: "Este e-mail já foi verificado" })
          : res.json({
              message:
                "Se o e-mail estiver cadastrado, você receberá um link de verificação.",
            });
      }

      const verificationToken = generateToken();
      const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await storage.updateUserEmailVerification(user.id, {
        emailVerificationToken: verificationToken,
        emailVerificationExpires: verificationExpires,
      });

      const baseUrl = getPublicBaseUrl(req);
      const verificationUrl = `${baseUrl}/verificar-email?token=${verificationToken}`;

      await sendVerificationEmail(email, {
        name: user.name || "Cliente",
        verificationUrl,
      });

      res.json({
        message:
          "Se o e-mail estiver cadastrado, você receberá um link de verificação.",
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/forgot-password", forgotPasswordRateLimiter, async (req, res, next) => {
    try {
      const { email } = req.body;

      if (!email || typeof email !== "string") {
        return res.status(400).json({ error: "E-mail é obrigatório" });
      }

      const user = await storage.getUserByEmail(email);

      if (!user) {
        return res.json({
          message:
            "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha.",
        });
      }

      const resetToken = generateToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await storage.createPasswordResetToken({
        userId: user.id,
        token: resetToken,
        expiresAt,
      });

      const baseUrl = getPublicBaseUrl(req);
      const resetUrl = `${baseUrl}/redefinir-senha?token=${resetToken}`;

      await sendPasswordResetEmail(email, {
        name: user.name || "Cliente",
        resetUrl,
      });

      res.json({
        message:
          "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha.",
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/reset-password", tokenRateLimiter, async (req, res, next) => {
    try {
      const { token, password } = req.body;

      if (typeof token !== "string" || typeof password !== "string" || !token || !password) {
        return res
          .status(400)
          .json({ error: "Token e nova senha são obrigatórios" });
      }

      if (password.length < 6) {
        return res
          .status(400)
          .json({ error: "A senha deve ter no mínimo 6 caracteres" });
      }

      const resetToken = await storage.getPasswordResetToken(token);

      if (!resetToken) {
        return res.status(400).json({ error: "Token de redefinição inválido" });
      }

      if (resetToken.usedAt) {
        return res.status(400).json({ error: "Este token já foi utilizado" });
      }

      if (new Date() > resetToken.expiresAt) {
        return res
          .status(400)
          .json({ error: "Token de redefinição expirado. Solicite um novo." });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      await storage.updateUserPassword(resetToken.userId, hashedPassword);
      // Whoever had the old password, or another reset link, is signed out too.
      await storage.markPasswordResetTokensUsed(resetToken.userId);
      await storage.deleteUserSessions(resetToken.userId);

      res.json({ message: "Senha redefinida com sucesso!" });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    const user = req.user as any;
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      emailVerified: user.emailVerified,
      phone: user.phone ?? null,
      personType: user.personType ?? "PF",
      cpf: user.cpf ?? null,
      cnpj: user.cnpj ?? null,
      razaoSocial: user.razaoSocial ?? null,
      inscricaoEstadual: user.inscricaoEstadual ?? null,
    });
  });

  app.patch("/api/auth/profile", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const { name, phone, personType, cpf, cnpj, razaoSocial, inscricaoEstadual } = req.body;

      const updateData: Record<string, any> = {};
      if (name !== undefined) updateData.name = String(name).trim().slice(0, 200) || null;
      if (phone !== undefined) updateData.phone = phone ? String(phone).replace(/\D/g, "").slice(0, 15) || null : null;
      if (personType === "PF" || personType === "PJ") updateData.personType = personType;
      if (cpf !== undefined) updateData.cpf = cpf ? String(cpf).replace(/\D/g, "").slice(0, 11) || null : null;
      if (cnpj !== undefined) updateData.cnpj = cnpj ? String(cnpj).replace(/\D/g, "").slice(0, 14) || null : null;
      if (razaoSocial !== undefined) updateData.razaoSocial = razaoSocial ? String(razaoSocial).trim().slice(0, 300) || null : null;
      if (inscricaoEstadual !== undefined) updateData.inscricaoEstadual = inscricaoEstadual ? String(inscricaoEstadual).trim().slice(0, 100) || null : null;

      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({ error: "Nenhum dado para atualizar" });
      }

      const updated = await storage.updateUserProfile(user.id, updateData);
      if (!updated) return res.status(404).json({ error: "Usuário não encontrado" });

      // Refresh session user
      (req.user as any).name = updated.name;

      res.json({
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        emailVerified: updated.emailVerified,
        phone: updated.phone ?? null,
        personType: updated.personType ?? "PF",
        cpf: updated.cpf ?? null,
        cnpj: updated.cnpj ?? null,
        razaoSocial: updated.razaoSocial ?? null,
        inscricaoEstadual: updated.inscricaoEstadual ?? null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/addresses", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const addresses = await storage.getUserAddresses(user.id);
      res.json(addresses);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/addresses/:id", requireAuth, async (req, res, next) => {
    try {
      const address = await storage.getAddress(req.params.id);
      if (!address) {
        return res.status(404).json({ error: "Endereço não encontrado" });
      }

      const user = req.user as any;
      if (address.userId !== user.id) {
        return res.status(403).json({ error: "Acesso negado" });
      }

      res.json(address);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/addresses", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const data = insertAddressSchema.parse({ ...req.body, userId: user.id });
      const address = await storage.createAddress(data);
      res.status(201).json(address);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/addresses/:id", requireAuth, async (req, res, next) => {
    try {
      const existingAddress = await storage.getAddress(req.params.id);
      if (!existingAddress) {
        return res.status(404).json({ error: "Endereço não encontrado" });
      }

      const user = req.user as any;
      if (existingAddress.userId !== user.id) {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const { userId, isDefault, ...allowedFields } = req.body;
      const updateSchema = insertAddressSchema
        .partial()
        .omit({ userId: true, isDefault: true });
      const validatedData = updateSchema.parse(allowedFields);

      const address = await storage.updateAddress(req.params.id, validatedData);
      res.json(address);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.delete("/api/addresses/:id", requireAuth, async (req, res, next) => {
    try {
      const existingAddress = await storage.getAddress(req.params.id);
      if (!existingAddress) {
        return res.status(404).json({ error: "Endereço não encontrado" });
      }

      const user = req.user as any;
      if (existingAddress.userId !== user.id) {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const deleted = await storage.deleteAddress(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Endereço não encontrado" });
      }
      res.json({ message: "Address deleted successfully" });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/api/addresses/:id/default",
    requireAuth,
    async (req, res, next) => {
      try {
        const existingAddress = await storage.getAddress(req.params.id);
        if (!existingAddress) {
          return res.status(404).json({ error: "Endereço não encontrado" });
        }

        const user = req.user as any;
        if (existingAddress.userId !== user.id) {
          return res.status(403).json({ error: "Acesso negado" });
        }

        await storage.setDefaultAddress(user.id, req.params.id);
        res.json({ message: "Default address updated" });
      } catch (error) {
        next(error);
      }
    },
  );

  // ============================================
  // GROUPS (Grupos)
  // ============================================

  app.get("/api/groups", async (_req, res, next) => {
    try {
      const allGroups = await storage.getAllGroups();
      res.json(allGroups);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/groups/:id", async (req, res, next) => {
    try {
      const group = await storage.getGroup(req.params.id);
      if (!group) {
        return res.status(404).json({ error: "Group not found" });
      }
      res.json(group);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/groups", requireAdmin, async (req, res, next) => {
    try {
      const data = insertGroupSchema.parse(req.body);
      const group = await storage.createGroup(data);
      res.status(201).json(group);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/groups/:id", requireAdmin, async (req, res, next) => {
    try {
      const group = await storage.updateGroup(req.params.id, req.body);
      if (!group) {
        return res.status(404).json({ error: "Group not found" });
      }
      res.json(group);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/groups/:id", requireAdmin, async (req, res, next) => {
    try {
      const deleted = await storage.deleteGroup(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Group not found" });
      }
      res.json({ message: "Group deleted successfully" });
    } catch (error) {
      next(error);
    }
  });

  // ============================================
  // COLLECTIONS (Subgrupos)
  // ============================================

  app.get("/api/collections", async (_req, res, next) => {
    try {
      const [collections, allCashbackRules] = await Promise.all([
        storage.getAllCollections(),
        storage.getAllCashbackRules(),
      ]);
      const activeCashbackRules = allCashbackRules.filter(r => r.isActive);

      // Find best cashback % for a collection: 'all' rule > group rule > collection rule
      const enriched = collections.map((col) => {
        const allRule = activeCashbackRules.find(r => r.targetType === 'all');
        const groupRule = col.groupId
          ? activeCashbackRules.find(r => r.targetType === 'group' && r.targetId === col.groupId)
          : undefined;
        const colRule = activeCashbackRules.find(r => r.targetType === 'collection' && r.targetId === col.id);
        const best = allRule || groupRule || colRule;
        const cashbackPct = best ? parseFloat(best.percentage) : 0;
        return { ...col, cashbackPct: cashbackPct > 0 ? cashbackPct : null };
      });

      res.json(enriched);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/collections/:id", async (req, res, next) => {
    try {
      const collection = await storage.getCollection(req.params.id);
      if (!collection) {
        return res.status(404).json({ error: "Collection not found" });
      }
      res.json(collection);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/collections", requireAdmin, async (req, res, next) => {
    try {
      const data = insertCollectionSchema.parse(req.body);
      const collection = await storage.createCollection(data);
      res.status(201).json(collection);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/collections/:id", requireAdmin, async (req, res, next) => {
    try {
      const collection = await storage.updateCollection(
        req.params.id,
        req.body,
      );
      if (!collection) {
        return res.status(404).json({ error: "Collection not found" });
      }
      res.json(collection);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/collections/:id", requireAdmin, async (req, res, next) => {
    try {
      const deleted = await storage.deleteCollection(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Collection not found" });
      }
      res.json({ message: "Collection deleted successfully" });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/products", async (req, res, next) => {
    try {
      const { collectionId } = req.query;
      const isAdmin = req.isAuthenticated() && (req.user as any)?.isAdmin;
      const products = collectionId
        ? await storage.getProductsByCollection(collectionId as string, !isAdmin)
        : isAdmin
          ? await storage.getAllProducts()
          : await storage.getActiveProducts();

      const [activePromos, allCollections, allCashbackRules] = await Promise.all([
        fetchActivePromos(),
        storage.getAllCollections(),
        storage.getAllCashbackRules(),
      ]);
      const collectionGroupMap: Record<string, string> = {};
      for (const c of allCollections) {
        if (c.groupId) collectionGroupMap[c.id] = c.groupId;
      }
      const activeCashbackRules = allCashbackRules.filter(r => r.isActive);

      const enriched = products.map((p) => {
        const { effectivePrice, promoLabel, promoDiscountType, promoDiscountValue, displayPrice } = calcEffectivePrice(
          p,
          activePromos,
          collectionGroupMap,
        );
        const cashbackPct = calcCashbackPct(p, activeCashbackRules, collectionGroupMap);
        return {
          ...p,
          displayPrice: displayPrice.toFixed(2),
          promotionPrice: promoLabel ? effectivePrice.toFixed(2) : null,
          promoLabel,
          promoDiscountType,
          promoDiscountValue,
          cashbackPct: cashbackPct > 0 ? cashbackPct : null,
        };
      });

      res.json(enriched);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/products/:id", async (req, res, next) => {
    try {
      const product = await storage.getProduct(req.params.id);
      if (!product) {
        return res.status(404).json({ error: "Produto não encontrado" });
      }

      const [activePromos, allCollections, allCashbackRules] = await Promise.all([
        fetchActivePromos(),
        storage.getAllCollections(),
        storage.getAllCashbackRules(),
      ]);
      const collectionGroupMap: Record<string, string> = {};
      for (const c of allCollections) {
        if (c.groupId) collectionGroupMap[c.id] = c.groupId;
      }
      const activeCashbackRules = allCashbackRules.filter(r => r.isActive);
      const { effectivePrice, promoLabel, promoDiscountType, promoDiscountValue, displayPrice } = calcEffectivePrice(
        product,
        activePromos,
        collectionGroupMap,
      );
      const cashbackPct = calcCashbackPct(product, activeCashbackRules, collectionGroupMap);

      res.json({
        ...product,
        displayPrice: displayPrice.toFixed(2),
        promotionPrice: promoLabel ? effectivePrice.toFixed(2) : null,
        promoLabel,
        promoDiscountType,
        promoDiscountValue,
        cashbackPct: cashbackPct > 0 ? cashbackPct : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/products", requireAdmin, async (req, res, next) => {
    try {
      const data = insertProductSchema.parse(req.body);
      const product = await storage.createProduct(data);
      res.status(201).json(product);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/products/:id", requireAdmin, async (req, res, next) => {
    try {
      const product = await storage.updateProduct(req.params.id, req.body);
      if (!product) {
        return res.status(404).json({ error: "Produto não encontrado" });
      }
      res.json(product);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/products/:id", requireAdmin, async (req, res, next) => {
    try {
      const deleted = await storage.deleteProduct(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Produto não encontrado" });
      }
      res.json({ message: "Product deleted successfully" });
    } catch (error) {
      next(error);
    }
  });

  // ============================================
  // STOCK ALERTS
  // ============================================

  app.get("/api/admin/stock-alerts", requireAdmin, async (req, res, next) => {
    try {
      const outOfStockCount = await storage.getOutOfStockCount();
      const lowStockProducts = await storage.getLowStockProducts();
      res.json({ outOfStockCount, lowStockProducts });
    } catch (error) {
      next(error);
    }
  });

  // ============================================
  // KITS
  // ============================================

  app.get("/api/kits", async (req, res, next) => {
    try {
      if (req.query.withItems === 'true') {
        const kitsWithItems = await storage.getAllKitsWithItems();
        return res.json(kitsWithItems);
      }
      const allKits = await storage.getAllKits();
      res.json(allKits);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/kits/:id", async (req, res, next) => {
    try {
      const kit = await storage.getKitWithItems(req.params.id);
      if (!kit) {
        return res.status(404).json({ error: "Kit não encontrado" });
      }
      res.json(kit);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/kits", requireAdmin, async (req, res, next) => {
    try {
      const { items, ...kitData } = req.body;
      const data = insertKitSchema.parse(kitData);
      const kitItems = (items || []).map((i: any) => insertKitItemSchema.partial().parse(i));
      const kit = await storage.createKit(data, kitItems);
      res.status(201).json(kit);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/kits/:id", requireAdmin, async (req, res, next) => {
    try {
      const { items, ...kitData } = req.body;
      const kitItems = items !== undefined
        ? (items || []).map((i: any) => insertKitItemSchema.partial().parse(i))
        : undefined;
      const kit = await storage.updateKit(req.params.id, kitData, kitItems);
      if (!kit) {
        return res.status(404).json({ error: "Kit não encontrado" });
      }
      res.json(kit);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/kits/:id", requireAdmin, async (req, res, next) => {
    try {
      const deleted = await storage.deleteKit(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Kit não encontrado" });
      }
      res.json({ message: "Kit deleted successfully" });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/cart", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const items = await storage.getCartItems(user.id);

      const now = new Date();
      const allPromos = await storage.getAllPromotions();
      const activePromos = allPromos.filter((p: any) => {
        if (!p.isActive) return false;
        if (p.startDate && new Date(p.startDate) > now) return false;
        if (p.endDate && new Date(p.endDate) < now) return false;
        return true;
      });
      const allCollections = await storage.getAllCollections();
      const collGroupMap: Record<string, string> = {};
      for (const c of allCollections) {
        if (c.groupId) collGroupMap[c.id] = c.groupId;
      }

      const enrichedItems = items.map((item: any) => {
        if (item.kitId && item.kit) {
          return item;
        }
        const { effectivePrice, promoLabel } = calcEffectivePrice(
          item.product,
          activePromos,
          collGroupMap,
          item.selectedSize,
        );
        return {
          ...item,
          effectivePrice: effectivePrice.toFixed(2),
          promoLabel,
        };
      });

      res.json(enrichedItems);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/cart", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const { productId, quantity, selectedSize, kitId } = req.body;

      if (!productId || typeof productId !== "string") {
        return res.status(400).json({ error: "Valid productId is required" });
      }

      const product = await storage.getProduct(productId);
      if (!product) {
        return res.status(400).json({ error: "Produto não encontrado" });
      }

      if (kitId) {
        const kit = await storage.getKit(kitId);
        if (!kit) {
          return res.status(400).json({ error: "Kit não encontrado" });
        }
      }

      if (!kitId && isUnknownVariation(product, selectedSize)) {
        return res.status(400).json({ error: "Escolha uma variação disponível" });
      }

      const validQuantity = normalizeQuantity(quantity);

      const item = await storage.addCartItem({
        userId: user.id,
        productId,
        quantity: validQuantity,
        selectedSize: selectedSize || null,
        kitId: kitId || null,
      });

      res.status(201).json(item);
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/cart/:id", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const { quantity } = req.body;

      if (
        quantity === undefined ||
        quantity === null ||
        typeof quantity !== "number" ||
        !Number.isFinite(quantity)
      ) {
        return res
          .status(400)
          .json({ error: "Quantity is required and must be a number" });
      }

      if (quantity < 1) {
        const deleted = await storage.removeCartItem(req.params.id, user.id);
        if (!deleted) {
          return res.status(404).json({ error: "Este item não está mais na sacola" });
        }
        return res.json({ message: "Item removed from cart" });
      }

      const item = await storage.updateCartItemQuantity(
        req.params.id,
        user.id,
        normalizeQuantity(quantity),
      );

      if (!item) {
        return res.status(404).json({ error: "Este item não está mais na sacola" });
      }

      res.json(item);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/cart/:id", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const deleted = await storage.removeCartItem(req.params.id, user.id);
      if (!deleted) {
        return res.status(404).json({ error: "Este item não está mais na sacola" });
      }
      res.json({ message: "Item removed from cart" });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/cart", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      await storage.clearCart(user.id);
      res.json({ message: "Cart cleared successfully" });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/cart/sync", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const { items } = req.body;

      if (!Array.isArray(items)) {
        return res.status(400).json({ error: "Items must be an array" });
      }

      if (items.length > 50) {
        return res.status(400).json({ error: "Há itens demais na sacola" });
      }

      for (const item of items) {
        if (!item.productId || typeof item.productId !== "string") continue;
        if (!item.quantity || typeof item.quantity !== "number") continue;

        const product = await storage.getProduct(item.productId);
        if (!product) continue;

        if (item.kitId) {
          const kit = await storage.getKit(item.kitId);
          if (!kit) continue;
        }

        const validQuantity = normalizeQuantity(item.quantity);

        await storage.addCartItem({
          userId: user.id,
          productId: item.productId,
          quantity: validQuantity,
          selectedSize: item.selectedSize || null,
          kitId: item.kitId || null,
        });
      }

      const updatedCart = await storage.getCartItems(user.id);
      res.json(updatedCart);
    } catch (error) {
      next(error);
    }
  });

  const STORE_ORIGIN_ZIP = process.env.STORE_ORIGIN_ZIP || "36015260";

  app.post("/api/shipping/calculate", shippingRateLimiter, async (req, res, next) => {
    try {
      const { items } = req.body;
      const destinationZip = String(req.body.destinationZip ?? "").replace(/\D/g, "");

      if (destinationZip.length !== 8) {
        return res.status(400).json({ error: "Informe um CEP com 8 números" });
      }

      if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return res
          .status(400)
          .json({ error: "Itens do carrinho são obrigatórios" });
      }

      const productData: Array<{
        weight: number;
        height: number;
        width: number;
        length: number;
        quantity: number;
      }> = [];

      for (const item of items) {
        if (item?.kitId) {
          const kitWithItems = await storage.getKitWithItems(String(item.kitId));
          if (kitWithItems && kitWithItems.items) {
            for (const kitItem of kitWithItems.items) {
              if (kitItem.product) {
                productData.push({
                  weight: parseFloat(kitItem.product.weight || "0.5"),
                  height: parseFloat(kitItem.product.height || "10"),
                  width: parseFloat(kitItem.product.width || "15"),
                  length: parseFloat(kitItem.product.length || "20"),
                  quantity: (kitItem.quantity || 1) * normalizeQuantity(item.quantity),
                });
              }
            }
          }
        } else {
          const product = await storage.getProduct(String(item?.productId ?? ""));
          if (!product) {
            return res
              .status(400)
              .json({ error: "Um dos produtos da sua sacola não está mais disponível" });
          }

          productData.push({
            weight: parseFloat(product.weight || "0.5"),
            height: parseFloat(product.height || "10"),
            width: parseFloat(product.width || "15"),
            length: parseFloat(product.length || "20"),
            quantity: normalizeQuantity(item.quantity),
          });
        }
      }

      const packageDimensions = calculatePackageDimensions(productData);

      const insuranceValue = Math.max(0, parseFloat(String(req.body.subtotal || "0")) || 0);

      const correiosLocalEnabled =
        (process.env.CORREIOS_LOCAL_ENABLED || "true").toLowerCase() !== "false";

      const [correiosOptions, loggiOptions, melhorEnvioOptions] = await Promise.all([
        correiosLocalEnabled
          ? calculateShipping({
              originZip: STORE_ORIGIN_ZIP,
              destinationZip,
              ...packageDimensions,
            })
          : Promise.resolve([]),
        isLoggiEnabled()
          ? getLoggiQuote({
              originZip: STORE_ORIGIN_ZIP,
              destinationZip,
              packages: [{
                weight: packageDimensions.weight,
                height: packageDimensions.height,
                width: packageDimensions.width,
                length: packageDimensions.length,
              }],
            })
          : Promise.resolve([]),
        isMelhorEnvioEnabled()
          ? getMelhorEnvioQuote({
              originZip: STORE_ORIGIN_ZIP,
              destinationZip,
              packages: [{
                weight: packageDimensions.weight,
                height: packageDimensions.height,
                width: packageDimensions.width,
                length: packageDimensions.length,
              }],
              insuranceValue,
            })
          : Promise.resolve([]),
      ]);

      const allOptions = [...correiosOptions, ...loggiOptions, ...melhorEnvioOptions]
        .filter((option) => Number.isFinite(option.price) && option.price >= 0)
        .sort((a, b) => a.price - b.price)
        // The token is what the checkout sends back; the price itself is never
        // accepted from the browser.
        .map((option) => ({
          ...option,
          quoteToken: signShippingQuote(
            {
              price: option.price,
              service: option.service,
              serviceCode: option.serviceCode,
            },
            destinationZip,
            items,
            getAppSecret(),
          ),
        }));

      res.json({ options: allOptions, package: packageDimensions });
    } catch (error) {
      console.error("Shipping calculation error:", error);
      res.status(500).json({
        error: "Não foi possível calcular o frete agora. Tente novamente.",
      });
    }
  });

  app.get("/api/orders", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const orders = await storage.getUserOrders(user.id, verifiedEmail(user));
      const payments = await storage.getUserPayments(
        user.id,
        verifiedEmail(user),
      );
      res.json({ orders, pendingPayments: payments.filter((p) => !p.orderId) });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/orders/stats", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const stats = await storage.getUserOrderStats(user.id, verifiedEmail(user));
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/orders/:id", requireAuth, async (req, res, next) => {
    try {
      const order = await storage.getOrder(req.params.id);
      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const user = req.user as any;
      const belongsToUser = ownsRecord(user, order.userId, order.shippingEmail);
      if (!belongsToUser && user.role !== "admin") {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const items = await storage.getOrderItems(req.params.id);
      res.json({ order, items });
    } catch (error) {
      next(error);
    }
  });

  // Customer-facing tracking endpoint
  app.get("/api/orders/:id/tracking", requireAuth, async (req, res, next) => {
    try {
      const order = await storage.getOrder(req.params.id);
      if (!order) return res.status(404).json({ error: "Pedido não encontrado" });
      const user = req.user as any;
      const belongsToUser = ownsRecord(user, order.userId, order.shippingEmail);
      if (!belongsToUser && user.role !== "admin") {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const isME = !!(order as any).melhorEnvioCartId;
      const trackingCode = order.trackingCode || (order as any).melhorEnvioProtocol || null;
      const method = (order.shippingMethod || "").toLowerCase();

      const carrier =
        method.includes("jadlog") ? "Jadlog" :
        method.includes("latam") ? "LATAM Cargo" :
        method.includes("azul") ? "Azul Cargo" :
        method.includes("loggi") ? "Loggi" :
        method.includes("correios") ? "Correios" :
        isME ? "Melhor Envio" : "Correios";

      const trackingUrl = trackingCode
        ? (isME || method.includes("jadlog") || method.includes("latam") || method.includes("azul")
            ? buildMelhorEnvioTrackingUrl(trackingCode)
            : `https://www.linkcorreios.com.br/?id=${trackingCode}`)
        : null;

      let events: any[] = [];
      if (isME && (order as any).melhorEnvioCartId && isMelhorEnvioEnabled()) {
        try {
          const tracking = await getMelhorEnvioTracking([(order as any).melhorEnvioCartId]);
          const result = Object.values(tracking)[0];
          if (result) events = result.events || [];
        } catch {
          // silent — tracking events are optional
        }
      }

      res.json({ trackingCode, trackingUrl, carrier, isME, events });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/orders/:id/items", requireAuth, async (req, res, next) => {
    try {
      const order = await storage.getOrder(req.params.id);
      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const user = req.user as any;
      const belongsToUser = ownsRecord(user, order.userId, order.shippingEmail);
      if (!belongsToUser && user.role !== "admin") {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const items = await storage.getOrderItems(req.params.id);
      res.json(items);
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/orders/:id/status", requireAdmin, async (req, res, next) => {
    try {
      const { status, trackingCode } = req.body;

      const existingOrder = await storage.getOrder(req.params.id);
      if (!existingOrder) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const oldStatus = existingOrder.status;
      const order = await storage.updateOrderStatus(
        req.params.id,
        status,
        trackingCode,
      );

      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      // Reverse cashback if order is cancelled
      if (status === 'cancelled' && oldStatus !== 'cancelled' && order.userId) {
        storage.reverseCashbackForOrder(order.id, order.userId).catch(console.error);
      }

      const baseUrl = getPublicBaseUrl(req);
      sendOrderNotifications(order.id, baseUrl, false, oldStatus).catch(
        console.error,
      );

      res.json(order);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/payments/config", (req, res) => {
    const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN || '';
    res.json({
      configured: isMercadoPagoConfigured(),
      publicKey: process.env.MERCADOPAGO_PUBLIC_KEY || null,
      isSandbox: accessToken.startsWith('TEST-'),
    });
  });

  app.post("/api/payments/preference", preferenceRateLimiter, async (req, res, next) => {
    try {
      if (!isMercadoPagoConfigured()) {
        return res.status(503).json({ error: "Pagamento indisponível no momento" });
      }

      const {
        productIds,
        couponCode,
        cashbackDiscount: clientCashbackDiscount,
        referralCode: rawReferralCode,
        useReferralReward: clientUseReferralReward,
        referredDiscount: clientReferredDiscount,
      } = req.body;
      const clientReferralCode =
        typeof rawReferralCode === "string" ? rawReferralCode : null;

      if (
        !Array.isArray(productIds) ||
        productIds.length === 0 ||
        productIds.length > 50
      ) {
        return res.status(400).json({ error: "Sua sacola está vazia" });
      }

      const address = checkoutShippingSchema.safeParse(req.body.shippingInfo);
      const fiscal = checkoutFiscalSchema.safeParse(req.body.fiscalData);
      if (!address.success || !fiscal.success) {
        return res.status(400).json({
          error: "Confira nome, e-mail, endereço e CEP antes de pagar",
        });
      }
      const shippingInfo = address.data;
      const fiscalData = fiscal.data ?? null;

      const shippingQuote = verifyShippingQuote(
        req.body.shippingQuote,
        shippingInfo.shippingZip,
        productIds,
        getAppSecret(),
      );
      if (!shippingQuote) {
        return res.status(409).json({
          error: "O cálculo do frete expirou ou mudou. Calcule o frete novamente.",
          code: "shipping_quote_invalid",
        });
      }

      const validatedItems: Array<{
        id: string;
        title: string;
        description: string;
        quantity: number;
        unit_price: number;
        productId: string;
        selectedSize?: string | null;
      }> = [];
      let subtotal = 0;

      const [activePromosPref, allCollectionsPref] = await Promise.all([
        fetchActivePromos(),
        storage.getAllCollections(),
      ]);
      const collGroupMapPref: Record<string, string> = {};
      for (const c of allCollectionsPref) {
        if (c.groupId) collGroupMapPref[c.id] = c.groupId;
      }

      for (const item of productIds) {
        const product = await storage.getProduct(String(item?.productId ?? ""));
        if (!product || !product.isActive) {
          return res.status(400).json({
            error: product
              ? `"${product.name}" não está mais disponível. Remova o item da sacola para continuar.`
              : "Um dos produtos da sua sacola não está mais disponível",
          });
        }
        const quantity = normalizeQuantity(item.quantity);

        if (item.kitId) {
          const kitInfo = await resolveKitPrice(item.kitId, storage);
          if (!kitInfo) {
            return res.status(400).json({ error: "Um dos kits da sua sacola não está mais disponível" });
          }
          subtotal += kitInfo.price * quantity;
          validatedItems.push({
            id: `kit_${item.kitId}`,
            title: kitInfo.name,
            description: `Kit ${kitInfo.name} com produtos selecionados do Empório Gelada`,
            quantity,
            unit_price: kitInfo.price,
            productId: product.id,
            selectedSize: null,
          });
        } else {
          if (isUnknownVariation(product, item.selectedSize)) {
            return res.status(400).json({
              error: `A variação escolhida de "${product.name}" não existe mais. Remova o item da sacola e adicione de novo.`,
            });
          }
          const { effectivePrice: prefEffPrice } = calcEffectivePrice(product, activePromosPref, collGroupMapPref, item.selectedSize);
          subtotal += prefEffPrice * quantity;
          validatedItems.push({
            id: product.id,
            title: product.name,
            description: [
              product.description || product.name,
              item.selectedSize ? `Variação: ${item.selectedSize}` : null,
            ]
              .filter(Boolean)
              .join(" — ")
              .slice(0, 256),
            quantity,
            unit_price: prefEffPrice,
            productId: product.id,
            selectedSize: item.selectedSize || null,
          });
        }
      }

      // Validate and apply coupon discount on server side
      let discountAmount = 0;
      let validatedCoupon: {
        id: string;
        code: string;
        discountType: string;
        discountValue: string;
        freeShipping?: boolean;
      } | null = null;

      if (couponCode && typeof couponCode === "string") {
        const coupon = await storage.getCouponByCode(couponCode);
        if (coupon && coupon.isActive) {
          const now = new Date();
          const isValid =
            (!coupon.startDate || new Date(coupon.startDate) <= now) &&
            (!coupon.expiresAt || new Date(coupon.expiresAt) >= now) &&
            (!coupon.maxUsageCount ||
              coupon.currentUsageCount < coupon.maxUsageCount) &&
            (!coupon.minOrderAmount ||
              subtotal >= parseFloat(coupon.minOrderAmount));

          if (isValid) {
            // Calculate eligible subtotal based on coupon restrictions
            let eligibleSubtotal = subtotal;
            if (
              coupon.appliesTo === "products" &&
              coupon.productIds &&
              coupon.productIds.length > 0
            ) {
              eligibleSubtotal = 0;
              for (const item of validatedItems) {
                if (coupon.productIds.includes(item.productId)) {
                  eligibleSubtotal += item.unit_price * item.quantity;
                }
              }
            } else if (
              coupon.appliesTo === "collections" &&
              coupon.collectionIds &&
              coupon.collectionIds.length > 0
            ) {
              eligibleSubtotal = 0;
              for (const item of validatedItems) {
                const product = await storage.getProduct(item.productId);
                if (
                  product &&
                  coupon.collectionIds.includes(product.collectionId)
                ) {
                  eligibleSubtotal += item.unit_price * item.quantity;
                }
              }
            }

            if (coupon.discountType === "fixed") {
              discountAmount = Math.min(
                parseFloat(coupon.discountValue),
                eligibleSubtotal,
              );
            } else {
              discountAmount =
                (eligibleSubtotal * parseFloat(coupon.discountValue)) / 100;
            }

            validatedCoupon = {
              id: coupon.id,
              code: coupon.code,
              discountType: coupon.discountType,
              discountValue: coupon.discountValue,
              freeShipping: coupon.freeShipping || false,
            };
          }
        }
      }

      // Shipping is the price this server quoted, or free by coupon/threshold
      const freeShippingThreshold = parseFloat(
        (await storage.getStoreSetting("free_shipping_threshold")) || "0",
      );
      const hasFreeShipping =
        !!validatedCoupon?.freeShipping ||
        (freeShippingThreshold > 0 && subtotal >= freeShippingThreshold);
      const shippingCost = hasFreeShipping ? 0 : shippingQuote.price;
      const shippingMethod = describeShippingMethod(shippingQuote);

      // Validate and clamp cashback discount
      const prefUser = req.user as any;
      let validatedCashback = 0;
      if (prefUser && clientCashbackDiscount > 0) {
        try {
          const userRecord = await storage.getUser(prefUser.id);
          const balance = Number(userRecord?.cashbackBalance ?? 0);
          const cbEnabled = (await storage.getStoreSetting("cashback_enabled") ?? "true") === "true";
          const cbMinPurchase = Number(await storage.getStoreSetting("cashback_min_purchase") ?? "0");
          const cbMaxPct = Number(await storage.getStoreSetting("cashback_max_discount_pct") ?? "100");
          const baseForCb = Math.max(0, subtotal - discountAmount);
          if (cbEnabled && baseForCb >= cbMinPurchase && balance > 0) {
            const maxCb = (baseForCb * cbMaxPct) / 100;
            validatedCashback = Math.round(Math.min(balance, maxCb, clientCashbackDiscount) * 100) / 100;
          }
        } catch (e) {
          console.error("Cashback validation error in preference:", e);
        }
      }

      // Validate referral reward (referrer using their earned reward)
      let validatedReferralReward = 0;
      let appliedReferralRewardId: string | null = null;
      if (prefUser && clientUseReferralReward) {
        try {
          const refEnabled = (await storage.getStoreSetting("referral_enabled") ?? "true") === "true";
          if (refEnabled) {
            const reward = await storage.getAvailableReferralReward(prefUser.id);
            if (reward) {
              const minP = Number(reward.minReferrerPurchase ?? 0);
              const baseAfterCb = Math.max(0, subtotal - discountAmount - validatedCashback);
              if (baseAfterCb >= minP) {
                if (reward.rewardType === 'percentage') {
                  validatedReferralReward = Math.min(baseAfterCb, (baseAfterCb * Number(reward.rewardValue)) / 100);
                } else {
                  validatedReferralReward = Math.min(baseAfterCb, Number(reward.rewardValue));
                }
                validatedReferralReward = Math.round(validatedReferralReward * 100) / 100;
                appliedReferralRewardId = reward.id;
              }
            }
          }
        } catch (e) {
          console.error("Referral reward validation error in preference:", e);
        }
      }

      // Validate referred (first-time buyer) discount
      let validatedReferredDiscount = 0;
      if (prefUser && clientReferralCode && clientReferredDiscount > 0) {
        try {
          const refEnabled = (await storage.getStoreSetting("referral_enabled") ?? "true") === "true";
          const refCode = await storage.getReferralCodeByCode(clientReferralCode);
          if (refEnabled && refCode && refCode.userId !== prefUser.id) {
            const prevOrders = await storage.getUserOrders(prefUser.id);
            if (prevOrders.length === 0) {
              const referredType = (await storage.getStoreSetting("referral_referred_reward_type")) ?? "percentage";
              const referredVal = Number(await storage.getStoreSetting("referral_referred_reward_value") ?? "0");
              if (referredVal > 0) {
                const baseAfterAll = Math.max(0, subtotal - discountAmount - validatedCashback - validatedReferralReward);
                if (referredType === 'percentage') {
                  validatedReferredDiscount = Math.min(baseAfterAll, (baseAfterAll * referredVal) / 100);
                } else {
                  validatedReferredDiscount = Math.min(baseAfterAll, referredVal);
                }
                validatedReferredDiscount = Math.round(validatedReferredDiscount * 100) / 100;
              }
            }
          }
        } catch (e) {
          console.error("Referred discount validation error in preference:", e);
        }
      }

      const totalCrmDiscount = validatedCashback + validatedReferralReward + validatedReferredDiscount;

      // Calculate final total
      const serverTotal = Math.max(0, subtotal - discountAmount - totalCrmDiscount + shippingCost);

      // Use the internal payment UUID as Mercado Pago's external reference so
      // webhook payment IDs can always be correlated to our payment record.
      const internalPaymentId = crypto.randomUUID();
      const externalReference = internalPaymentId;

      // Build items array - always show each product individually on MP's checkout page
      let mpItems: Array<{
        id: string;
        title: string;
        description: string;
        quantity: number;
        unit_price: number;
        currency_id: string;
      }> = [];

      const totalAllDiscounts = discountAmount + totalCrmDiscount;
      const targetProductCents = Math.round((subtotal - totalAllDiscounts) * 100);
      const subtotalCents = Math.round(subtotal * 100);

      if (totalAllDiscounts > 0 && subtotal > 0 && subtotalCents > 0) {
        // Distribute discount proportionally across items.
        // Use quantity=1 with total-per-line to guarantee exact cent totals.
        // Last item absorbs any rounding difference.
        let runningCents = 0;
        const lastIdx = validatedItems.length - 1;

        mpItems = validatedItems.map((item, idx) => {
          const originalItemCents = Math.round(item.unit_price * 100) * item.quantity;
          let discountedCents: number;

          if (idx === lastIdx) {
            // Last item absorbs rounding difference to guarantee exact total
            discountedCents = targetProductCents - runningCents;
          } else {
            discountedCents = Math.round((originalItemCents * targetProductCents) / subtotalCents);
            runningCents += discountedCents;
          }

          const title = item.quantity > 1
            ? `${item.title} (x${item.quantity})`
            : item.title;

          return {
            id: item.id,
            title,
            description: item.description,
            quantity: 1,
            unit_price: discountedCents / 100,
            currency_id: "BRL",
          };
        });
      } else {
        mpItems = validatedItems.map((item) => ({
          id: item.id,
          title: item.quantity > 1 ? `${item.title} (x${item.quantity})` : item.title,
          description: item.description,
          quantity: item.quantity,
          unit_price: item.unit_price,
          currency_id: "BRL",
        }));
      }

      // Add shipping as a separate item if cost > 0
      if (shippingCost > 0) {
        mpItems.push({
          id: "shipping",
          title: `Frete (${shippingQuote.service || "PAC"})`,
          description: `Entrega do pedido via ${shippingQuote.service || "PAC"}`,
          quantity: 1,
          unit_price: shippingCost,
          currency_id: "BRL",
        });
      }

      // Final validation: ensure MP total matches serverTotal EXACTLY
      const mpTotalCents = mpItems.reduce(
        (sum, item) => sum + Math.round(item.unit_price * 100) * item.quantity,
        0,
      );
      const serverTotalCents = Math.round(serverTotal * 100);

      if (mpTotalCents !== serverTotalCents) {
        console.error(
          `Critical: MP total ${mpTotalCents} cents does not match server total ${serverTotalCents} cents`,
        );
        return res
          .status(500)
          .json({
            error: "Não foi possível calcular o total. Tente novamente.",
          });
      }

      const preference = await createPaymentPreference({
        items: mpItems,
        external_reference: externalReference,
        payer: {
          email: shippingInfo.shippingEmail,
          name: shippingInfo.shippingName.split(/\s+/)[0],
          surname:
            shippingInfo.shippingName.split(/\s+/).slice(1).join(" ") ||
            undefined,
        },
      });

      // Check if user is authenticated
      const user = req.user as any;

      const pendingOrderData = JSON.stringify({
        shippingInfo,
        fiscalData,
        shippingCost,
        shippingMethod,
        userId: user?.id || null,
        couponCode: validatedCoupon?.code || null,
        couponId: validatedCoupon?.id || null,
        discountAmount: discountAmount,
        subtotal: subtotal,
        cashbackDiscount: validatedCashback,
        referralRewardAmount: validatedReferralReward,
        referralCode: clientReferralCode || null,
        useReferralReward: !!clientUseReferralReward,
        referralRewardId: appliedReferralRewardId,
        referredDiscount: validatedReferredDiscount,
        items: validatedItems.map((item) => ({
          productId: item.productId,
          productName: item.title,
          quantity: item.quantity,
          price: item.unit_price.toFixed(2),
          selectedSize: item.selectedSize,
        })),
      });

      const payment = await storage.createPayment({
        id: internalPaymentId,
        orderId: null,
        preferenceId: preference.id || null,
        status: "pending",
        amount: serverTotal.toFixed(2),
        currency: "BRL",
        payerEmail: shippingInfo.shippingEmail,
        payerName: shippingInfo.shippingName,
        externalReference,
        pendingOrderData,
        userId: user?.id || null,
      });

      res.json({
        preferenceId: preference.id,
        initPoint: preference.init_point,
        sandboxInitPoint: preference.sandbox_init_point,
        paymentId: payment.id,
        externalReference,
        serverTotal,
      });
    } catch (error: any) {
      console.error("Error creating preference:", error);
      res
        .status(500)
        .json({
          error: error.message || "Failed to create payment preference",
        });
    }
  });

  // Retry payment - create new preference for pending payment
  app.post("/api/payments/:paymentId/retry", async (req, res, next) => {
    try {
      if (!isMercadoPagoConfigured()) {
        return res.status(503).json({ error: "O pagamento pelo site está indisponível agora" });
      }

      const { paymentId } = req.params;
      const payment = await storage.getPayment(paymentId);

      if (!payment) {
        return res.status(404).json({ error: "Pagamento não encontrado" });
      }

      // Ownership check: only the payment owner or an admin can retry
      const reqUser = req.isAuthenticated() ? (req.user as any) : null;
      const isOwner = ownsRecord(reqUser, payment.userId, payment.payerEmail);
      const isAdmin = reqUser?.role === "admin";
      if (!isOwner && !isAdmin) {
        return res.status(403).json({ error: "Acesso negado" });
      }

      if (!payment.pendingOrderData) {
        return res.status(400).json({ error: "No pending order data found" });
      }

      if (payment.status === "approved") {
        return res.status(400).json({ error: "Este pedido já foi pago" });
      }

      const pendingData = JSON.parse(payment.pendingOrderData);
      const {
        shippingInfo,
        items,
        shippingCost: savedShippingCost,
        shippingMethod,
        discountAmount: savedDiscount,
        subtotal: savedSubtotal,
      } = pendingData;

      if (!items || items.length === 0) {
        return res.status(400).json({ error: "No items in pending order" });
      }

      // Use saved prices from original order to ensure consistency
      const validatedItems: Array<{
        id: string;
        title: string;
        description: string;
        quantity: number;
        unit_price: number;
        productId: string;
        selectedSize?: string | null;
      }> = [];
      let subtotal = 0;

      for (const item of items) {
        // Validate product still exists
        const product = await storage.getProduct(item.productId);
        if (!product) {
          return res
            .status(400)
            .json({ error: `Product ${item.productId} not found` });
        }
        const quantity = Math.min(
          Math.max(1, parseInt(item.quantity) || 1),
          99,
        );
        // Use saved price from original order, not current catalog price
        const savedPrice = parseFloat(item.price);
        subtotal += savedPrice * quantity;
        validatedItems.push({
          id: product.id,
          title: item.productName || product.name,
          description: [
            product.description || item.productName || product.name,
            item.selectedSize ? `Variação: ${item.selectedSize}` : null,
          ]
            .filter(Boolean)
            .join(" — ")
            .slice(0, 256),
          quantity,
          unit_price: savedPrice,
          productId: product.id,
          selectedSize: item.selectedSize || null,
        });
      }

      // Use saved subtotal if available and consistent, otherwise use calculated
      const finalSubtotal =
        typeof savedSubtotal === "number" && savedSubtotal > 0
          ? savedSubtotal
          : subtotal;

      // Use every discount and the shipping saved with the original order
      const discountAmount =
        savedAmount(savedDiscount) +
        savedAmount(pendingData.cashbackDiscount) +
        savedAmount(pendingData.referralRewardAmount) +
        savedAmount(pendingData.referredDiscount);
      const shippingCost =
        typeof savedShippingCost === "number" && savedShippingCost >= 0
          ? savedShippingCost
          : 25;
      const serverTotal = Math.max(
        0,
        finalSubtotal - discountAmount + shippingCost,
      );

      // A retry still refers to the same internal payment record.
      const externalReference = payment.id;

      // Build items array - always show each product individually on MP's checkout page
      let preferenceItems: Array<{
        id: string;
        title: string;
        description: string;
        quantity: number;
        unit_price: number;
        currency_id: string;
      }> = [];

      const retryTargetProductCents = Math.round((finalSubtotal - discountAmount) * 100);
      const retrySubtotalCents = Math.round(finalSubtotal * 100);

      if (discountAmount > 0 && finalSubtotal > 0 && retrySubtotalCents > 0) {
        // Distribute discount proportionally across items
        let runningCents = 0;
        const lastIdx = validatedItems.length - 1;

        preferenceItems = validatedItems.map((item, idx) => {
          const originalItemCents = Math.round(item.unit_price * 100) * item.quantity;
          let discountedCents: number;

          if (idx === lastIdx) {
            discountedCents = retryTargetProductCents - runningCents;
          } else {
            discountedCents = Math.round((originalItemCents * retryTargetProductCents) / retrySubtotalCents);
            runningCents += discountedCents;
          }

          return {
            id: item.id,
            title: item.quantity > 1 ? `${item.title} (x${item.quantity})` : item.title,
            description: item.description,
            quantity: 1,
            unit_price: discountedCents / 100,
            currency_id: "BRL",
          };
        });
      } else {
        preferenceItems = validatedItems.map((item) => ({
          id: item.id,
          title: item.quantity > 1 ? `${item.title} (x${item.quantity})` : item.title,
          description: item.description,
          quantity: item.quantity,
          unit_price: item.unit_price,
          currency_id: "BRL",
        }));
      }

      if (shippingCost > 0) {
        preferenceItems.push({
          id: "shipping",
          title: `Frete (${shippingMethod || "Padrão"})`,
          description: `Entrega do pedido via ${shippingMethod || "Padrão"}`,
          quantity: 1,
          unit_price: shippingCost,
          currency_id: "BRL",
        });
      }

      // Final validation: ensure MP total matches serverTotal EXACTLY
      const mpTotalCents = preferenceItems.reduce(
        (sum, item) => sum + Math.round(item.unit_price * 100) * item.quantity,
        0,
      );
      const serverTotalCents = Math.round(serverTotal * 100);

      if (mpTotalCents !== serverTotalCents) {
        console.error(
          `Critical: Retry MP total ${mpTotalCents} cents does not match server total ${serverTotalCents} cents`,
        );
        return res
          .status(500)
          .json({
            error: "Não foi possível calcular o total. Tente novamente.",
          });
      }

      const preference = await createPaymentPreference({
        items: preferenceItems,
        external_reference: externalReference,
        payer: {
          email: payment.payerEmail || undefined,
          name: payment.payerName?.trim().split(/\s+/)[0],
          surname:
            payment.payerName?.trim().split(/\s+/).slice(1).join(" ") ||
            undefined,
        },
      });

      // Update the existing payment with new preference
      await storage.updatePayment(payment.id, {
        preferenceId: preference.id || null,
        externalReference,
        status: "pending",
      });

      res.json({
        preferenceId: preference.id,
        initPoint: preference.init_point,
        sandboxInitPoint: preference.sandbox_init_point,
        paymentId: payment.id,
        externalReference,
        serverTotal,
      });
    } catch (error: any) {
      console.error("Error retrying payment:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to retry payment" });
    }
  });

  app.post("/api/payments/webhook", webhookRateLimiter, async (req, res) => {
    const xSignature = req.headers["x-signature"] as string | undefined;
    const xRequestId = req.headers["x-request-id"] as string | undefined;
    const dataId = req.body?.data?.id?.toString();
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;

    if (webhookSecret && xSignature && xRequestId && dataId) {
      const isValid = verifyMercadoPagoSignature(
        xSignature,
        xRequestId,
        dataId,
        webhookSecret,
      );
      if (!isValid) {
        console.error("Webhook signature verification failed");
        return res.status(401).json({ error: "Invalid signature" });
      }
      console.log("Webhook signature verified successfully");
    } else if (webhookSecret && (!xSignature || !xRequestId)) {
      console.warn(
        "Webhook received without signature headers, but secret is configured",
      );
    } else if (!webhookSecret) {
      console.warn(
        "MERCADOPAGO_WEBHOOK_SECRET not configured - webhook signature validation disabled",
      );
    }

    // Notifications without a signature are still accepted: nothing in the body
    // is trusted, the payment is always read back from Mercado Pago.
    const { action, type } = req.body;
    const isPaymentEvent =
      type === "payment" ||
      action === "payment.created" ||
      action === "payment.updated";
    if (!isPaymentEvent || !dataId || !/^\d{1,32}$/.test(dataId)) {
      return res.sendStatus(200);
    }

    try {
      await processPaymentWebhook(dataId);
      res.sendStatus(200);
    } catch (error: any) {
      console.error(`[payments] webhook ${dataId} failed:`, error);
      // Unknown payments (such as the panel's test notice) are done with; any
      // other failure answers 500 so Mercado Pago sends the notice again.
      res.sendStatus(error?.status === 404 ? 200 : 500);
    }
  });

  function verifyMercadoPagoSignature(
    signature: string,
    xRequestId: string,
    dataId: string,
    secret: string,
  ): boolean {
    try {
      const parts = signature.split(",");
      let ts: string | undefined;
      let hash: string | undefined;

      parts.forEach((part) => {
        const [key, value] = part.split("=");
        if (key && value) {
          if (key.trim() === "ts") {
            ts = value.trim();
          } else if (key.trim() === "v1") {
            hash = value.trim();
          }
        }
      });

      if (!ts || !hash) {
        console.error("Invalid signature format: missing ts or v1");
        return false;
      }

      const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;

      const calculatedSignature = crypto
        .createHmac("sha256", secret)
        .update(manifest)
        .digest("hex");

      // Use timing-safe comparison to prevent timing attacks
      if (hash.length !== calculatedSignature.length) {
        return false;
      }

      return crypto.timingSafeEqual(
        Buffer.from(hash, "hex"),
        Buffer.from(calculatedSignature, "hex"),
      );
    } catch (error) {
      console.error("Error verifying signature:", error);
      return false;
    }
  }

  async function processPaymentWebhook(paymentId: string) {
    const gateway = await getPaymentDetails(paymentId);
    if (!gateway.external_reference) return;

    const payment = await storage.getPaymentByExternalReference(
      gateway.external_reference,
    );
    if (!payment) {
      console.warn(`[payments] webhook ${paymentId}: no matching record`);
      return;
    }

    const result = await settlePayment(payment.id, gateway);
    console.log(
      `[payments] webhook ${paymentId}: ${gateway.status} -> ${result.outcome}`,
    );
  }

  // Only the owner (or an admin) sees the full record. Anyone else holding the
  // reference learns the status and nothing personal.
  const publicPaymentView = (payment: Payment, user: any) =>
    user?.role === "admin" ||
    ownsRecord(user, payment.userId, payment.payerEmail)
      ? payment
      : {
          id: payment.id,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
        };

  app.get("/api/payments/:id", async (req, res, next) => {
    try {
      const payment = await storage.getPayment(req.params.id);
      if (!payment) {
        return res.status(404).json({ error: "Pagamento não encontrado" });
      }
      res.json(publicPaymentView(payment, req.user));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/payments/status/:externalReference", async (req, res, next) => {
    try {
      const payment = await storage.getPaymentByExternalReference(
        req.params.externalReference,
      );
      if (!payment) {
        return res.status(404).json({ error: "Pagamento não encontrado" });
      }
      res.json(publicPaymentView(payment, req.user));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/payments", requireAdmin, async (req, res, next) => {
    try {
      const { status, startDate, endDate, limit, offset } = req.query;

      const payments = await storage.getAllPayments({
        status: status as string | undefined,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        limit: limit ? parseInt(limit as string) : 100,
        offset: offset ? parseInt(offset as string) : 0,
      });

      res.json(payments);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/payments/stats", requireAdmin, async (req, res, next) => {
    try {
      const stats = await storage.getPaymentStats();
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/orders", requireAdmin, async (req, res, next) => {
    try {
      const orders = await storage.getAllOrders();
      res.json(orders);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/orders/:id", requireAdmin, async (req, res, next) => {
    try {
      const orderData = await storage.getOrderWithItems(req.params.id);
      if (!orderData) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }
      res.json(orderData);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/admin/orders/:id/loggi-shipment", requireAdmin, async (req, res, next) => {
    try {
      if (!isLoggiEnabled()) {
        return res.status(503).json({ error: "Loggi not configured" });
      }

      const order = await storage.getOrderWithItems(req.params.id);
      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const STORE_ORIGIN_ZIP = process.env.STORE_ORIGIN_ZIP || "36015260";

      const items = order.items || [];
      const packages = [{
        weight: items.reduce((sum: number, it: any) => {
          const w = parseFloat(it.weight || '0.3');
          return sum + w * (it.quantity || 1);
        }, 0),
        height: 15,
        width: 20,
        length: 30,
        declaredValue: parseFloat((order.order as any)?.totalAmount || (order as any).totalAmount || (order.order as any)?.total || '0'),
      }];

      const orderData = (order.order || order) as any;
      const destName = orderData.customerName || orderData.shippingName || '';
      const destPhone = (orderData.customerPhone || orderData.shippingPhone || '').replace(/\D/g, '');
      const destZip = (orderData.shippingZip || '').replace(/\D/g, '');
      const destAddress = [orderData.shippingAddress, orderData.shippingNumber, orderData.shippingNeighborhood]
        .filter(Boolean).join(', ');
      const destCity = orderData.shippingCity || '';
      const destState = orderData.shippingState || '';

      if (!destZip || !destAddress || !destCity) {
        return res.status(400).json({ error: "Endereço de entrega incompleto. CEP, endereço e cidade são obrigatórios." });
      }

      const shipmentResult = await createLoggiShipment({
        originName: "Empório Gelada",
        originPhone: "553232365994",
        originZip: STORE_ORIGIN_ZIP,
        originAddress: "Av. Pedro Henrique Krambeck, nº 1249, Centro",
        originCity: "Juiz de Fora",
        originState: "MG",
        destinationName: destName,
        destinationPhone: destPhone,
        destinationZip: destZip,
        destinationAddress: destAddress,
        destinationCity: destCity,
        destinationState: destState,
        packages,
        externalOrderId: req.params.id,
      });

      await storage.updateOrderLoggiInfo(
        req.params.id,
        shipmentResult.loggiKey,
        shipmentResult.loggiKey,
        shipmentResult.trackingCode || undefined,
      );

      res.json(shipmentResult);
    } catch (error: any) {
      console.error("Loggi shipment error:", error);
      res.status(500).json({ error: error.message || "Failed to create Loggi shipment" });
    }
  });

  app.post("/api/admin/orders/:id/loggi-label", requireAdmin, async (req, res, next) => {
    try {
      if (!isLoggiEnabled()) {
        return res.status(503).json({ error: "Loggi not configured" });
      }

      const order = await storage.getOrder(req.params.id);
      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }
      if (!order.loggiKey) {
        return res.status(400).json({ error: "No Loggi shipment found for this order. Create a shipment first." });
      }

      const labelResult = await getLoggiLabel([order.loggiKey]);
      res.json(labelResult);
    } catch (error: any) {
      console.error("Loggi label error:", error);
      res.status(500).json({ error: error.message || "Failed to generate Loggi label" });
    }
  });

  app.get("/api/admin/orders/:id/loggi-tracking", requireAdmin, async (req, res, next) => {
    try {
      if (!isLoggiEnabled()) {
        return res.status(503).json({ error: "Loggi not configured" });
      }

      const order = await storage.getOrder(req.params.id);
      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const trackingId = order.loggiKey || order.trackingCode;
      if (!trackingId) {
        return res.status(400).json({ error: "No tracking information available" });
      }

      const trackingResult = await getLoggiTracking(trackingId);
      res.json(trackingResult);
    } catch (error: any) {
      console.error("Loggi tracking error:", error);
      res.status(500).json({ error: error.message || "Failed to get Loggi tracking" });
    }
  });

  app.get("/api/shipping/loggi-status", (req, res) => {
    res.json({ enabled: isLoggiEnabled() });
  });

  app.get("/api/shipping/melhorenvio-status", (req, res) => {
    res.json({ enabled: isMelhorEnvioEnabled() });
  });

  // ===== MELHOR ENVIO ADMIN ROUTES =====

  app.post("/api/admin/orders/:id/melhorenvio/cart", requireAdmin, async (req, res) => {
    try {
      if (!isMelhorEnvioEnabled()) {
        return res.status(503).json({ error: "Melhor Envio não está configurado" });
      }

      const orderData = await storage.getOrderWithItems(req.params.id);
      if (!orderData) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }
      const order = (orderData.order || orderData) as any;
      const items = orderData.items || [];

      if (order.melhorEnvioCartId) {
        return res.status(400).json({
          error: "Este pedido já possui uma remessa Melhor Envio criada",
          cartId: order.melhorEnvioCartId,
        });
      }

      // Try body first, then existing order field, then parse [me:NNN] from shippingMethod
      let serviceId = parseInt(String(req.body.serviceId || order.melhorEnvioServiceId || "0"), 10);
      if (!serviceId) {
        const m = (order.shippingMethod || "").match(/\[me:(\d+)\]/);
        if (m) serviceId = parseInt(m[1], 10);
      }
      if (!serviceId) {
        return res.status(400).json({
          error: "ID do serviço (serviceId) é obrigatório. Recalcule o frete e selecione uma opção do Melhor Envio.",
        });
      }

      const STORE_ORIGIN_ZIP_LOCAL = process.env.STORE_ORIGIN_ZIP || "36015260";
      const fromName = process.env.MELHOR_ENVIO_FROM_NAME || "Empório Gelada";
      const fromPhone = process.env.MELHOR_ENVIO_FROM_PHONE || "553232365994";
      const fromEmail = process.env.MELHOR_ENVIO_FROM_EMAIL || "contato@emporiogelada.com.br";
      const fromDocument = process.env.MELHOR_ENVIO_FROM_DOCUMENT || "";
      const fromCompanyDocument = process.env.MELHOR_ENVIO_FROM_COMPANY_DOCUMENT || undefined;
      const fromAddress = process.env.MELHOR_ENVIO_FROM_ADDRESS || "Av. Pedro Henrique Krambeck";
      const fromNumber = process.env.MELHOR_ENVIO_FROM_NUMBER || "1249";
      const fromComplement = process.env.MELHOR_ENVIO_FROM_COMPLEMENT || undefined;
      const fromDistrict = process.env.MELHOR_ENVIO_FROM_DISTRICT || "Centro";
      const fromCity = process.env.MELHOR_ENVIO_FROM_CITY || "Juiz de Fora";
      const fromState = process.env.MELHOR_ENVIO_FROM_STATE || "MG";

      if (!fromDocument) {
        return res.status(400).json({
          error: "Configure MELHOR_ENVIO_FROM_DOCUMENT (CPF/CNPJ do remetente) nas variáveis de ambiente.",
        });
      }

      const totalWeight = items.reduce((sum: number, it: any) => {
        const w = parseFloat(String(it.weight || it.product?.weight || "0.5"));
        return sum + w * (it.quantity || 1);
      }, 0);
      const maxHeight = Math.max(2, ...items.map((it: any) => parseFloat(String(it.height || it.product?.height || "10"))));
      const maxWidth = Math.max(11, ...items.map((it: any) => parseFloat(String(it.width || it.product?.width || "15"))));
      const sumLength = items.reduce((sum: number, it: any) => sum + parseFloat(String(it.length || it.product?.length || "20")) * (it.quantity || 1), 0);

      const productsList = items.map((it: any) => ({
        name: it.productName || it.product?.name || "Produto",
        quantity: it.quantity || 1,
        unitary_value: parseFloat(String(it.price || it.product?.price || "0")),
      }));

      const insuranceValue = parseFloat(String(order.totalAmount || order.total || "0")) || 0;

      const destZip = (order.shippingZip || "").replace(/\D/g, "");
      const destAddress = order.shippingAddress || "";
      if (!destZip || !destAddress || !order.shippingCity) {
        return res.status(400).json({
          error: "Endereço de entrega incompleto. CEP, endereço e cidade são obrigatórios.",
        });
      }

      const cartResult = await addToMelhorEnvioCart({
        serviceId,
        fromName,
        fromPhone,
        fromEmail,
        fromDocument,
        fromCompanyDocument,
        fromAddress,
        fromNumber,
        fromComplement,
        fromDistrict,
        fromCity,
        fromState,
        fromZip: STORE_ORIGIN_ZIP_LOCAL,
        toName: order.shippingName || order.customerName || "",
        toPhone: (order.shippingPhone || order.customerPhone || "").replace(/\D/g, ""),
        toEmail: order.shippingEmail || undefined,
        toDocument: order.fiscalCpf || undefined,
        toAddress: destAddress,
        toNumber: order.shippingNumber || "S/N",
        toComplement: order.shippingComplement || undefined,
        toDistrict: order.shippingNeighborhood || order.shippingDistrict || "Centro",
        toCity: order.shippingCity,
        toState: order.shippingState || "",
        toZip: destZip,
        packageWeight: Math.max(0.1, totalWeight),
        packageHeight: Math.max(2, Math.min(100, maxHeight)),
        packageWidth: Math.max(11, Math.min(100, maxWidth)),
        packageLength: Math.max(16, Math.min(100, sumLength)),
        insuranceValue,
        externalOrderId: req.params.id,
        productsList,
        collect: (process.env.MELHOR_ENVIO_COLLECT || "false").toLowerCase() === "true",
        collectScheduledDate: process.env.MELHOR_ENVIO_COLLECT_DATE || undefined,
      });

      await storage.updateOrderMelhorEnvio(req.params.id, {
        cartId: cartResult.cartId,
        serviceId,
        status: cartResult.status,
        protocol: cartResult.protocol,
      });

      res.json(cartResult);
    } catch (error: any) {
      console.error("Melhor Envio cart error:", error);
      let errorMsg = error.message || "Falha ao criar remessa Melhor Envio";
      // Translate common ME 422 errors to clear Portuguese guidance
      if (errorMsg.includes("unidade LATAM Cargo") || errorMsg.includes("LATAM")) {
        errorMsg =
          "LATAM Cargo éFácil requer agendamento de coleta ou unidade LATAM cadastrada. " +
          "Ative a coleta configurando MELHOR_ENVIO_COLLECT=true nas variáveis de ambiente, " +
          "ou escolha outro serviço (Jadlog, Correios) para este pedido.";
      } else if (errorMsg.includes("solicitação de coleta")) {
        errorMsg =
          "Este serviço requer agendamento de coleta. Configure MELHOR_ENVIO_COLLECT=true nas variáveis de ambiente.";
      }
      res.status(500).json({ error: errorMsg });
    }
  });

  app.post("/api/admin/orders/:id/melhorenvio/checkout", requireAdmin, async (req, res) => {
    try {
      if (!isMelhorEnvioEnabled()) {
        return res.status(503).json({ error: "Melhor Envio não está configurado" });
      }
      const order = await storage.getOrder(req.params.id);
      if (!order) return res.status(404).json({ error: "Pedido não encontrado" });
      if (!order.melhorEnvioCartId) {
        return res.status(400).json({ error: "Crie a remessa antes de pagar (carrinho)" });
      }
      const result = await checkoutMelhorEnvioCart([order.melhorEnvioCartId]);
      await storage.updateOrderMelhorEnvio(req.params.id, {
        status: result.paid ? "paid" : result.status,
      });
      res.json(result);
    } catch (error: any) {
      console.error("Melhor Envio checkout error:", error);
      res.status(500).json({ error: error.message || "Falha ao pagar etiqueta Melhor Envio" });
    }
  });

  app.post("/api/admin/orders/:id/melhorenvio/label", requireAdmin, async (req, res) => {
    try {
      if (!isMelhorEnvioEnabled()) {
        return res.status(503).json({ error: "Melhor Envio não está configurado" });
      }
      const order = await storage.getOrder(req.params.id);
      if (!order) return res.status(404).json({ error: "Pedido não encontrado" });
      if (!order.melhorEnvioCartId) {
        return res.status(400).json({ error: "Crie e pague a remessa antes de gerar a etiqueta" });
      }
      const generated = await generateMelhorEnvioLabel([order.melhorEnvioCartId]);
      const printed = await printMelhorEnvioLabel([order.melhorEnvioCartId], "public");
      const updateData: any = {
        status: generated.status || "generated",
        labelUrl: printed.url || undefined,
      };
      if (generated.trackingCode) {
        updateData.trackingCode = generated.trackingCode;
      }
      await storage.updateOrderMelhorEnvio(req.params.id, updateData);
      res.json({ status: generated.status, labelUrl: printed.url, trackingCode: generated.trackingCode });
    } catch (error: any) {
      console.error("Melhor Envio label error:", error);
      res.status(500).json({ error: error.message || "Falha ao gerar etiqueta Melhor Envio" });
    }
  });

  app.get("/api/admin/orders/:id/melhorenvio/tracking", requireAdmin, async (req, res) => {
    try {
      if (!isMelhorEnvioEnabled()) {
        return res.status(503).json({ error: "Melhor Envio não está configurado" });
      }
      const order = await storage.getOrder(req.params.id);
      if (!order) return res.status(404).json({ error: "Pedido não encontrado" });
      if (!order.melhorEnvioCartId) {
        return res.status(400).json({ error: "Sem remessa Melhor Envio para este pedido" });
      }
      const tracking = await getMelhorEnvioTracking([order.melhorEnvioCartId]);
      const result = tracking[order.melhorEnvioCartId] || { status: "unknown", events: [] };

      // Persist new tracking code if returned
      const updates: any = { status: result.status };
      if (result.trackingCode && result.trackingCode !== order.trackingCode) {
        updates.trackingCode = result.trackingCode;
      }
      if (result.trackingCode || result.status) {
        await storage.updateOrderMelhorEnvio(req.params.id, updates);
      }

      res.json(result);
    } catch (error: any) {
      console.error("Melhor Envio tracking error:", error);
      res.status(500).json({ error: error.message || "Falha ao rastrear Melhor Envio" });
    }
  });

  app.post("/api/admin/orders/:id/melhorenvio/cancel", requireAdmin, async (req, res) => {
    try {
      if (!isMelhorEnvioEnabled()) {
        return res.status(503).json({ error: "Melhor Envio não está configurado" });
      }
      const order = await storage.getOrder(req.params.id);
      if (!order) return res.status(404).json({ error: "Pedido não encontrado" });
      if (!order.melhorEnvioCartId) {
        return res.status(400).json({ error: "Sem remessa Melhor Envio para cancelar" });
      }
      const result = await cancelMelhorEnvioShipment(
        order.melhorEnvioCartId,
        parseInt(String(req.body.reasonId || "2"), 10),
        String(req.body.description || "Cancelado pelo lojista"),
      );
      // Clear all ME fields so admin can create a new shipment
      await storage.updateOrderMelhorEnvio(req.params.id, {
        cartId: null,
        serviceId: null,
        status: null,
        protocol: null,
        labelUrl: null,
      });
      res.json(result);
    } catch (error: any) {
      console.error("Melhor Envio cancel error:", error);
      res.status(500).json({ error: error.message || "Falha ao cancelar remessa" });
    }
  });

  app.get(
    "/api/admin/dashboard/stats",
    requireAdmin,
    async (req, res, next) => {
      try {
        const stats = await storage.getAdminDashboardStats();
        res.json(stats);
      } catch (error) {
        next(error);
      }
    },
  );

  app.post("/api/payments/verify-and-create-order", paymentVerifyRateLimiter, async (req, res, next) => {
    try {
      const { externalReference } = req.body;
      if (!externalReference || typeof externalReference !== "string") {
        return res.status(400).json({ error: "Referência do pagamento ausente" });
      }
      // Mercado Pago ids are numeric; its return URL sends the text "null" when
      // the buyer leaves without paying.
      const paymentId = /^\d{1,32}$/.test(String(req.body.paymentId ?? ""))
        ? String(req.body.paymentId)
        : null;

      const payment =
        await storage.getPaymentByExternalReference(externalReference);
      if (!payment) {
        return res.status(404).json({ error: "Pagamento não encontrado" });
      }

      let gateway: GatewaySnapshot | null = null;
      if (!payment.orderId && isMercadoPagoConfigured()) {
        try {
          if (paymentId) {
            gateway = await getPaymentDetails(paymentId);
          } else if (payment.status !== "approved") {
            const attempts =
              await searchPaymentsByExternalReference(externalReference);
            gateway =
              attempts.find((attempt) => attempt.status === "approved") ??
              attempts[0] ??
              null;
          }
        } catch (mpError) {
          console.error(
            `[payments] could not check ${payment.id} with Mercado Pago:`,
            mpError,
          );
        }
      }

      const result = await settlePayment(payment.id, gateway);
      switch (result.outcome) {
        case "order": {
          const { id, orderNumber, status, totalAmount } = result.order;
          return res.json({
            order: { id, orderNumber, status, totalAmount },
            ...(result.created ? { created: true } : { alreadyCreated: true }),
          });
        }
        case "not_approved":
          return res
            .status(400)
            .json({ error: "Payment not approved", status: result.status });
        case "mismatch":
          return res
            .status(400)
            .json({ error: "Este pagamento não corresponde a este pedido" });
        case "not_found":
          return res.status(404).json({ error: "Pagamento não encontrado" });
        default:
          return res.status(500).json({
            error:
              "Seu pagamento foi aprovado, mas não conseguimos registrar o pedido. Fale com a loja informando a referência do pagamento.",
          });
      }
    } catch (error) {
      next(error);
    }
  });

  // Public: Store settings (for shipping configuration)
  app.get("/api/store/shipping-config", async (req, res, next) => {
    try {
      const freeShippingThreshold = await storage.getStoreSetting(
        "free_shipping_threshold",
      );
      res.json({
        freeShippingThreshold: freeShippingThreshold
          ? parseFloat(freeShippingThreshold)
          : null,
        freeShippingEnabled:
          freeShippingThreshold !== undefined &&
          parseFloat(freeShippingThreshold) > 0,
      });
    } catch (error) {
      next(error);
    }
  });

  // ADMIN: Store Settings CRUD
  app.get("/api/admin/settings", requireAdmin, async (req, res, next) => {
    try {
      const settings = await storage.getAllStoreSettings();
      res.json(settings);
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/admin/settings/:key", requireAdmin, async (req, res, next) => {
    try {
      const { value, description } = req.body;
      if (value === undefined) {
        return res.status(400).json({ error: "Value is required" });
      }
      await storage.setStoreSetting(req.params.key, String(value), description);
      res.json({ success: true, key: req.params.key, value });
    } catch (error) {
      next(error);
    }
  });

  // ADMIN: Coupon CRUD
  app.get("/api/admin/coupons", requireAdmin, async (req, res, next) => {
    try {
      const coupons = await storage.getAllCoupons();
      res.json(coupons);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/admin/coupons/:id", requireAdmin, async (req, res, next) => {
    try {
      const coupon = await storage.getCoupon(req.params.id);
      if (!coupon) {
        return res.status(404).json({ error: "Cupom não encontrado" });
      }
      res.json(coupon);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/admin/coupons", requireAdmin, async (req, res, next) => {
    try {
      const data = insertCouponSchema.parse(req.body);
      const coupon = await storage.createCoupon(data);
      res.status(201).json(coupon);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      next(error);
    }
  });

  app.patch("/api/admin/coupons/:id", requireAdmin, async (req, res, next) => {
    try {
      const coupon = await storage.updateCoupon(req.params.id, req.body);
      if (!coupon) {
        return res.status(404).json({ error: "Cupom não encontrado" });
      }
      res.json(coupon);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/admin/coupons/:id", requireAdmin, async (req, res, next) => {
    try {
      const success = await storage.deleteCoupon(req.params.id);
      if (!success) {
        return res.status(404).json({ error: "Cupom não encontrado" });
      }
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  app.get(
    "/api/admin/coupons/:id/stats",
    requireAdmin,
    async (req, res, next) => {
      try {
        const stats = await storage.getCouponStats(req.params.id);
        res.json(stats);
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/admin/coupons-stats", requireAdmin, async (req, res, next) => {
    try {
      const stats = await storage.getAllCouponStats();
      res.json(stats);
    } catch (error) {
      next(error);
    }
  });

  // PUBLIC: Validate coupon at checkout
  app.post("/api/coupons/validate", couponValidateRateLimiter, async (req, res, next) => {
    try {
      const { code, cartItems: items, subtotal } = req.body;

      if (!code) {
        return res.status(400).json({ error: "Informe o código do cupom" });
      }

      const coupon = await storage.getCouponByCode(code);
      if (!coupon) {
        return res.status(404).json({ error: "Cupom não encontrado" });
      }

      // Check if coupon is active
      if (!coupon.isActive) {
        return res.status(400).json({ error: "Este cupom não está ativo" });
      }

      // Check date validity
      const now = new Date();
      if (coupon.startDate && new Date(coupon.startDate) > now) {
        return res.status(400).json({ error: "Este cupom ainda não começou a valer" });
      }
      if (coupon.expiresAt && new Date(coupon.expiresAt) < now) {
        return res.status(400).json({ error: "Este cupom expirou" });
      }

      // Check usage limits
      if (
        coupon.maxUsageCount &&
        coupon.currentUsageCount >= coupon.maxUsageCount
      ) {
        return res.status(400).json({ error: "Este cupom atingiu o limite de uso" });
      }

      // Check minimum order amount
      const orderSubtotal = parseFloat(subtotal || "0");
      if (
        coupon.minOrderAmount &&
        orderSubtotal < parseFloat(coupon.minOrderAmount)
      ) {
        return res.status(400).json({
          error: `Este cupom vale para compras a partir de R$ ${parseFloat(coupon.minOrderAmount).toFixed(2).replace(".", ",")}`,
        });
      }

      // Check product/collection eligibility
      let eligibleSubtotal = orderSubtotal;
      if (
        coupon.appliesTo === "products" &&
        coupon.productIds &&
        coupon.productIds.length > 0
      ) {
        eligibleSubtotal = 0;
        for (const item of items || []) {
          if (coupon.productIds.includes(item.productId)) {
            eligibleSubtotal += parseFloat(item.price) * item.quantity;
          }
        }
        if (eligibleSubtotal === 0) {
          return res
            .status(400)
            .json({ error: "Este cupom não vale para os itens da sacola" });
        }
      } else if (
        coupon.appliesTo === "collections" &&
        coupon.collectionIds &&
        coupon.collectionIds.length > 0
      ) {
        eligibleSubtotal = 0;
        for (const item of items || []) {
          const product = await storage.getProduct(item.productId);
          if (product && coupon.collectionIds.includes(product.collectionId)) {
            eligibleSubtotal += parseFloat(item.price) * item.quantity;
          }
        }
        if (eligibleSubtotal === 0) {
          return res
            .status(400)
            .json({ error: "Este cupom não vale para os itens da sacola" });
        }
      }

      // Calculate discount
      let discountAmount = 0;
      if (coupon.discountType === "fixed") {
        discountAmount = Math.min(
          parseFloat(coupon.discountValue),
          eligibleSubtotal,
        );
      } else {
        discountAmount =
          (eligibleSubtotal * parseFloat(coupon.discountValue)) / 100;
      }

      res.json({
        valid: true,
        coupon: {
          id: coupon.id,
          code: coupon.code,
          discountType: coupon.discountType,
          discountValue: coupon.discountValue,
          description: coupon.description,
          freeShipping: coupon.freeShipping,
        },
        discountAmount: discountAmount.toFixed(2),
        eligibleSubtotal: eligibleSubtotal.toFixed(2),
      });
    } catch (error) {
      next(error);
    }
  });

  // ==================== SUPPORT SYSTEM ====================

  // Customer: Get user's tickets
  app.get("/api/support/tickets", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const tickets = await storage.getUserSupportTickets(user.id);
      res.json(tickets);
    } catch (error) {
      next(error);
    }
  });

  // Customer: Get ticket with messages
  app.get("/api/support/tickets/:id", requireAuth, async (req, res, next) => {
    try {
      const user = req.user as any;
      const ticket = await storage.getSupportTicket(req.params.id);

      if (!ticket) {
        return res.status(404).json({ error: "Ticket not found" });
      }

      // Check ownership or admin
      if (ticket.userId !== user.id && user.role !== "admin") {
        return res.status(403).json({ error: "Acesso negado" });
      }

      const messages = await storage.getTicketMessages(ticket.id);

      // Mark messages as read for current user
      const senderType = user.role === "admin" ? "admin" : "customer";
      await storage.markMessagesAsRead(ticket.id, senderType);

      res.json({ ticket, messages });
    } catch (error) {
      next(error);
    }
  });

  // Customer: Create new ticket
  app.post("/api/support/tickets", requireAuth, supportRateLimiter, async (req, res, next) => {
    try {
      const user = req.user as any;
      const ticketInput = supportTicketSchema.safeParse(req.body);
      if (!ticketInput.success) {
        return res
          .status(400)
          .json({ error: "Preencha o assunto e a mensagem" });
      }
      const { subject, message, orderId } = ticketInput.data;

      // The reference may be an order number or the start of an order id, but it
      // is only ever looked up among this customer's own orders.
      let finalOrderId: string | null = null;
      if (orderId) {
        const reference = orderId.toUpperCase();
        const ownOrders = await storage.getUserOrders(
          user.id,
          verifiedEmail(user),
        );
        const match = ownOrders.find(
          (order) =>
            order.orderNumber?.toUpperCase() === reference ||
            (reference.length >= 6 &&
              (order.id.toUpperCase().startsWith(reference) ||
                order.orderNumber?.toUpperCase().endsWith(reference))),
        );
        finalOrderId = match?.id ?? null;
      }

      const ticket = await storage.createSupportTicket({
        userId: user.id,
        customerEmail: user.email,
        customerName: user.name || user.email.split("@")[0],
        subject,
        orderId: finalOrderId,
        status: "open",
        priority: "normal",
      });

      // Create first message
      const supportMessage = await storage.createSupportMessage({
        ticketId: ticket.id,
        senderType: "customer",
        senderName: user.name || user.email.split("@")[0],
        senderEmail: user.email,
        message,
      });

      // Send email notification to admins
      const baseUrl = getPublicBaseUrl(req);
      sendSupportNotification(
        ticket.id,
        supportMessage.id,
        "new_ticket",
        baseUrl,
      ).catch(console.error);

      res.status(201).json({ ticket, message: supportMessage });
    } catch (error) {
      next(error);
    }
  });

  // Customer/Admin: Send message to ticket
  app.post(
    "/api/support/tickets/:id/messages",
    requireAuth,
    supportRateLimiter,
    async (req, res, next) => {
      try {
        const user = req.user as any;
        const { message } = req.body;

        if (typeof message !== "string" || !message.trim() || message.length > 5000) {
          return res.status(400).json({ error: "Escreva uma mensagem de até 5000 caracteres" });
        }

        const ticket = await storage.getSupportTicket(req.params.id);
        if (!ticket) {
          return res.status(404).json({ error: "Ticket not found" });
        }

        // Check access
        if (ticket.userId !== user.id && user.role !== "admin") {
          return res.status(403).json({ error: "Acesso negado" });
        }

        if (ticket.status === "closed") {
          return res
            .status(400)
            .json({ error: "Cannot reply to closed ticket" });
        }

        const senderType = user.role === "admin" ? "admin" : "customer";
        const supportMessage = await storage.createSupportMessage({
          ticketId: ticket.id,
          senderType,
          senderName: user.name || user.email.split("@")[0],
          senderEmail: user.email,
          message,
        });

        // Reopen if was waiting
        if (ticket.status === "waiting" && senderType === "customer") {
          await storage.updateSupportTicket(ticket.id, { status: "open" });
        }

        // Set to waiting if admin replied
        if (senderType === "admin" && ticket.status === "open") {
          await storage.updateSupportTicket(ticket.id, { status: "waiting" });
        }

        // Send email notification
        const baseUrl = getPublicBaseUrl(req);
        sendSupportNotification(
          ticket.id,
          supportMessage.id,
          "new_message",
          baseUrl,
        ).catch(console.error);

        res.status(201).json(supportMessage);
      } catch (error) {
        next(error);
      }
    },
  );

  // Admin: Get all tickets
  app.get(
    "/api/admin/support/tickets",
    requireAdmin,
    async (req, res, next) => {
      try {
        const { status, priority } = req.query;
        const tickets = await storage.getAllSupportTickets({
          status: status as string | undefined,
          priority: priority as string | undefined,
        });

        // Get unread counts for each ticket
        const ticketsWithCounts = await Promise.all(
          tickets.map(async (ticket) => {
            const unreadCount = await storage.getUnreadMessageCount(
              ticket.id,
              "admin",
            );
            return { ...ticket, unreadCount };
          }),
        );

        res.json(ticketsWithCounts);
      } catch (error) {
        next(error);
      }
    },
  );

  // Admin: Update ticket status/priority
  app.patch(
    "/api/admin/support/tickets/:id",
    requireAdmin,
    async (req, res, next) => {
      try {
        const { status, priority } = req.body;
        const updateData: any = {};

        if (status) updateData.status = status;
        if (priority) updateData.priority = priority;

        const updated = await storage.updateSupportTicket(
          req.params.id,
          updateData,
        );
        if (!updated) {
          return res.status(404).json({ error: "Ticket not found" });
        }

        res.json(updated);
      } catch (error) {
        next(error);
      }
    },
  );

  // Admin: Close ticket
  app.post(
    "/api/admin/support/tickets/:id/close",
    requireAdmin,
    async (req, res, next) => {
      try {
        const closed = await storage.closeSupportTicket(req.params.id);
        if (!closed) {
          return res.status(404).json({ error: "Ticket not found" });
        }
        res.json(closed);
      } catch (error) {
        next(error);
      }
    },
  );

  // ---- Promotions public ----
  app.get("/api/promotions/active", async (_req, res, next) => {
    try {
      res.json(await fetchActivePromos());
    } catch (error) { next(error); }
  });

  // ---- Promotions CRM ----
  app.get("/api/admin/promotions", requireAdmin, async (req, res, next) => {
    try {
      const all = await storage.getAllPromotions();
      res.json(all);
    } catch (error) { next(error); }
  });

  app.post("/api/admin/promotions", requireAdmin, async (req, res, next) => {
    try {
      const { insertPromotionSchema } = await import("@shared/schema");
      const data = insertPromotionSchema.parse({
        ...req.body,
        startDate: new Date(req.body.startDate),
        endDate: new Date(req.body.endDate),
      });
      const promo = await storage.createPromotion(data);
      res.status(201).json(promo);
    } catch (error) { next(error); }
  });

  app.put("/api/admin/promotions/:id", requireAdmin, async (req, res, next) => {
    try {
      const updates: any = { ...req.body };
      if (updates.startDate) updates.startDate = new Date(updates.startDate);
      if (updates.endDate) updates.endDate = new Date(updates.endDate);
      const promo = await storage.updatePromotion(req.params.id, updates);
      if (!promo) return res.status(404).json({ error: "Not found" });
      res.json(promo);
    } catch (error) { next(error); }
  });

  app.delete("/api/admin/promotions/:id", requireAdmin, async (req, res, next) => {
    try {
      const ok = await storage.deletePromotion(req.params.id);
      if (!ok) return res.status(404).json({ error: "Not found" });
      res.json({ message: "Deleted" });
    } catch (error) { next(error); }
  });

  app.get("/api/admin/promotions/:id/insights", requireAdmin, async (req, res, next) => {
    try {
      const insights = await storage.getPromotionInsights(req.params.id);
      res.json(insights);
    } catch (error) { next(error); }
  });

  // ─────────────────────────────────────────────
  // CASHBACK ROUTES
  // ─────────────────────────────────────────────

  // Admin: list all rules
  app.get("/api/admin/cashback/dashboard", requireAdmin, async (_req, res, next) => {
    try {
      const data = await storage.getCashbackDashboard();
      res.json(data);
    } catch (error) { next(error); }
  });

  app.get("/api/admin/cashback/rules", requireAdmin, async (_req, res, next) => {
    try {
      const rules = await storage.getAllCashbackRules();
      res.json(rules);
    } catch (error) { next(error); }
  });

  // Admin: create rule (validates no duplicate target, checks hierarchy)
  app.post("/api/admin/cashback/rules", requireAdmin, async (req, res, next) => {
    try {
      const { targetType, targetId, targetName, percentage, isActive } = req.body;
      if (!targetType || !targetId || !targetName || percentage === undefined) {
        return res.status(400).json({ error: "Campos obrigatórios: targetType, targetId, targetName, percentage" });
      }
      const existing = await storage.getCashbackRuleByTarget(targetType, targetId);
      if (existing) {
        return res.status(409).json({ error: "Já existe uma regra de cashback para este agrupamento" });
      }
      const rule = await storage.createCashbackRule({ targetType, targetId, targetName, percentage: String(percentage), isActive: isActive !== false });
      res.status(201).json(rule);
    } catch (error) { next(error); }
  });

  // Admin: update rule
  app.put("/api/admin/cashback/rules/:id", requireAdmin, async (req, res, next) => {
    try {
      const { percentage, isActive, targetName } = req.body;
      const updates: any = {};
      if (percentage !== undefined) updates.percentage = String(percentage);
      if (isActive !== undefined) updates.isActive = isActive;
      if (targetName !== undefined) updates.targetName = targetName;
      const rule = await storage.updateCashbackRule(req.params.id, updates);
      if (!rule) return res.status(404).json({ error: "Regra não encontrada" });
      res.json(rule);
    } catch (error) { next(error); }
  });

  // Admin: delete rule
  app.delete("/api/admin/cashback/rules/:id", requireAdmin, async (req, res, next) => {
    try {
      const ok = await storage.deleteCashbackRule(req.params.id);
      if (!ok) return res.status(404).json({ error: "Regra não encontrada" });
      res.json({ message: "Regra excluída" });
    } catch (error) { next(error); }
  });

  // Admin: get & update cashback settings (stored in storeSettings)
  app.get("/api/admin/cashback/settings", requireAdmin, async (_req, res, next) => {
    try {
      const minPurchase = await storage.getStoreSetting("cashback_min_purchase") ?? "0";
      const maxDiscountPct = await storage.getStoreSetting("cashback_max_discount_pct") ?? "100";
      const enabled = await storage.getStoreSetting("cashback_enabled") ?? "true";
      res.json({ minPurchase: Number(minPurchase), maxDiscountPct: Number(maxDiscountPct), enabled: enabled === "true" });
    } catch (error) { next(error); }
  });

  app.put("/api/admin/cashback/settings", requireAdmin, async (req, res, next) => {
    try {
      const { minPurchase, maxDiscountPct, enabled } = req.body;
      if (minPurchase !== undefined) await storage.setStoreSetting("cashback_min_purchase", String(minPurchase), "Valor mínimo de compra para usar cashback");
      if (maxDiscountPct !== undefined) await storage.setStoreSetting("cashback_max_discount_pct", String(maxDiscountPct), "Máximo (%) do valor da compra que pode ser abatido com cashback");
      if (enabled !== undefined) await storage.setStoreSetting("cashback_enabled", String(enabled), "Cashback habilitado");
      const saved = {
        minPurchase: Number(await storage.getStoreSetting("cashback_min_purchase") ?? "0"),
        maxDiscountPct: Number(await storage.getStoreSetting("cashback_max_discount_pct") ?? "100"),
        enabled: (await storage.getStoreSetting("cashback_enabled") ?? "true") === "true",
      };
      res.json(saved);
    } catch (error) { next(error); }
  });

  // Customer: get wallet (balance + transactions)
  app.get("/api/cashback/wallet", requireAuth, async (req: any, res, next) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ error: "Não autenticado" });
      const user = await storage.getUser(userId);
      const transactions = await storage.getUserCashbackTransactions(userId);
      const enabled = (await storage.getStoreSetting("cashback_enabled") ?? "true") === "true";
      const minPurchase = Number(await storage.getStoreSetting("cashback_min_purchase") ?? "0");
      const maxDiscountPct = Number(await storage.getStoreSetting("cashback_max_discount_pct") ?? "100");
      res.json({
        balance: Number(user?.cashbackBalance ?? 0),
        transactions,
        enabled,
        minPurchase,
        maxDiscountPct,
      });
    } catch (error) { next(error); }
  });

  // Admin: manually credit cashback for an order
  app.post("/api/admin/cashback/credit/:orderId", requireAdmin, async (req, res, next) => {
    try {
      const order = await storage.getOrder(req.params.orderId);
      if (!order || !order.userId) return res.status(404).json({ error: "Pedido não encontrado ou sem usuário" });
      await storage.creditCashbackForOrder(order.id, order.userId);
      res.json({ message: "Cashback creditado" });
    } catch (error) { next(error); }
  });

  // Customer: check how much cashback would be applied
  app.post("/api/cashback/preview", requireAuth, async (req: any, res, next) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ error: "Não autenticado" });
      const { orderTotal, useCashback } = req.body;
      if (!useCashback) return res.json({ discount: 0, newTotal: orderTotal });

      const enabled = (await storage.getStoreSetting("cashback_enabled") ?? "true") === "true";
      if (!enabled) return res.json({ discount: 0, newTotal: orderTotal, error: "Cashback desabilitado" });

      const minPurchase = Number(await storage.getStoreSetting("cashback_min_purchase") ?? "0");
      if (orderTotal < minPurchase) {
        return res.json({ discount: 0, newTotal: orderTotal, error: `Compra mínima de R$ ${minPurchase.toFixed(2)} para usar cashback` });
      }

      const maxDiscountPct = Number(await storage.getStoreSetting("cashback_max_discount_pct") ?? "100");
      const user = await storage.getUser(userId);
      const balance = Number(user?.cashbackBalance ?? 0);
      const maxDiscount = (orderTotal * maxDiscountPct) / 100;
      const discount = Math.min(balance, maxDiscount);
      res.json({ discount: Math.round(discount * 100) / 100, newTotal: Math.max(0, orderTotal - discount) });
    } catch (error) { next(error); }
  });

  // ─────────────────────────────────────────────
  // REFERRAL ROUTES
  // ─────────────────────────────────────────────

  // Public: get referral program info + discount details by code
  app.get("/api/referral/info/:code", async (req, res, next) => {
    try {
      const enabled = (await storage.getStoreSetting("referral_enabled") ?? "true") === "true";
      if (!enabled) return res.status(404).json({ error: "Programa de indicação não ativo" });
      const refCode = await storage.getReferralCodeByCode(req.params.code);
      if (!refCode) return res.status(404).json({ error: "Código de indicação inválido" });
      const referrer = await storage.getUser(refCode.userId);
      const rewardType = (await storage.getStoreSetting("referral_reward_type")) ?? "percentage";
      const rewardValue = Number(await storage.getStoreSetting("referral_reward_value") ?? "10");
      const minReferredPurchase = Number(await storage.getStoreSetting("referral_min_referred_purchase") ?? "0");
      const referredRewardType = (await storage.getStoreSetting("referral_referred_reward_type")) ?? "percentage";
      const referredRewardValue = Number(await storage.getStoreSetting("referral_referred_reward_value") ?? "0");
      res.json({
        valid: true,
        referrerName: referrer?.name?.split(" ")[0] ?? "um amigo",
        rewardType,
        rewardValue,
        minReferredPurchase,
        referredRewardType,
        referredRewardValue,
      });
    } catch (error) { next(error); }
  });

  // Customer: get or create own referral code
  app.get("/api/referral/code", requireAuth, async (req: any, res, next) => {
    try {
      const code = await storage.getOrCreateReferralCode(req.user.id);
      const baseUrl = getPublicBaseUrl(req);
      res.json({ ...code, link: `${baseUrl}/ref/${code.code}` });
    } catch (error) { next(error); }
  });

  // Customer: my referral history
  app.get("/api/referral/my", requireAuth, async (req: any, res, next) => {
    try {
      const list = await storage.getReferralsByReferrer(req.user.id);
      const reward = await storage.getAvailableReferralReward(req.user.id);
      const availableCount = await storage.countAvailableReferralRewards(req.user.id);
      const rewardType = (await storage.getStoreSetting("referral_reward_type")) ?? "percentage";
      const rewardValue = Number(await storage.getStoreSetting("referral_reward_value") ?? "10");
      const minReferrerPurchase = Number(await storage.getStoreSetting("referral_min_referrer_purchase") ?? "0");
      res.json({ referrals: list, availableReward: reward ?? null, availableCount, rewardType, rewardValue, minReferrerPurchase });
    } catch (error) { next(error); }
  });

  // Customer: check referred discount for their first purchase (uses referral code from query)
  app.get("/api/referral/referred-discount", requireAuth, async (req: any, res, next) => {
    try {
      const { code } = req.query;
      if (!code) return res.json({ applicable: false });
      const enabled = (await storage.getStoreSetting("referral_enabled") ?? "true") === "true";
      if (!enabled) return res.json({ applicable: false });
      const refCode = await storage.getReferralCodeByCode(String(code));
      if (!refCode) return res.json({ applicable: false });
      // Must not be self-referral
      if (refCode.userId === req.user.id) return res.json({ applicable: false, reason: "Você não pode usar o seu próprio código" });
      // Check if user is a first-time buyer
      const userOrders = await storage.getUserOrders(req.user.id);
      if (userOrders.length > 0) return res.json({ applicable: false, reason: "Desconto válido apenas para a primeira compra" });
      const referredRewardType = (await storage.getStoreSetting("referral_referred_reward_type")) ?? "percentage";
      const referredRewardValue = Number(await storage.getStoreSetting("referral_referred_reward_value") ?? "0");
      if (referredRewardValue <= 0) return res.json({ applicable: false });
      res.json({ applicable: true, rewardType: referredRewardType, rewardValue: referredRewardValue });
    } catch (error) { next(error); }
  });

  // Customer: check if user has available referral reward (GET for checkout UI)
  app.get("/api/referral/preview", requireAuth, async (req: any, res, next) => {
    try {
      const reward = await storage.getAvailableReferralReward(req.user.id);
      if (!reward) return res.json({ hasReward: false, availableCount: 0 });
      const availableCount = await storage.countAvailableReferralRewards(req.user.id);
      const rewardType = (await storage.getStoreSetting("referral_reward_type")) ?? reward.rewardType ?? "percentage";
      const rewardValue = Number(await storage.getStoreSetting("referral_reward_value") ?? reward.rewardValue ?? "10");
      const minReferrerPurchase = Number(await storage.getStoreSetting("referral_min_referrer_purchase") ?? "0");
      res.json({ hasReward: true, availableCount, rewardType, rewardValue, minReferrerPurchase });
    } catch (error) { next(error); }
  });

  // Customer: apply referral reward at checkout (preview)
  app.post("/api/referral/preview", requireAuth, async (req: any, res, next) => {
    try {
      const { orderTotal } = req.body;
      const reward = await storage.getAvailableReferralReward(req.user.id);
      if (!reward) return res.json({ discount: 0, applicable: false });
      const minPurchase = Number(reward.minReferrerPurchase ?? 0);
      if (orderTotal < minPurchase) {
        return res.json({ discount: 0, applicable: false, reason: `Compra mínima de R$ ${minPurchase.toFixed(2)} para usar o desconto de indicação` });
      }
      let discount = 0;
      if (reward.rewardType === "percentage") {
        discount = (orderTotal * Number(reward.rewardValue)) / 100;
      } else {
        discount = Number(reward.rewardValue);
      }
      discount = Math.min(discount, orderTotal);
      res.json({ discount: Math.round(discount * 100) / 100, applicable: true, reward });
    } catch (error) { next(error); }
  });

  // Admin: get settings
  app.get("/api/admin/referral/settings", requireAdmin, async (_req, res, next) => {
    try {
      res.json({
        enabled: (await storage.getStoreSetting("referral_enabled") ?? "true") === "true",
        minReferredPurchase: Number(await storage.getStoreSetting("referral_min_referred_purchase") ?? "0"),
        rewardType: (await storage.getStoreSetting("referral_reward_type")) ?? "percentage",
        rewardValue: Number(await storage.getStoreSetting("referral_reward_value") ?? "10"),
        minReferrerPurchase: Number(await storage.getStoreSetting("referral_min_referrer_purchase") ?? "0"),
        referredRewardType: (await storage.getStoreSetting("referral_referred_reward_type")) ?? "percentage",
        referredRewardValue: Number(await storage.getStoreSetting("referral_referred_reward_value") ?? "0"),
      });
    } catch (error) { next(error); }
  });

  // Admin: update settings
  app.put("/api/admin/referral/settings", requireAdmin, async (req, res, next) => {
    try {
      const { enabled, minReferredPurchase, rewardType, rewardValue, minReferrerPurchase, referredRewardType, referredRewardValue } = req.body;
      if (enabled !== undefined) await storage.setStoreSetting("referral_enabled", String(enabled), "Programa de indicação habilitado");
      if (minReferredPurchase !== undefined) await storage.setStoreSetting("referral_min_referred_purchase", String(minReferredPurchase), "Compra mínima do indicado para qualificar");
      if (rewardType !== undefined) await storage.setStoreSetting("referral_reward_type", rewardType, "Tipo de recompensa do indicador (percentage/fixed)");
      if (rewardValue !== undefined) await storage.setStoreSetting("referral_reward_value", String(rewardValue), "Valor da recompensa do indicador");
      if (minReferrerPurchase !== undefined) await storage.setStoreSetting("referral_min_referrer_purchase", String(minReferrerPurchase), "Compra mínima do indicador para usar o desconto");
      if (referredRewardType !== undefined) await storage.setStoreSetting("referral_referred_reward_type", referredRewardType, "Tipo de recompensa do indicado (percentage/fixed)");
      if (referredRewardValue !== undefined) await storage.setStoreSetting("referral_referred_reward_value", String(referredRewardValue), "Valor da recompensa do indicado na primeira compra");
      res.json({ message: "Configurações salvas" });
    } catch (error) { next(error); }
  });

  // Admin: list all referrals
  app.get("/api/admin/referral/list", requireAdmin, async (_req, res, next) => {
    try {
      const list = await storage.getAllReferrals(200);
      res.json(list);
    } catch (error) { next(error); }
  });

  return httpServer;
}
