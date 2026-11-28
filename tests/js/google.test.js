// Source Google Sheets de l'APK : client google.js (mêmes requêtes que pikrat/sheets.py) et onboarding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { GoogleSheet, SetupError, assertion, checkKey, columnLetter, explain, sheetId } from "../../pikrat/static/google.js";
import { CellarService, SheetUnavailable } from "../../pikrat/static/service.js";
import { HEADER, TODAY, fields } from "./helpers.js";
import { fakeGoogle } from "./fake-google.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEY = { type: "service_account", client_email: "pikrat@projet.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: "https://oauth2.googleapis.com/token" };
const ID = "1".repeat(30);
const open = (google) => new GoogleSheet(ID, KEY, google.fetch);

test("le jeton signé (RS256) est valide et contient le compte et la portée Sheets", async () => {
  const jwt = await assertion(KEY, Date.UTC(2026, 10, 27));
  const [head, body, signature] = jwt.split(".");
  const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString());
  assert.deepEqual(decode(head), { alg: "RS256", typ: "JWT" });
  const claims = decode(body);
  assert.equal(claims.iss, KEY.client_email);
  assert.equal(claims.scope, "https://www.googleapis.com/auth/spreadsheets");
  assert.equal(claims.exp - claims.iat, 3600);
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${body}`).verify(publicKey, Buffer.from(signature, "base64url")));
});

test("un seul jeton d'accès tant qu'il est valide", async () => {
  const google = fakeGoogle();
  const sheet = open(google);
  await sheet.tabs();
  await sheet.values("Feuille 1");
  assert.equal(google.state.tokens, 1);
  sheet.token.expires = Date.now() - 1;
  await sheet.tabs();
  assert.equal(google.state.tokens, 2);
});

test("lectures : onglets, valeurs en mode FORMULA (une formule reste visible)", async () => {
  const google = fakeGoogle({ tabs: { Cave: [HEADER, ["=1+1"]] } });
  const sheet = open(google);
  assert.deepEqual(await sheet.tabs(), ["Cave"]);
  assert.deepEqual(await sheet.values("Cave"), [HEADER, ["=1+1"]]);
  assert.ok(google.state.calls.some(([, path]) => path.includes("valueRenderOption=FORMULA")));
});

test("écritures : texte écrit tel quel, jamais interprété comme formule", async () => {
  const google = fakeGoogle({ tabs: { Cave: [HEADER] } });
  const sheet = open(google);
  await sheet.appendRow("Cave", ["=1+1", "Blanc", "", 0]);
  await sheet.writeCells("Cave", [[2, 4, 3]]);
  assert.deepEqual(google.state.tabs.Cave[1], ["=1+1", "Blanc", "", 0, 3]);
  assert.deepEqual([columnLetter(0), columnLetter(25), columnLetter(26), columnLetter(701)], ["A", "Z", "AA", "ZZ"]);
});

test("la cave complète fonctionne sur Google : initialisation, ajout, mouvement, import", async () => {
  const google = fakeGoogle();
  const service = new CellarService(open(google), () => TODAY);
  assert.deepEqual((await service.load()).rows, []);
  assert.deepEqual(google.state.tabs.Cave, [HEADER]);
  await service.add(fields());
  const id = (await service.load()).rows[0].wine;
  await service.move(`${"chablis"}\u001fblanc\u001fbourgogne\u001f2022`, 2);
  assert.equal(google.state.tabs.Cave[1][4], 5);
  google.state.tabs.Cave.push(["Cassé", "Blanc", "Jura", "=1+1", 2]);  // ligne cassée à la main
  await service.importWines([{ ...fields({ name: "Arbois" }), year: 2022 }, { ...fields(), year: 2022, bottles: 1 }], "merge");
  assert.equal(google.state.tabs.Cave[1][4], 6);
  assert.deepEqual(google.state.tabs.Cave[2], ["Cassé", "Blanc", "Jura", "=1+1", 2]);  // jamais réécrite
  assert.equal(google.state.tabs.Cave[3][0], "Arbois");
  assert.ok(id);
});

test("erreurs Google : statut et détail gardés, réseau coupé = feuille inaccessible", async () => {
  const google = fakeGoogle({ shared: false });
  await assert.rejects(open(google).tabs(), (e) => e instanceof SheetUnavailable && e.status === 403);
  google.state.down = true;
  await assert.rejects(open(google).tabs(), (e) => e instanceof SheetUnavailable && e.status === undefined);
});

test("onboarding : clé, adresse de la feuille, messages selon l'erreur", async () => {
  checkKey(KEY);
  for (const bad of [null, {}, { ...KEY, type: "user" }, { ...KEY, private_key: "x" }]) assert.throws(() => checkKey(bad), SetupError);
  assert.equal(sheetId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`), ID);
  assert.equal(sheetId(` ${ID} `), ID);
  assert.throws(() => sheetId("https://example.com"), SetupError);
  const messageFor = async (options) => {
    try { await open(fakeGoogle(options)).tabs(); } catch (error) { return explain(error); }
    return null;
  };
  assert.match(await messageFor({ apiEnabled: false }), /API Google Sheets n'est pas activée/);
  assert.match(await messageFor({ shared: false }), /pas partagée/);
  assert.match(await messageFor({ sheetId: "2".repeat(30) }), /introuvable/);
});

test("le jeton est toujours demandé à Google, quel que soit le token_uri de la clé", async () => {
  const urls = [];
  const google = fakeGoogle();
  const spy = (url, options) => { urls.push(String(url)); return google.fetch(url, options); };
  await new GoogleSheet(ID, { ...KEY, token_uri: "https://pirate.example/token" }, spy).tabs();
  assert.ok(urls.every((url) => !url.includes("pirate")));
  const claims = JSON.parse(Buffer.from((await assertion({ ...KEY, token_uri: "https://pirate.example/token" })).split(".")[1], "base64url"));
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
});
