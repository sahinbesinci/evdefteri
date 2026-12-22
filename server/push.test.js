import assert from "node:assert/strict";
import { createECDH, createPublicKey, verify } from "node:crypto";
import test from "node:test";
import { encryptPayload, generateVapidKeys, parseSubscription, pushConfig, vapidAuthorization } from "./push.js";

test("payload encryption matches the RFC 8291 test vector", () => {
  const sender = createECDH("prime256v1");
  sender.setPrivateKey(Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"));
  const body = encryptPayload("When I grow up, I want to be a watermelon", {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  }, { salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"), senderKeys: sender });

  assert.equal(
    body.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("VAPID authorization is a valid ES256 JWT for the push service origin", () => {
  const keys = generateVapidKeys();
  const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", { ...keys, subject: "mailto:ev@example.com" }, 1_000);
  const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.equal(k, keys.publicKey);

  const [encodedHeader, encodedClaims, signature] = token.split(".");
  const claims = JSON.parse(Buffer.from(encodedClaims, "base64url").toString());
  assert.deepEqual(claims, { aud: "https://fcm.googleapis.com", exp: 1_000 + 12 * 3600, sub: "mailto:ev@example.com" });

  const raw = Buffer.from(keys.publicKey, "base64url");
  const publicKey = createPublicKey({
    key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") },
    format: "jwk",
  });
  assert.ok(verify("sha256", Buffer.from(`${encodedHeader}.${encodedClaims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
});

test("only https endpoints of known push services are accepted", () => {
  const keys = { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: Buffer.alloc(16).toString("base64url") };
  assert.ok(parseSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys }));
  assert.ok(parseSubscription({ endpoint: "https://web.push.apple.com/abc", keys }));
  assert.throws(() => parseSubscription({ endpoint: "https://evil.example/push", keys }), { status: 400 });
  assert.throws(() => parseSubscription({ endpoint: "http://fcm.googleapis.com/x", keys }), { status: 400 });
  assert.throws(() => parseSubscription({ endpoint: "https://fcm.googleapis.com.evil.example/x", keys }), { status: 400 });
  assert.throws(() => parseSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { ...keys, auth: "kısa" } }), { status: 400 });
});

test("VAPID keys are cleaned of pasted prefixes and quotes, and mismatched or malformed keys are reported", () => {
  const previous = { pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY };
  const keys = generateVapidKeys();
  const other = generateVapidKeys();
  try {
    process.env.VAPID_PUBLIC_KEY = ` VAPID_PUBLIC_KEY=${keys.publicKey}`;
    process.env.VAPID_PRIVATE_KEY = `"${keys.privateKey}"`;
    assert.equal(pushConfig().publicKey, keys.publicKey);
    assert.equal(pushConfig().privateKey, keys.privateKey);

    process.env.VAPID_PRIVATE_KEY = other.privateKey;
    assert.match(pushConfig().error, /eşleşmiyor/);

    process.env.VAPID_PUBLIC_KEY = "abc";
    assert.match(pushConfig().error, /VAPID_PUBLIC_KEY/);
  } finally {
    if (previous.pub === undefined) delete process.env.VAPID_PUBLIC_KEY; else process.env.VAPID_PUBLIC_KEY = previous.pub;
    if (previous.priv === undefined) delete process.env.VAPID_PRIVATE_KEY; else process.env.VAPID_PRIVATE_KEY = previous.priv;
  }
});
