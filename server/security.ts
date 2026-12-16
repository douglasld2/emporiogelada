import type { Request, Response, NextFunction } from "express";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Secret used for sessions and signed quotes. Production refuses to start
 * without it: a publicly known fallback would let anyone forge both.
 */
export function getAppSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (isProduction) {
    throw new Error("SESSION_SECRET must be set in production");
  }
  return "emporio-gelada-development-only-secret";
}

/**
 * Public address used in e-mails and share links. Comes from configuration:
 * building it from request headers would let an attacker point someone else's
 * password-reset link at their own domain.
 */
export function getPublicBaseUrl(req?: Request): string {
  const configured = process.env.URL_APP?.trim().replace(/\/+$/, "");
  if (configured) {
    return /^https?:\/\//i.test(configured)
      ? configured
      : `https://${configured}`;
  }
  if (process.env.REPLIT_DEV_DOMAIN) {
    return `https://${process.env.REPLIT_DEV_DOMAIN}`;
  }
  if (!isProduction && req?.headers.host) {
    return `${req.protocol}://${req.headers.host}`;
  }
  return "http://localhost:5000";
}

export function securityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    // Deliberately narrow: scripts and styles are not restricted so the
    // Mercado Pago SDK and Google Fonts keep working.
    res.setHeader(
      "Content-Security-Policy",
      "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    );
  }
  next();
}
