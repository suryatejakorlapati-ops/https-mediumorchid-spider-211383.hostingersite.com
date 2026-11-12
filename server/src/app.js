const express = require("express");
const path = require("path");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const authRoutes = require("./routes/auth.routes");
const adminRoutes = require("./routes/admin.routes");
const supportRoutes = require("./routes/support.routes");
const profileRoutes = require("./routes/profile.routes");
const companyRoutes = require("./routes/company.routes");
const categoryRoutes = require("./routes/category.routes");
const productRoutes = require("./routes/product.routes");
const catalogueRoutes = require("./routes/catalogue.routes");
const quotationRoutes = require("./routes/quotation.routes");
const notificationRoutes = require("./routes/notification.routes");
const customerNotificationRoutes = require("./routes/customer-notification.routes");
const wishlistRoutes = require("./routes/wishlist.routes");
const reportRoutes = require("./routes/report.routes");
const sellerSettingsRoutes = require("./routes/seller-settings.routes");
const sellerDashboardRoutes = require("./routes/seller-dashboard.routes");
const customerSettingsRoutes = require("./routes/customer-settings.routes");
const customerDashboardRoutes = require("./routes/customer-dashboard.routes");
const productReportRoutes = require("./routes/product-report.routes");
const userSupportTicketRoutes = require("./routes/user-support-ticket.routes");
const manufacturerAuthorizationRoutes = require("./routes/manufacturer-authorization.routes");
const manufacturerLeadRoutes = require("./routes/manufacturer-lead.routes");
const homeRoutes = require("./routes/home.routes");
const searchRoutes = require("./routes/search.routes");
const { errorHandler, notFound } = require("./middleware/error.middleware");

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
const allowedOrigins = new Set([
  "http://localhost:5173",
  ...String(process.env.CLIENT_URL || "").split(","),
  ...String(process.env.CLIENT_URLS || "").split(","),
].map(origin => origin.trim().replace(/\/$/, "")).filter(Boolean));
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    // Requests without an Origin header are not browser cross-origin requests.
    if (!origin || allowedOrigins.has(origin.replace(/\/$/, ""))) return callback(null, true);
    return callback(null, false);
  },
}));
// Company logos are capped at 200 KB; base64 encoding requires a slightly larger JSON envelope.
app.use(express.json({ limit: "6mb" }));
app.use(cookieParser());
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: "draft-8", legacyHeaders: false }));

app.get("/api/health", async (req, res) => {
  if (req.query.deep !== "1") return res.json({ status: "ok" });
  try {
    await require("./config/database").pool.query("SELECT 1");
    return res.json({ status: "ok", database: "ok" });
  } catch {
    return res.status(503).json({ status: "degraded", database: "unavailable" });
  }
});
app.use("/api/auth", authRoutes);
app.use("/api/home", homeRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/companies", companyRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/seller/products", productRoutes);
app.use("/api/catalogue", catalogueRoutes);
app.use("/api", quotationRoutes);
app.use("/api/seller/notifications", notificationRoutes);
app.use("/api/customer/notifications", customerNotificationRoutes);
app.use("/api/manufacturer/notifications", require("./routes/manufacturer-notification.routes"));
app.use("/api/customer/wishlist", wishlistRoutes);
app.use("/api/seller/reports", reportRoutes);
app.use("/api/seller/settings", sellerSettingsRoutes);
app.use("/api/seller/dashboard", sellerDashboardRoutes);
app.use("/api/customer/settings", customerSettingsRoutes);
app.use("/api/customer/dashboard", customerDashboardRoutes);
app.use("/api/customer/product-reports", productReportRoutes);
app.use("/api/support-tickets", userSupportTicketRoutes);
app.use("/api/brand-authorizations", manufacturerAuthorizationRoutes);
app.use("/api", manufacturerLeadRoutes);
app.use("/api", profileRoutes);
app.use("/api", notFound);

const publicDir = path.resolve(__dirname, "../public");
const assetHeaders = (res, filePath) => {
  if (/[-.][A-Za-z0-9_-]{8,}\.(?:js|css|svg|png|jpe?g|webp|woff2?)$/i.test(filePath)) {
    res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
  } else {
    res.setHeader("Cache-Control", "public, max-age=86400");
  }
};
app.use("/assets", express.static(path.join(publicDir, "assets"), {
  index: false,
  fallthrough: false,
  maxAge: "30d",
  immutable: true,
  setHeaders: assetHeaders,
}));
app.use("/assests", express.static(path.join(publicDir, "assests"), {
  index: false,
  fallthrough: false,
  maxAge: "1d",
  setHeaders: assetHeaders,
}));
app.use(express.static(publicDir, { index: false, fallthrough: true, setHeaders: assetHeaders }));
app.use((req, res, next) => {
  if (!["GET", "HEAD"].includes(req.method)) return next();
  if (req.path === "/index.html") {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.sendFile(path.join(publicDir, "index.html"), (error) => error && next(error));
  }
  if (req.path === "/assets" || req.path.startsWith("/assets/") || req.path === "/assests" || req.path.startsWith("/assests/") || path.extname(req.path)) return next();
  if (!req.accepts("html")) return next();
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.sendFile(path.join(publicDir, "index.html"), (error) => error && next(error));
});
app.use(notFound);
app.use(errorHandler);

module.exports = app;
