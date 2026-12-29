import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connectLambda, getStore } from "@netlify/blobs";

const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const maxBodyBytes = 5 * 1024 * 1024;
const seedData = JSON.parse(
  await readFile(new URL("../../seed-data.json", import.meta.url), "utf8")
);

function response(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
    body: JSON.stringify(body)
  };
}

function parseBody(event) {
  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64")
    : Buffer.from(event.body || "", "utf8");
  if (rawBody.length > maxBodyBytes) {
    const error = new Error("Request body exceeds the 5 MB limit.");
    error.statusCode = 413;
    throw error;
  }
  try {
    return JSON.parse(rawBody.toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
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

function validateData(items, claims) {
  validateRecords(items, [
    "id", "type", "name", "category", "location", "date",
    "description", "reporter", "contact", "image", "status"
  ], "items");
  validateRecords(claims, [
    "id", "itemId", "itemName", "claimantName", "claimantContact", "proof", "status"
  ], "claims");
}

async function getState(store) {
  let state = await store.get("state", { type: "json" });
  if (!state) {
    state = {
      items: seedData.items,
      claims: seedData.claims,
      legacyMigrationChecked: false
    };
    await store.setJSON("state", state);
  }
  return state;
}

function publicData(state) {
  return {
    items: state.items.map(({ contact, ...item }) => item),
    claims: state.claims.map(({ claimantContact, proof, ...claim }) => claim),
    legacyMigrationPending: !state.legacyMigrationChecked
  };
}

function cookieValue(event, name) {
  const cookieHeader = event.headers.cookie || event.headers.Cookie || "";
  const cookie = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : "";
}

function signSession(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function isAuthenticated(event, secret) {
  const token = cookieValue(event, "iu_admin_session");
  const [encoded, suppliedSignature] = token.split(".");
  if (!encoded || !suppliedSignature) return false;
  const expectedSignature = createHmac("sha256", secret).update(encoded).digest();
  let actualSignature;
  try {
    actualSignature = Buffer.from(suppliedSignature, "base64url");
  } catch {
    return false;
  }
  if (actualSignature.length !== expectedSignature.length ||
      !timingSafeEqual(actualSignature, expectedSignature)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return Number.isSafeInteger(payload.exp) && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function sessionCookie(event, value, maxAge) {
  const secure = event.headers["x-forwarded-proto"] === "https" ||
    process.env.CONTEXT === "production" ||
    process.env.CONTEXT === "deploy-preview";
  return `iu_admin_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function newId(prefix, minimum, maximum, records) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const id = `${prefix}-${Math.floor(minimum + Math.random() * (maximum - minimum + 1))}`;
    if (!records.some((record) => record.id === id)) return id;
  }
  throw new Error(`Could not allocate a unique ${prefix} ID.`);
}

function adminData(state) {
  return { items: state.items, claims: state.claims };
}

function normalizePath(event) {
  const path = new URL(event.rawUrl || event.path || "/", "http://localhost").pathname;
  const functionPrefix = "/.netlify/functions/api";
  return path.startsWith(functionPrefix) ? path.slice(functionPrefix.length) || "/" : path;
}

export const handler = async (event) => {
  try {
    connectLambda(event);
    const store = getStore("iu-campus-lost-and-found");
    const pathname = normalizePath(event);
    const method = event.httpMethod;

    if (method === "POST" && pathname === "/api/login") {
      const password = process.env.ADMIN_PASSWORD;
      const secret = process.env.ADMIN_SESSION_SECRET;
      if (!password || password.length < 12 || !secret || secret.length < 32) {
        return response(500, {
          error: "Set ADMIN_PASSWORD (12+ characters) and ADMIN_SESSION_SECRET (32+ characters) in Netlify environment variables."
        });
      }
      const body = parseBody(event);
      const provided = body && typeof body.password === "string" ? body.password : "";
      const expectedHash = scryptSync(password, "iu-campus-admin-password", 64);
      const providedHash = scryptSync(provided, "iu-campus-admin-password", 64);
      if (!timingSafeEqual(expectedHash, providedHash)) {
        return response(401, { error: "Incorrect admin password." });
      }
      const state = await getState(store);
      const token = signSession({
        exp: Date.now() + sessionLifetimeMs,
        nonce: randomBytes(16).toString("hex")
      }, secret);
      return response(200, {
        authenticated: true,
        legacyMigrationPending: !state.legacyMigrationChecked
      }, {
        "Set-Cookie": sessionCookie(event, token, Math.floor(sessionLifetimeMs / 1000))
      });
    }

    if (method === "POST" && pathname === "/api/logout") {
      return response(200, { authenticated: false }, {
        "Set-Cookie": sessionCookie(event, "", 0)
      });
    }

    if (method === "GET" && pathname === "/api/session") {
      const secret = process.env.ADMIN_SESSION_SECRET || "";
      return response(200, { authenticated: secret.length >= 32 && isAuthenticated(event, secret) });
    }

    if (method === "GET" && pathname === "/api/data") {
      return response(200, publicData(await getState(store)));
    }

    if (method === "POST" && pathname === "/api/items") {
      const body = parseBody(event);
      const fields = ["type", "name", "category", "location", "date", "description", "reporter", "contact", "image"];
      if (!body || fields.some((field) => typeof body[field] !== "string") ||
          !["Lost", "Found"].includes(body.type)) {
        return response(400, { error: "A valid lost or found item report is required." });
      }
      const state = await getState(store);
      const id = newId("LF", 200, 998, state.items);
      state.items.unshift({ ...body, id, status: "Active" });
      await store.setJSON("state", state);
      return response(200, { ...publicData(state), createdId: id });
    }

    if (method === "POST" && pathname === "/api/claims") {
      const body = parseBody(event);
      if (!body || ["itemId", "claimantName", "claimantContact", "proof"]
        .some((field) => typeof body[field] !== "string")) {
        return response(400, { error: "A valid claim request is required." });
      }
      const state = await getState(store);
      const item = state.items.find((record) => record.id === body.itemId && record.status === "Active");
      if (!item) return response(400, { error: "The selected item is not available for claims." });
      const id = newId("CLM", 300, 998, state.claims);
      state.claims.unshift({
        id,
        itemId: body.itemId,
        itemName: item.name,
        claimantName: body.claimantName,
        claimantContact: body.claimantContact,
        proof: body.proof,
        status: "Pending"
      });
      await store.setJSON("state", state);
      return response(200, publicData(state));
    }

    const adminPath = pathname.startsWith("/api/admin/");
    const secret = process.env.ADMIN_SESSION_SECRET || "";
    if (adminPath && (secret.length < 32 || !isAuthenticated(event, secret))) {
      return response(401, { error: "Admin login is required." });
    }

    if (method === "GET" && pathname === "/api/admin/data") {
      return response(200, adminData(await getState(store)));
    }

    if (method === "POST" && pathname === "/api/admin/migrate") {
      const state = await getState(store);
      if (!state.legacyMigrationChecked) {
        const body = parseBody(event);
        if (body && (body.items !== undefined || body.claims !== undefined)) {
          validateData(body.items, body.claims);
          state.items = body.items;
          state.claims = body.claims;
        }
        state.legacyMigrationChecked = true;
        await store.setJSON("state", state);
      }
      return response(200, adminData(state));
    }

    const claimMatch = pathname.match(/^\/api\/admin\/claims\/([^/]+)$/);
    if (method === "PATCH" && claimMatch) {
      const body = parseBody(event);
      if (!body || !["Pending", "Approved", "Rejected", "Returned"].includes(body.status)) {
        return response(400, { error: "Invalid claim status." });
      }
      const state = await getState(store);
      const claim = state.claims.find((record) => record.id === decodeURIComponent(claimMatch[1]));
      if (!claim) return response(404, { error: "Claim not found." });
      claim.status = body.status;
      if (body.status === "Returned") {
        const item = state.items.find((record) => record.id === claim.itemId);
        if (item) item.status = "Returned";
      }
      await store.setJSON("state", state);
      return response(200, adminData(state));
    }

    const itemMatch = pathname.match(/^\/api\/admin\/items\/([^/]+)$/);
    if (method === "DELETE" && itemMatch) {
      const state = await getState(store);
      const index = state.items.findIndex((record) => record.id === decodeURIComponent(itemMatch[1]));
      if (index < 0) return response(404, { error: "Item not found." });
      state.items.splice(index, 1);
      await store.setJSON("state", state);
      return response(200, adminData(state));
    }

    if (method === "POST" && pathname === "/api/admin/reset") {
      const state = {
        items: seedData.items,
        claims: seedData.claims,
        legacyMigrationChecked: true
      };
      await store.setJSON("state", state);
      return response(200, adminData(state));
    }

    return response(404, { error: "API endpoint not found." });
  } catch (error) {
    console.error(error);
    return response(error.statusCode || 500, {
      error: error.statusCode ? error.message : "The request could not be completed."
    });
  }
};
