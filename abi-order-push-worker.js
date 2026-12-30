const PROJECT_ID = "abi-express-fresh-delive-25a97";
const OWNER_UID = "PDR3jF30JyR9sy5BapVVLlbEp392";
const ALLOWED_ORIGIN = "https://abiexpress-9578.github.io";

function cors(origin) {
  const allowed = origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function b64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToBytes(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + "." + claim;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(serviceAccount.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + b64url(new Uint8Array(signature));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Google service authentication failed: " + JSON.stringify(data));
  return data.access_token;
}

async function firestoreGet(path, accessToken) {
  const response = await fetch(
    "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents/" + path,
    { headers: { Authorization: "Bearer " + accessToken } }
  );
  if (!response.ok) throw new Error("Firestore read failed (" + response.status + ").");
  return response.json();
}

async function verifyCustomer(idToken, apiKey) {
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + apiKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken })
  });
  const data = await response.json();
  if (!response.ok || !data.users?.[0]?.localId) throw new Error("Customer authentication failed.");
  return data.users[0].localId;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (origin !== ALLOWED_ORIGIN) return new Response("Origin not allowed", { status: 403, headers });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers });

    try {
      if (!env.FIREBASE_SERVICE_ACCOUNT || !env.FIREBASE_WEB_API_KEY) {
        throw new Error("Worker secrets are not configured.");
      }
      const body = await request.json();
      const orderId = String(body.orderId || "");
      const idToken = String(body.idToken || "");
      if (!orderId || !idToken || orderId.length > 160) {
        return Response.json({ error: "Invalid request." }, { status: 400, headers });
      }

      const customerUid = await verifyCustomer(idToken, env.FIREBASE_WEB_API_KEY);
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      if (serviceAccount.project_id !== PROJECT_ID) throw new Error("Service account project mismatch.");
      const accessToken = await getGoogleAccessToken(serviceAccount);
      const orderDoc = await firestoreGet("orders/" + encodeURIComponent(orderId), accessToken);
      if (orderDoc.fields?.customerUid?.stringValue !== customerUid) {
        return Response.json({ error: "Order ownership check failed." }, { status: 403, headers });
      }
      if ((orderDoc.fields?.status?.stringValue || "placed") !== "placed") {
        return Response.json({ ok: true, skipped: "order-not-pending" }, { headers });
      }

      const tokenDoc = await firestoreGet("adminPushTokens/" + OWNER_UID, accessToken);
      const pushToken = tokenDoc.fields?.token?.stringValue;
      if (!pushToken) throw new Error("Admin device has not registered a push token.");

      const fcmResponse = await fetch(
        "https://fcm.googleapis.com/v1/projects/" + PROJECT_ID + "/messages:send",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + accessToken,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: {
              token: pushToken,
              data: {
                title: "ABI Express — പുതിയ ഓർഡർ",
                body: "പുതിയ customer order ലഭിച്ചു. Admin തുറന്ന് പരിശോധിക്കുക.",
                orderId
              },
              webpush: {
                headers: { Urgency: "high" },
                fcmOptions: {
                  link: "https://abiexpress-9578.github.io/Abi-Express-Customr/admin.html#ordersPage"
                }
              }
            }
          })
        }
      );
      const fcmData = await fcmResponse.json();
      if (!fcmResponse.ok) throw new Error("FCM send failed (" + fcmResponse.status + "): " + JSON.stringify(fcmData));
      return Response.json({ ok: true }, { headers });
    } catch (error) {
      return Response.json({ error: error.message || "Push send failed." }, { status: 500, headers });
    }
  }
};
