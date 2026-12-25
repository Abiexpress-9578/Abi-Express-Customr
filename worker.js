
const FIREBASE_WEB_API_KEY = "AIzaSyDrSE6CH7GAXRi8q_pGYC75m91v4mbAikg";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function base64url(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToBytes(pem) {
  return Uint8Array.from(
    atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "")),
    c => c.charCodeAt(0)
  );
}

async function sha256(text) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  );
}

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))
  );

  return [...sig].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function encryptionKey(secret) {
  const raw = await sha256("ABI-EXPRESS-OTP-ENCRYPTION:" + secret);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptCode(secret, code) {
  const key = await encryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(code)
  );

  return base64url(iv) + "." + base64url(encrypted);
}

function base64urlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - value.length % 4) % 4);

  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

async function decryptCode(secret, value) {
  const [ivPart, dataPart] = value.split(".");
  const key = await encryptionKey(secret);

  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64urlToBytes(ivPart) },
    key,
    base64urlToBytes(dataPart)
  );

  return new TextDecoder().decode(plain);
}

async function firebaseUser(idToken) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.users || !data.users[0]) {
    throw new Error("Invalid or expired login. Please sign in again.");
  }

  const user = data.users[0];

  if (!user.localId) {
    throw new Error("Unable to verify account.");
  }

  return {
    uid: user.localId,
    email: (user.email || "").toLowerCase()
  };
}

async function firestoreAccessToken(env) {
  const service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);

  const header = base64url(new TextEncoder().encode(JSON.stringify({
    alg: "RS256",
    typ: "JWT"
  })));

  const claim = base64url(new TextEncoder().encode(JSON.stringify({
    iss: service.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));

  const unsigned = header + "." + claim;

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(service.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(unsigned)
  );

  const assertion = unsigned + "." + base64url(signature);

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });

  const tokenData = await tokenResponse.json();

  if (!tokenResponse.ok || !tokenData.access_token) {
    throw new Error("Could not connect securely to Firebase.");
  }

  return tokenData.access_token;
}

async function firestoreRequest(env, path, options = {}) {
  const token = await firestoreAccessToken(env);

  const url =
    `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const responseText = await response.text();
  let data = {};

  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch (_) {}

  if (!response.ok) {
    throw new Error(
      data.error?.message || "Firebase database request failed."
    );
  }

  return data;
}

function field(document, name) {
  if (!document?.fields?.[name]) return null;

  const value = document.fields[name];

  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("timestampValue" in value) return value.timestampValue;

  return null;
}

async function getOrder(env, orderId) {
  return firestoreRequest(
    env,
    "orders/" + encodeURIComponent(orderId)
  );
}

async function checkPartner(env, user) {
  if (!user.email) {
    throw new Error("Partner email is missing from this account.");
  }

  const partnerDoc = await firestoreRequest(
    env,
    "partners/" + encodeURIComponent(user.email)
  );

  if (field(partnerDoc, "approved") !== true) {
    throw new Error("Your partner account is not approved.");
  }

  if (field(partnerDoc, "disabled") === true) {
    throw new Error("Your partner account is disabled.");
  }

  const savedUid = field(partnerDoc, "uid");

  if (!savedUid || savedUid !== user.uid) {
    throw new Error("Partner account is not correctly linked to this login.");
  }
}

async function ensureTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS delivery_otps (
      order_id TEXT PRIMARY KEY,
      customer_uid TEXT NOT NULL,
      partner_uid TEXT,
      code_hash TEXT NOT NULL,
      encrypted_code TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0
    )
  `).run();
}

async function createDeliveryCode(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const idToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!idToken) {
    return json({ success: false, error: "Please sign in again." }, 401);
  }

  const user = await firebaseUser(idToken);
  const body = await request.json().catch(() => ({}));
  const orderId = String(body.orderId || "").trim();

  if (!orderId) {
    return json({ success: false, error: "Order ID is required." }, 400);
  }

  const order = await getOrder(env, orderId);

  if (field(order, "customerUid") !== user.uid) {
    return json({
      success: false,
      error: "You are not allowed to view this order code."
    }, 403);
  }

  if (!["confirmed", "preparing", "picked_up", "out_for_delivery"].includes(field(order, "status"))) {
    return json({
      success: false,
      error: "Your Order OTP appears after the store accepts the order."
    }, 409);
  }

  const partnerUid = field(order, "partnerUid") || null;

  await ensureTable(env);

  const now = Math.floor(Date.now() / 1000);

  const existing = await env.DB.prepare(
    "SELECT * FROM delivery_otps WHERE order_id = ?"
  ).bind(orderId).first();

  if (existing?.used === 1) {
    return json({
      success: false,
      error: "This delivery code has already been used."
    }, 409);
  }

  if (existing && existing.attempts >= 5) {
    return json({
      success: false,
      error: "This delivery code is locked after 5 incorrect attempts. Please contact support."
    }, 423);
  }

  if (existing) {
    const code = await decryptCode(
      env.OTP_HMAC_SECRET,
      existing.encrypted_code
    );

    return json({
      success: true,
      code,
      expiresAt: null,
      reused: true
    });
  }

  const code = String(
    crypto.getRandomValues(new Uint32Array(1))[0] % 10000
  ).padStart(4, "0");

  const codeHash = await hmacHex(
    env.OTP_HMAC_SECRET,
    orderId + ":" + code
  );

  const encryptedCode = await encryptCode(
    env.OTP_HMAC_SECRET,
    code
  );

  await env.DB.prepare(`
    INSERT INTO delivery_otps
      (order_id, customer_uid, partner_uid, code_hash, encrypted_code,
       created_at, expires_at, attempts, used)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)
    ON CONFLICT(order_id) DO UPDATE SET
      customer_uid = excluded.customer_uid,
      partner_uid = excluded.partner_uid,
      code_hash = excluded.code_hash,
      encrypted_code = excluded.encrypted_code,
      created_at = excluded.created_at,
      partner_uid = COALESCE(delivery_otps.partner_uid, excluded.partner_uid)
  `).bind(
    orderId,
    user.uid,
    partnerUid,
    codeHash,
    encryptedCode,
    now,
    4102444800
  ).run();

  return json({
    success: true,
    code,
    expiresAt: null,
    reused: false
  });
}

async function verifyDeliveryCode(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const idToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!idToken) {
    return json({ success: false, error: "Please sign in again." }, 401);
  }

  const user = await firebaseUser(idToken);
  await checkPartner(env, user);

  const body = await request.json().catch(() => ({}));
  const orderId = String(body.orderId || "").trim();
  const code = String(body.code || "").trim();

  if (!orderId || !/^\d{4}$/.test(code)) {
    return json({
      success: false,
      error: "Enter the 4-digit delivery code."
    }, 400);
  }

  const order = await getOrder(env, orderId);

  if (field(order, "partnerUid") !== user.uid) {
    return json({
      success: false,
      error: "This order is not assigned to your account."
    }, 403);
  }

  if (field(order, "status") !== "out_for_delivery") {
    return json({
      success: false,
      error: "This order is not waiting for delivery verification."
    }, 409);
  }

  await ensureTable(env);

  const record = await env.DB.prepare(
    "SELECT * FROM delivery_otps WHERE order_id = ?"
  ).bind(orderId).first();

  const now = Math.floor(Date.now() / 1000);

  if (!record) {
    return json({
      success: false,
      error: "Customer delivery code has not been generated yet."
    }, 404);
  }

  if (record.partner_uid && record.partner_uid !== user.uid) {
    return json({
      success: false,
      error: "This code belongs to a different delivery assignment."
    }, 403);
  }
  if (!record.partner_uid) {
    await env.DB.prepare("UPDATE delivery_otps SET partner_uid = ? WHERE order_id = ? AND partner_uid IS NULL").bind(user.uid, orderId).run();
  }

  if (record.used === 1) {
    return json({
      success: false,
      error: "This code has already been used."
    }, 409);
  }

  if (record.attempts >= 5) {
    return json({
      success: false,
      error: "Too many incorrect attempts. Contact support."
    }, 423);
  }

  const submittedHash = await hmacHex(
    env.OTP_HMAC_SECRET,
    orderId + ":" + code
  );

  if (submittedHash !== record.code_hash) {
    const nextAttempts = record.attempts + 1;

    await env.DB.prepare(
      "UPDATE delivery_otps SET attempts = ? WHERE order_id = ? AND used = 0"
    ).bind(nextAttempts, orderId).run();

    return json({
      success: false,
      error: nextAttempts >= 5
        ? "Incorrect code. Maximum 5 attempts reached. Contact support."
        : "Incorrect delivery code.",
      attemptsRemaining: Math.max(0, 5 - nextAttempts)
    }, nextAttempts >= 5 ? 423 : 400);
  }

  const claim = await env.DB.prepare(
    "UPDATE delivery_otps SET used = 1 WHERE order_id = ? AND used = 0 AND attempts < 5"
  ).bind(orderId).run();

  if (!claim.meta || claim.meta.changes !== 1) {
    return json({
      success: false,
      error: "This code was already used or locked. Refresh the order."
    }, 409);
  }

  try {
    const updateTime = new Date().toISOString();

    await firestoreRequest(
      env,
      "orders/" + encodeURIComponent(orderId) +
      "?updateMask.fieldPaths=status&updateMask.fieldPaths=deliveredAt&updateMask.fieldPaths=completedAt&updateMask.fieldPaths=updatedAt",
      {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            status: { stringValue: "delivered" },
            deliveredAt: { timestampValue: updateTime },
            completedAt: { timestampValue: updateTime },
            updatedAt: { timestampValue: updateTime }
          }
        })
      }
    );
  } catch (error) {
    await env.DB.prepare(
      "UPDATE delivery_otps SET used = 0 WHERE order_id = ?"
    ).bind(orderId).run();

    throw error;
  }

  return json({
    success: true,
    message: "Delivery verified. Order marked as delivered."
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    try {
      if (
        !env.FIREBASE_PROJECT_ID ||
        !env.FIREBASE_SERVICE_ACCOUNT_JSON ||
        !env.OTP_HMAC_SECRET ||
        !env.DB
      ) {
        return json({
          success: false,
          error: "Worker configuration is incomplete."
        }, 500);
      }

      const url = new URL(request.url);

      if (
        request.method === "POST" &&
        url.pathname === "/create-delivery-code"
      ) {
        return await createDeliveryCode(request, env);
      }

      if (
        request.method === "POST" &&
        url.pathname === "/verify-delivery-code"
      ) {
        return await verifyDeliveryCode(request, env);
      }

      if (request.method === "GET" && url.pathname === "/") {
        return json({
          success: true,
          service: "ABI Express Delivery OTP",
          routes: [
            "POST /create-delivery-code",
            "POST /verify-delivery-code"
          ]
        });
      }

      return json({
        success: false,
        error: "Not found."
      }, 404);

    } catch (error) {
      return json({
        success: false,
        error: error.message || "Unexpected server error."
      }, 500);
    }
  }
};
