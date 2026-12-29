const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const seedData = require("./seed-data.json");

const host = "localhost";
const port = Number(process.env.PORT || 3000);
const root = __dirname;
const dataDirectory = path.join(root, "data");
const databasePath = path.join(dataDirectory, "lost-and-found.sqlite");
const maxBodyBytes = 20 * 1024 * 1024;
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 5;
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminPassword || adminPassword.length < 12) {
  console.error("Set ADMIN_PASSWORD to a password of at least 12 characters before starting the server.");
  process.exit(1);
}
const passwordSalt = randomBytes(16);
const passwordHash = scryptSync(adminPassword, passwordSalt, 64);
const sessions = new Map();
const loginAttempts = new Map();
const publicFiles = new Set(["index.html", "app.js", "style.css"]);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

fs.mkdirSync(dataDirectory, { recursive: true });
const database = new DatabaseSync(databasePath);
database.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    date TEXT NOT NULL,
    description TEXT NOT NULL,
    reporter TEXT NOT NULL,
    contact TEXT NOT NULL,
    image TEXT NOT NULL,
    status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,
    item_name TEXT NOT NULL,
    claimant_name TEXT NOT NULL,
    claimant_contact TEXT NOT NULL,
    proof TEXT NOT NULL,
    status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBodyBytes) {
        const error = new Error("Request body exceeds the 20 MB limit.");
        error.statusCode = 413;
        reject(error);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const error = new Error("Request body must be valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function validateRecords(records, fields, label) {
  if (!Array.isArray(records)) {
    const error = new Error(`${label} must be an array.`);
    error.statusCode = 400;
    throw error;
  }
  for (const [index, record] of records.entries()) {
    if (!record || typeof record !== "object" || fields.some((field) => typeof record[field] !== "string")) {
      const error = new Error(`${label}[${index}] is missing required string fields.`);
      error.statusCode = 400;
      throw error;
    }
  }
  const ids = records.map((record) => record.id);
  if (new Set(ids).size !== ids.length) {
    const error = new Error(`${label} contains duplicate IDs.`);
    error.statusCode = 400;
    throw error;
  }
}

function getData() {
  const items = database.prepare(`
    SELECT id, type, name, category, location, date, description, reporter, image, status
    FROM items ORDER BY rowid
  `).all();
  const claims = database.prepare(`
    SELECT id, item_id AS itemId, item_name AS itemName, claimant_name AS claimantName, status
    FROM claims ORDER BY rowid
  `).all();
  const legacyMigrationPending = !database
    .prepare("SELECT value FROM app_meta WHERE key = 'legacy_migration_checked'")
    .get();
  return { items, claims, legacyMigrationPending };
}

function getAdminData() {
  const items = database.prepare(`
    SELECT id, type, name, category, location, date, description, reporter, contact, image, status
    FROM items ORDER BY rowid
  `).all();
  const claims = database.prepare(`
    SELECT id, item_id AS itemId, item_name AS itemName, claimant_name AS claimantName,
      claimant_contact AS claimantContact, proof, status
    FROM claims ORDER BY rowid
  `).all();
  return { items, claims };
}

function getSessionToken(request) {
  const cookies = request.headers.cookie || "";
  const match = cookies.match(/(?:^|;\s*)iu_admin_session=([a-f0-9]{64})/);
  return match ? match[1] : null;
}

function hasAdminSession(request) {
  const token = getSessionToken(request);
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function setSessionCookie(response, token, maxAgeSeconds, secure) {
  response.setHeader(
    "Set-Cookie",
    `iu_admin_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`
  );
}

function newId(prefix, minimum, maximum, table) {
  const exists = database.prepare(`SELECT 1 FROM ${table} WHERE id = ?`);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = `${prefix}-${Math.floor(minimum + Math.random() * (maximum - minimum + 1))}`;
    if (!exists.get(id)) return id;
  }
  throw new Error(`Could not allocate a unique ${prefix} ID.`);
}

function replaceData(items, claims) {
  validateRecords(items, [
    "id", "type", "name", "category", "location", "date",
    "description", "reporter", "contact", "image", "status"
  ], "items");
  validateRecords(claims, [
    "id", "itemId", "itemName", "claimantName", "claimantContact", "proof", "status"
  ], "claims");

  database.exec("BEGIN");
  try {
    database.exec("DELETE FROM claims; DELETE FROM items;");
    const addItem = database.prepare(`
      INSERT INTO items (id, type, name, category, location, date, description, reporter, contact, image, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const addClaim = database.prepare(`
      INSERT INTO claims (id, item_id, item_name, claimant_name, claimant_contact, proof, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of items) {
      addItem.run(
        item.id, item.type, item.name, item.category, item.location, item.date,
        item.description, item.reporter, item.contact, item.image, item.status
      );
    }
    for (const claim of claims) {
      addClaim.run(
        claim.id, claim.itemId, claim.itemName, claim.claimantName,
        claim.claimantContact, claim.proof, claim.status
      );
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

if (!database.prepare("SELECT value FROM app_meta WHERE key = 'initialized'").get()) {
  replaceData(seedData.items, seedData.claims);
  database.prepare("INSERT INTO app_meta (key, value) VALUES ('initialized', 'true')").run();
}

async function serveApi(request, response, pathname) {
  if (request.method === "POST" && pathname === "/api/login") {
    const ip = request.socket.remoteAddress || "unknown";
    const attempt = loginAttempts.get(ip);
    if (attempt && attempt.lockedUntil > Date.now()) {
      sendJson(response, 429, { error: "Too many failed attempts. Try again in 15 minutes." });
      return true;
    }

    const body = await readJson(request);
    const providedPassword = body && typeof body.password === "string" ? body.password : "";
    const candidateHash = scryptSync(providedPassword, passwordSalt, 64);
    if (!timingSafeEqual(candidateHash, passwordHash)) {
      const current = attempt && attempt.lockedUntil <= Date.now() ? { count: 0 } : (attempt || { count: 0 });
      current.count += 1;
      if (current.count >= maxLoginAttempts) current.lockedUntil = Date.now() + loginWindowMs;
      loginAttempts.set(ip, current);
      sendJson(response, 401, { error: "Incorrect admin password." });
      return true;
    }

    loginAttempts.delete(ip);
    const token = randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + sessionLifetimeMs);
    setSessionCookie(response, token, Math.floor(sessionLifetimeMs / 1000), Boolean(request.socket.encrypted));
    sendJson(response, 200, { authenticated: true, legacyMigrationPending: getData().legacyMigrationPending });
    return true;
  }
  if (request.method === "POST" && pathname === "/api/logout") {
    const token = getSessionToken(request);
    if (token) sessions.delete(token);
    setSessionCookie(response, "", 0, Boolean(request.socket.encrypted));
    sendJson(response, 200, { authenticated: false });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/session") {
    sendJson(response, 200, { authenticated: hasAdminSession(request) });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/data") {
    sendJson(response, 200, getData());
    return true;
  }
  if (request.method === "POST" && pathname === "/api/items") {
    const body = await readJson(request);
    const fields = ["type", "name", "category", "location", "date", "description", "reporter", "contact", "image"];
    if (!body || fields.some((field) => typeof body[field] !== "string") || !["Lost", "Found"].includes(body.type)) {
      sendJson(response, 400, { error: "A valid lost or found item report is required." });
      return true;
    }
    const id = newId("LF", 200, 998, "items");
    database.prepare(`
      INSERT INTO items (id, type, name, category, location, date, description, reporter, contact, image, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `).run(id, body.type, body.name, body.category, body.location, body.date, body.description, body.reporter, body.contact, body.image);
    sendJson(response, 200, { ...getData(), createdId: id });
    return true;
  }
  if (request.method === "POST" && pathname === "/api/claims") {
    const body = await readJson(request);
    if (!body || ["itemId", "claimantName", "claimantContact", "proof"].some((field) => typeof body[field] !== "string")) {
      sendJson(response, 400, { error: "A valid claim request is required." });
      return true;
    }
    const item = database.prepare("SELECT name, status FROM items WHERE id = ?").get(body.itemId);
    if (!item || item.status !== "Active") {
      sendJson(response, 400, { error: "The selected item is not available for claims." });
      return true;
    }
    const id = newId("CLM", 300, 998, "claims");
    database.prepare(`
      INSERT INTO claims (id, item_id, item_name, claimant_name, claimant_contact, proof, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Pending')
    `).run(id, body.itemId, item.name, body.claimantName, body.claimantContact, body.proof);
    sendJson(response, 200, getData());
    return true;
  }
  if (pathname.startsWith("/api/admin/") && !hasAdminSession(request)) {
    sendJson(response, 401, { error: "Admin login is required." });
    return true;
  }
  if (request.method === "GET" && pathname === "/api/admin/data") {
    sendJson(response, 200, getAdminData());
    return true;
  }
  if (request.method === "POST" && pathname === "/api/admin/migrate") {
    const body = await readJson(request);
    const pending = !database
      .prepare("SELECT value FROM app_meta WHERE key = 'legacy_migration_checked'")
      .get();
    if (pending) {
      if (body && (body.items !== undefined || body.claims !== undefined)) {
        if (!Array.isArray(body.items) || !Array.isArray(body.claims)) {
          sendJson(response, 400, { error: "Both items and claims arrays are required for migration." });
          return true;
        }
        replaceData(body.items, body.claims);
      }
      database.prepare(`
        INSERT INTO app_meta (key, value) VALUES ('legacy_migration_checked', 'true')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run();
    }
    sendJson(response, 200, getAdminData());
    return true;
  }
  const claimMatch = pathname.match(/^\/api\/admin\/claims\/([^/]+)$/);
  if (request.method === "PATCH" && claimMatch) {
    const body = await readJson(request);
    if (!body || !["Pending", "Approved", "Rejected", "Returned"].includes(body.status)) {
      sendJson(response, 400, { error: "Invalid claim status." });
      return true;
    }
    const claimId = decodeURIComponent(claimMatch[1]);
    const result = database.prepare("UPDATE claims SET status = ? WHERE id = ?").run(body.status, claimId);
    if (!result.changes) {
      sendJson(response, 404, { error: "Claim not found." });
      return true;
    }
    if (body.status === "Returned") {
      database.prepare("UPDATE items SET status = 'Returned' WHERE id = (SELECT item_id FROM claims WHERE id = ?)").run(claimId);
    }
    sendJson(response, 200, getAdminData());
    return true;
  }
  const itemMatch = pathname.match(/^\/api\/admin\/items\/([^/]+)$/);
  if (request.method === "DELETE" && itemMatch) {
    const result = database.prepare("DELETE FROM items WHERE id = ?").run(decodeURIComponent(itemMatch[1]));
    if (!result.changes) {
      sendJson(response, 404, { error: "Item not found." });
      return true;
    }
    sendJson(response, 200, getAdminData());
    return true;
  }
  if (request.method === "POST" && pathname === "/api/admin/reset") {
    replaceData(seedData.items, seedData.claims);
    sendJson(response, 200, getAdminData());
    return true;
  }
  if (pathname.startsWith("/api/")) {
    sendJson(response, 404, { error: "API endpoint not found." });
    return true;
  }
  return false;
}

function serveStatic(response, pathname) {
  const decodedPath = decodeURIComponent(pathname);
  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.slice(1);
  if (!publicFiles.has(relativePath)) {
    sendJson(response, 404, { error: "File not found." });
    return;
  }
  const filePath = path.resolve(root, relativePath);
  const relativeToRoot = path.relative(root, filePath);
  if (relativeToRoot.startsWith("..") || path.isAbsolute(relativeToRoot)) {
    sendJson(response, 403, { error: "Access denied." });
    return;
  }
  fs.readFile(filePath, (error, contents) => {
    if (error) {
      sendJson(response, error.code === "ENOENT" ? 404 : 500, {
        error: error.code === "ENOENT" ? "File not found." : "Could not read file."
      });
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream"
    });
    response.end(contents);
  });
}

const server = http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, `http://${host}:${port}`).pathname;
    if (await serveApi(request, response, pathname)) return;
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    serveStatic(response, pathname);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) {
      sendJson(response, error.statusCode || 500, {
        error: error.statusCode ? error.message : "The request could not be completed."
      });
    }
  }
});

server.listen(port, host, () => {
  console.log(`Lost and Found app running at http://${host}:${port}`);
  console.log(`SQLite database: ${databasePath}`);
});
