import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";
import { ApiError } from "./errors.js";

// Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8188 / RFC 8291).

const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

function cleanKey(value, name) {
  return (value ?? "").trim().replace(new RegExp(`^${name}\\s*=\\s*`), "").replace(/^["']|["']$/g, "").trim();
}

// Returns null when push is not configured, or { error } when the keys are present but unusable.
export function pushConfig() {
  const publicKey = cleanKey(process.env.VAPID_PUBLIC_KEY, "VAPID_PUBLIC_KEY");
  const privateKey = cleanKey(process.env.VAPID_PRIVATE_KEY, "VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;

  const publicBytes = Buffer.from(publicKey, "base64url");
  const privateBytes = Buffer.from(privateKey, "base64url");
  if (!/^[A-Za-z0-9_-]+$/.test(publicKey) || publicBytes.length !== 65 || publicBytes[0] !== 4) {
    return { error: "VAPID_PUBLIC_KEY geçersiz. npm run vapid çıktısındaki değeri, başındaki VAPID_PUBLIC_KEY= kısmı olmadan girin." };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(privateKey) || privateBytes.length !== 32) {
    return { error: "VAPID_PRIVATE_KEY geçersiz. npm run vapid çıktısındaki değeri, başındaki VAPID_PRIVATE_KEY= kısmı olmadan girin." };
  }
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(privateBytes);
    if (!ecdh.getPublicKey().equals(publicBytes)) {
      return { error: "VAPID anahtarları birbiriyle eşleşmiyor. İkisini de aynı npm run vapid çıktısından girin." };
    }
  } catch {
    return { error: "VAPID_PRIVATE_KEY geçersiz." };
  }

  const firstEmail = (process.env.ALLOWED_EMAILS ?? "").split(",")[0]?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || (firstEmail ? `mailto:${firstEmail}` : "mailto:admin@example.com");
  return { publicKey, privateKey, subject };
}

export function requirePushConfig() {
  const config = pushConfig();
  if (!config) throw new ApiError(503, "Bildirimler yapılandırılmamış. VAPID_PUBLIC_KEY ve VAPID_PRIVATE_KEY gerekli.");
  if (config.error) throw new ApiError(503, config.error);
  return config;
}

export function generateVapidKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString("base64url"),
    privateKey: ecdh.getPrivateKey().toString("base64url"),
  };
}

export function parseSubscription(value) {
  const endpoint = value?.endpoint;
  const p256dh = value?.keys?.p256dh;
  const auth = value?.keys?.auth;
  if (typeof endpoint !== "string" || endpoint.length > 1000 || typeof p256dh !== "string" || typeof auth !== "string") {
    throw new ApiError(400, "Geçersiz bildirim aboneliği.");
  }
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new ApiError(400, "Geçersiz bildirim adresi.");
  }
  if (url.protocol !== "https:" || !PUSH_HOSTS.some((pattern) => pattern.test(url.hostname))) {
    throw new ApiError(400, "Bu bildirim servisi desteklenmiyor.");
  }
  if (Buffer.from(p256dh, "base64url").length !== 65 || Buffer.from(auth, "base64url").length !== 16) {
    throw new ApiError(400, "Geçersiz bildirim anahtarı.");
  }
  return { endpoint, p256dh, auth };
}

function hmac(key, data) {
  return createHmac("sha256", key).update(data).digest();
}

export function encryptPayload(payload, subscription, { salt = randomBytes(16), senderKeys } = {}) {
  const uaPublic = Buffer.from(subscription.p256dh, "base64url");
  const authSecret = Buffer.from(subscription.auth, "base64url");
  const sender = senderKeys ?? createECDH("prime256v1");
  if (!senderKeys) sender.generateKeys();
  const asPublic = sender.getPublicKey();
  const sharedSecret = sender.computeSecret(uaPublic);

  const prkKey = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "binary")).subarray(0, 12);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([2])]);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

export function vapidAuthorization(endpoint, config, nowSeconds = Math.floor(Date.now() / 1000)) {
  const publicKey = Buffer.from(config.publicKey, "base64url");
  const key = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      d: config.privateKey,
      x: publicKey.subarray(1, 33).toString("base64url"),
      y: publicKey.subarray(33, 65).toString("base64url"),
    },
    format: "jwk",
  });
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode({
    aud: new URL(endpoint).origin,
    exp: nowSeconds + 12 * 60 * 60,
    sub: config.subject,
  })}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `vapid t=${unsigned}.${signature}, k=${config.publicKey}`;
}

export async function sendPush(subscription, message, config) {
  const body = encryptPayload(JSON.stringify(message), subscription);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      authorization: vapidAuthorization(subscription.endpoint, config),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(24 * 60 * 60),
      urgency: "normal",
    },
    body,
    signal: AbortSignal.timeout(5000),
  });
  return response.status;
}

export async function savePushSubscription(sql, householdId, email, subscription) {
  await sql`
    INSERT INTO push_subscriptions (endpoint, household_id, email, p256dh, auth)
    VALUES (${subscription.endpoint}, ${householdId}, ${email}, ${subscription.p256dh}, ${subscription.auth})
    ON CONFLICT (endpoint) DO UPDATE
    SET household_id = EXCLUDED.household_id, email = EXCLUDED.email, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
  `;
}

export async function deletePushSubscription(sql, householdId, email, endpoint) {
  await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint} AND household_id = ${householdId} AND email = ${email}`;
}

// Best effort: a failed notification must never fail the task change that triggered it.
export async function notifyMember(sql, householdId, email, message) {
  const config = pushConfig();
  if (!config || !email) return 0;
  if (config.error) {
    console.error("Bildirim gönderilemedi:", config.error);
    return 0;
  }
  try {
    const subscriptions = await sql`
      SELECT endpoint, p256dh, auth FROM push_subscriptions
      WHERE household_id = ${householdId} AND email = ${email}
    `;
    const recipient = `${email.slice(0, 3)}***`;
    if (subscriptions.length === 0) {
      console.info(`Bildirim: ${recipient} için kayıtlı cihaz yok (${message.tag ?? "-"})`);
      return 0;
    }
    const results = await Promise.allSettled(subscriptions.map((subscription) => sendPush(subscription, message, config)));
    console.info(`Bildirim: ${recipient} → ${results.map((result) => result.status === "fulfilled" ? result.value : result.reason?.name).join(",")} (${message.tag ?? "-"})`);
    let delivered = 0;
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled" && result.value >= 200 && result.value < 300) delivered += 1;
      if (result.status === "fulfilled" && (result.value === 404 || result.value === 410)) {
        await sql`DELETE FROM push_subscriptions WHERE endpoint = ${subscriptions[index].endpoint}`;
      } else if (result.status === "rejected" || result.value >= 400) {
        console.error("Bildirim gönderilemedi:", result.status === "rejected" ? result.reason?.name : result.value);
      }
    }
    return delivered;
  } catch (error) {
    console.error("Bildirimler işlenemedi:", error?.code ?? error?.name);
    return 0;
  }
}
