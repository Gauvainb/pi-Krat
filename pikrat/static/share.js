// Partage de la cave Google Sheets par QR code, d'un téléphone à l'autre (PK-2.11).
// Le QR contient l'adresse de la feuille, l'adresse du compte de service et sa clé privée sous forme
// binaire (~1,3 Ko), en base45 (RFC 9285) : le mode « alphanumérique » des QR codes, le plus compact
// pour ces données (c'est le format des certificats européens).
import { SetupError } from "./google.js";

export const PREFIX = "PIKRAT1:";
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";

export function base45Encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let n = bytes[i] * 256 + bytes[i + 1];
      const c = n % 45; n = (n - c) / 45;
      const d = n % 45; const e = (n - d) / 45;
      out += ALPHABET[c] + ALPHABET[d] + ALPHABET[e];
    } else {
      const n = bytes[i];
      out += ALPHABET[n % 45] + ALPHABET[Math.floor(n / 45)];
    }
  }
  return out;
}

export function base45Decode(text) {
  const values = [...text].map((ch) => {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error("caractère hors base45");
    return v;
  });
  if (values.length % 3 === 1) throw new Error("longueur base45 invalide");
  const bytes = [];
  for (let i = 0; i < values.length; i += 3) {
    if (i + 2 < values.length) {
      const n = values[i] + values[i + 1] * 45 + values[i + 2] * 2025;
      if (n > 0xffff) throw new Error("bloc base45 invalide");
      bytes.push(n >> 8, n & 0xff);
    } else {
      const n = values[i] + values[i + 1] * 45;
      if (n > 0xff) throw new Error("bloc base45 invalide");
      bytes.push(n);
    }
  }
  return new Uint8Array(bytes);
}

const der = (pem) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
function pem(bytes) {
  const body = btoa(String.fromCharCode(...bytes)).match(/.{1,64}/g).join("\n");
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
}

/** Texte du QR code pour une source Google Sheets enregistrée ({ sheetId, key }). */
export function encodeShare({ sheetId, key }) {
  const head = { s: sheetId, e: key.client_email };
  if (key.token_uri && key.token_uri !== DEFAULT_TOKEN_URI) head.t = key.token_uri;
  const meta = new TextEncoder().encode(JSON.stringify(head));
  const bytes = new Uint8Array(meta.length + 1 + der(key.private_key).length);
  bytes.set(meta, 0);
  bytes.set(der(key.private_key), meta.length + 1);  // 0 entre les deux parties
  return PREFIX + base45Encode(bytes);
}

/** Réglage Google Sheets lu dans un QR code. Refuse tout ce qui n'est pas un partage Pi-Krat. */
export function decodeShare(text) {
  const refuse = () => new SetupError("Ce QR code n'est pas un partage de cave Pi-Krat.");
  if (typeof text !== "string" || !text.startsWith(PREFIX)) throw refuse();
  try {
    const bytes = base45Decode(text.slice(PREFIX.length));
    const cut = bytes.indexOf(0);
    const head = JSON.parse(new TextDecoder().decode(bytes.slice(0, cut)));
    const keyBytes = bytes.slice(cut + 1);
    if (cut < 0 || typeof head.s !== "string" || typeof head.e !== "string" || keyBytes.length < 600) throw new Error();
    return {
      source: "sheets",
      sheetId: head.s,
      key: { type: "service_account", client_email: head.e, private_key: pem(keyBytes), token_uri: head.t || DEFAULT_TOKEN_URI },
    };
  } catch {
    throw refuse();
  }
}
