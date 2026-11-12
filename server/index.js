require("dotenv").config();
const express = require("express");

const port = Number(process.env.PORT || 5000);
const host = "0.0.0.0";
let server;
let pool;

function listen(application) {
  return new Promise((resolve, reject) => {
    const instance = application.listen(port, host, () => resolve(instance));
    instance.once("error", reject);
  });
}

async function start() {
  try {
    ({ pool } = require("./src/config/database"));
    await pool.query("SELECT 1");
    const { migrate } = require("./src/config/migrate");
    await migrate();
    const { bootstrapAdmin } = require("./src/config/bootstrap-admin");
    await bootstrapAdmin();
    const app = require("./src/app");
    server = await listen(app);
    console.log(`MB Store web app and API running on ${host}:${port}`);
  } catch (error) {
    console.error("Startup checks failed", {
      name: error?.name || "Error",
      code: error?.code || "STARTUP_FAILED",
      message: error?.message || "Database startup check failed.",
    });
    const diagnostic = express();
    diagnostic.disable("x-powered-by");
    diagnostic.set("trust proxy", 1);
    diagnostic.use((_req, res) => res.status(503).json({
      code: "startup_failed",
      message: "The service could not connect to or prepare its database. Check database settings and schema permissions.",
    }));
    try {
      server = await listen(diagnostic);
      console.error(`Diagnostic server listening on ${host}:${port} with HTTP 503 responses.`);
    } catch (listenError) {
      console.error("Unable to start diagnostic server", { code: listenError?.code || "LISTEN_FAILED" });
      process.exitCode = 1;
    }
  }
}

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end().catch(error => console.error("Database pool shutdown failed", { code: error.code || "POOL_CLOSE_FAILED" }));
}

process.once("SIGTERM", () => shutdown("SIGTERM").finally(() => process.exit()));
process.once("SIGINT", () => shutdown("SIGINT").finally(() => process.exit()));

start();
