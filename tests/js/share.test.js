// PK-2.11 : partage de la cave Google Sheets par QR code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign, createVerify } from "node:crypto";
import qrcode from "../../app/node_modules/qrcode-generator/dist/qrcode.mjs";
import { PREFIX, base45Decode, base45Encode, decodeShare, encodeShare } from "../../pikrat/static/share.js";
import { SetupError, assertion } from "../../pikrat/static/google.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = { type: "service_account", client_email: "pi-krat-admin@pi-krat.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: "https://oauth2.googleapis.com/token",
  project_id: "pi-krat", private_key_id: "abc" };
const SHEET = "1FauxIdentifiantDeFeuillePikratPourLesTests_";

test("base45 : exemples de la RFC 9285 et aller-retour", () => {
  const enc = (s) => base45Encode(new TextEncoder().encode(s));
  assert.equal(enc("AB"), "BB8");
  assert.equal(enc("Hello!!"), "%69 VD92EX0");
  assert.equal(enc("base-45"), "UJCLQE7W581");
  const bytes = Uint8Array.from({ length: 1301 }, (_, i) => (i * 37) % 256);
  assert.deepEqual(base45Decode(base45Encode(bytes)), bytes);
  assert.throws(() => base45Decode("GGW"));   // bloc > 0xFFFF
  assert.throws(() => base45Decode("ab"));    // minuscules : hors alphabet
});

test("le partage redonne une clé qui signe exactement comme l'originale, et la bonne feuille", async () => {
  const text = encodeShare({ sheetId: SHEET, key: KEY });
  assert.ok(text.startsWith(PREFIX) && /^[0-9A-Z $%*+\-./:]+$/.test(text), "tout en alphanumérique QR");
  const got = decodeShare(text);
  assert.equal(got.sheetId, SHEET);
  assert.equal(got.key.client_email, KEY.client_email);
  const [head, body, sig] = (await assertion(got.key)).split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(publicKey, Buffer.from(sig, "base64url")));
  assert.ok(text.length < 2100, `taille du texte : ${text.length}`);
});

test("un QR code qui n'est pas un partage Pi-Krat est refusé", () => {
  for (const bad of ["https://example.com", "", null, PREFIX + "ZZZ", PREFIX + base45Encode(new Uint8Array([1, 2, 3]))]) {
    assert.throws(() => decodeShare(bad), SetupError);
  }
});

test("le QR code tient dans une taille lisible par une caméra de téléphone", () => {
  const text = encodeShare({ sheetId: SHEET, key: KEY });
  const qr = qrcode(0, "L");
  qr.addData(text, "Alphanumeric");
  qr.make();
  const modules = qr.getModuleCount();
  assert.ok(modules <= 129, `${modules} modules de côté`);  // version 28 en L
  console.log(`# QR : ${text.length} caractères, ${modules}×${modules} modules (correction L)`);
});

test("un QR code ne peut pas détourner l'échange de jeton hors de Google", async () => {
  const text = encodeShare({ sheetId: SHEET, key: { ...KEY, token_uri: "https://pirate.example/token" } });
  assert.equal(decodeShare(text).key.token_uri, "https://oauth2.googleapis.com/token");
});
