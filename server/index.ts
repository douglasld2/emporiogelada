import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import session from "express-session";
import passport from "./auth";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import path from "path";
import PgSession from "connect-pg-simple";
import pg from "pg";
import { getAppSecret, securityHeaders } from "./security";

const app = express();
const httpServer = createServer(app);

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(compression());

// Trust proxy for production (required for secure cookies behind reverse proxy)
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

// Serve attached_assets directory in both dev and production
app.use(
  "/attached_assets",
  express.static(path.resolve(process.cwd(), "attached_assets")),
);

// Configure session store
const sessionConfig: any = {
  secret: getAppSecret(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    // The store and its API share one domain. "lax" keeps other sites from
    // sending requests as the signed-in customer, and the return from Mercado
    // Pago still works because it is a plain page navigation.
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
};

// Use PostgreSQL session store in production
if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
  });
  
  // Create session table if it doesn't exist
  pool.query(`
    CREATE TABLE IF NOT EXISTS "session" (
      "sid" varchar NOT NULL COLLATE "default",
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL,
      CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
    );
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
  `).catch(err => console.error('Failed to create session table:', err));
  
  const pgSession = PgSession(session);
  sessionConfig.store = new pgSession({
    pool,
    tableName: "session",
  });
}

app.use(session(sessionConfig));

app.use(passport.initialize());
app.use(passport.session());

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      // Response bodies stay out of the log: they carry customers' personal data.
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  // Unknown API addresses answer 404 instead of falling through to the page.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Não encontrado" });
  });

  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) {
      console.error(`${req.method} ${req.path} failed:`, err);
    }
    if (res.headersSent) return next(err);

    // Internal details (SQL, file paths) are for the log only.
    const error =
      status >= 500
        ? "Algo deu errado do nosso lado. Tente novamente em instantes."
        : "Não foi possível processar a solicitação.";
    res.status(status).json({ error, message: error });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      // Not supported on Windows, where the server would fail to start.
      reusePort: process.platform !== "win32",
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
})();
