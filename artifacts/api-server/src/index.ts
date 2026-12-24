import express from "express";
import type { Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import router from "./routes/index";
import healthRouter from "./routes/health";
import { runMigrations } from "./migrate";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "node:url";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
const mobileDir = path.resolve(backendDir, "../i-get-it-done");

const app = express();
const log = console.log;

function validateEnvironment(): void {
  const isProduction = process.env.NODE_ENV === "production";
  
  const requiredVars = ["DATABASE_URL"];
  const recommendedVars = isProduction 
    ? ["JWT_SECRET", "DEEPGRAM_API_KEY", "OPENAI_API_KEY"]
    : [];
  
  const missingRequired = requiredVars.filter(v => !process.env[v]);
  const missingRecommended = recommendedVars.filter(v => !process.env[v]);
  
  if (missingRequired.length > 0) {
    log(`ERROR: Missing required environment variables: ${missingRequired.join(", ")}`);
  }
  
  if (missingRecommended.length > 0 && isProduction) {
    log(`WARNING: Missing recommended environment variables for production: ${missingRecommended.join(", ")}`);
  }
}

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

function setupCors(app: express.Application) {
  app.use((req, res, next) => {
    const origins = new Set<string>();

    if (process.env.REPLIT_DEV_DOMAIN) {
      const devDomain = process.env.REPLIT_DEV_DOMAIN;
      origins.add(`https://${devDomain}`);
      // Also add with port 5000 for Expo Go native apps
      origins.add(`https://${devDomain}:5000`);
    }

    if (process.env.REPLIT_DOMAINS) {
      process.env.REPLIT_DOMAINS.split(",").forEach((d: string) => {
        const domain = d.trim();
        origins.add(`https://${domain}`);
        origins.add(`https://www.${domain}`); // Handle www
        // Also add with port 5000 for Expo Go native apps
        origins.add(`https://${domain}:5000`);
      });
    }

    const origin = req.header("origin");
    if (process.env.REPLIT_EXPO_DEV_DOMAIN) {
      origins.add(`https://${process.env.REPLIT_EXPO_DEV_DOMAIN}`);
    }

    if (origin && origins.has(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
      res.header(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS",
      );
      res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.header("Access-Control-Allow-Credentials", "true");
    }

    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }

    next();
  });
}

function setupBodyParsing(app: express.Application) {
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  app.use(express.urlencoded({ extended: false }));
}

function setupRequestLogging(app: express.Application) {
  app.use((req, res, next) => {
    const start = Date.now();
    const path = req.path;

    res.on("finish", () => {
      if (!path.startsWith("/api")) return;
      
      const duration = Date.now() - start;
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    });

    next();
  });
}

function getAppName(): string {
  try {
    const appJsonPath = path.resolve(mobileDir, "app.json");
    const appJsonContent = fs.readFileSync(appJsonPath, "utf-8");
    const appJson = JSON.parse(appJsonContent);
    return appJson.expo?.name || "App Landing Page";
  } catch {
    return "App Landing Page";
  }
}

function serveExpoManifest(platform: string, res: Response) {
  const manifestPath = path.resolve(
    mobileDir,
    "static-build",
    platform,
    "manifest.json",
  );

  if (!fs.existsSync(manifestPath)) {
    return res
      .status(404)
      .json({ error: `Manifest not found for platform: ${platform}` });
  }

  res.setHeader("expo-protocol-version", "1");
  res.setHeader("expo-sfv-version", "0");
  res.setHeader("content-type", "application/json");

  const manifest = fs.readFileSync(manifestPath, "utf-8");
  res.send(manifest);
}

function serveLandingPage({
  req,
  res,
  landingPageTemplate,
  appName,
}: {
  req: Request;
  res: Response;
  landingPageTemplate: string;
  appName: string;
}) {
  const forwardedProto = req.header("x-forwarded-proto");
  const protocol = forwardedProto || req.protocol || "https";
  const forwardedHost = req.header("x-forwarded-host");
  const host = forwardedHost || req.get("host");
  const baseUrl = `${protocol}://${host}`;
  const expsUrl = `${host}`;

  log(`baseUrl`, baseUrl);
  log(`expsUrl`, expsUrl);

  const html = landingPageTemplate
    .replace(/BASE_URL_PLACEHOLDER/g, baseUrl)
    .replace(/EXPS_URL_PLACEHOLDER/g, expsUrl)
    .replace(/APP_NAME_PLACEHOLDER/g, appName);

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(html);
}

function configureExpoAndLanding(app: express.Application) {
  const templatePath = path.resolve(
    backendDir,
    "src",
    "templates",
    "landing-page.html",
  );
  const landingPageTemplate = fs.readFileSync(templatePath, "utf-8");
  const appName = getAppName();

  const supportTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "support.html"),
    "utf-8"
  );
  const privacyTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "privacy.html"),
    "utf-8"
  );
  const marketingTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "marketing.html"),
    "utf-8"
  );
  const appStorePrivacyTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "app-store-privacy.html"),
    "utf-8"
  );
  const termsTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "terms.html"),
    "utf-8"
  );
  const dataDeletionTemplate = fs.readFileSync(
    path.resolve(backendDir, "src", "templates", "data-deletion.html"),
    "utf-8"
  );

  log("Serving static Expo files with dynamic manifest routing");

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith("/api")) {
      return next();
    }

    if (req.path === "/landing" || req.path === "/landing/") {
      const landingPath = path.resolve(backendDir, "../admin-dashboard/.output/public/landing/index.html");
      if (!fs.existsSync(landingPath)) {
        return res.status(503).send("The website is being built. Please try again shortly.");
      }
      return res.sendFile(landingPath, { dotfiles: "allow" });
    }

    if (req.path === "/support") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(supportTemplate);
    }

    if (req.path === "/privacy") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(privacyTemplate);
    }

    if (req.path === "/marketing") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(marketingTemplate);
    }

    if (req.path === "/app-store-privacy") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(appStorePrivacyTemplate);
    }

    if (req.path === "/terms") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(termsTemplate);
    }

    if (req.path === "/data-deletion") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(dataDeletionTemplate);
    }

    if (req.path !== "/" && req.path !== "/manifest") {
      return next();
    }

    const platform = req.header("expo-platform");
    if (platform && (platform === "ios" || platform === "android")) {
      return serveExpoManifest(platform, res);
    }

    if (req.path === "/") {
      return res.redirect(302, "/landing");
    }

    next();
  });

  app.use("/assets", express.static(path.resolve(mobileDir, "assets")));
  // Serves the web push service worker (public/sw.js) among other static files.
  app.use(express.static(path.resolve(mobileDir, "public")));
  app.use(express.static(path.resolve(mobileDir, "static-build")));

  log("Expo routing: Checking expo-platform header on / and /manifest");
}

function setupErrorHandler(app: express.Application) {
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const error = err as {
      status?: number;
      statusCode?: number;
      message?: string;
    };

    const status = error.status || error.statusCode || 500;
    const message = error.message || "Internal Server Error";

    console.error("Unhandled request error:", err);
    if (res.headersSent) return;
    // `error` is also set so the app's error handling shows the message.
    res.status(status).json({ message, error: message });
  });
}

(async () => {
  validateEnvironment();

  // Standard browser safety headers. This server also serves HTML pages
  // (landing, privacy, terms) and the Expo web build, so the content security
  // policy only blocks framing here; scripts and styles are left as they are.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          "default-src": helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
          "frame-ancestors": ["'none'"],
        },
      },
      // One day and this address only, so it is easy to take back. Raise it once
      // the site has run this way for a while and every subdomain uses https.
      strictTransportSecurity: { maxAge: 86400, includeSubDomains: false },
      frameguard: { action: "deny" },
      crossOriginResourcePolicy: { policy: "cross-origin" },
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      // Helmet's own default hides which site a visitor came from. The App Store
      // and Meta use that to credit the website, so keep what browsers do anyway.
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );
  setupCors(app);

  // Behind Replit's proxy: trust exactly one hop so req.ip is the real
  // client address (needed for meaningful per-IP rate limiting).
  app.set("trust proxy", 1);

  setupBodyParsing(app);
  app.use(cookieParser());
  
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: { error: "Too many attempts, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  app.use("/api/auth/forgot-password", authLimiter);
  app.use("/api/auth/reset-password", authLimiter);
  app.use("/api/auth/change-password", authLimiter);

  // Invite codes are bearer secrets: slow down anyone guessing them.
  const teamJoinLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: { error: "Too many attempts, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api/team/invite/accept", teamJoinLimiter);
  
  const errorReportLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: "Too many error reports" },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api/errors/report", errorReportLimiter);

  // /api/users/init needs no login, so cap how many blank users one address
  // can create.
  const userInitLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: { error: "Too many attempts, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api/users/init", userInitLimiter);
  
  setupRequestLogging(app);

  app.use("/api", healthRouter);
  app.use(router);
  const server = app;

  configureExpoAndLanding(app);

  setupErrorHandler(app);

  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`express server serving on port ${port}`);
      // Run migrations after the server is listening so deployment health
      // checks pass even if the database is slow to respond at startup.
      runMigrations().catch((err) => {
        console.error("[MIGRATIONS] Startup migration failed:", err);
      });
    },
  );
})();
