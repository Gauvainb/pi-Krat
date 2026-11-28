// PK-2.1 : enregistrement de la cave dans un fichier de l'APK (plugin Filesystem simulé).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileStorage, localStore } from "../../pikrat/static/store-local.js";
import { TODAY, fields } from "./helpers.js";

/** Plugin Filesystem en mémoire ; `crashAt` simule une coupure avant une opération donnée. */
function fakeFs() {
  const files = new Map();
  const fs = {
    files, crashAt: null, brokenRead: false,
    check(op) { if (fs.crashAt === op) { fs.crashAt = null; throw new Error(`coupure avant ${op}`); } },
    async readdir() { return { files: [...files.keys()].map((name) => ({ name })) }; },
    async readFile({ path }) { if (fs.brokenRead) throw new Error("lecture impossible"); if (!files.has(path)) throw new Error("absent"); return { data: files.get(path) }; },
    async writeFile({ path, data }) { fs.check("writeFile"); files.set(path, data); },
    async deleteFile({ path }) { fs.check("deleteFile"); files.delete(path); },
    async rename({ from, to }) { fs.check("rename"); files.set(to, files.get(from)); files.delete(from); },
  };
  return fs;
}

const open = (fs) => localStore({ storage: fileStorage(fs), today: () => TODAY });

test("la cave est écrite dans un fichier et relue après redémarrage", async () => {
  const fs = fakeFs();
  await open(fs).add(fields());
  assert.deepEqual([...fs.files.keys()], ["pikrat-cave.json"]);
  assert.deepEqual((await open(fs).load()).wines.map((w) => w.name), ["Chablis"]);
});

test("coupure à chaque étape de l'écriture : toujours une cave complète au redémarrage", async () => {
  for (const op of ["writeFile", "deleteFile", "rename"]) {
    const fs = fakeFs();
    await open(fs).add(fields());
    fs.crashAt = op;
    await assert.rejects(open(fs).add(fields({ name: "Morgon" })));
    const names = (await open(fs).load()).wines.map((w) => w.name);
    assert.ok(names.join() === "Chablis" || names.join() === "Chablis,Morgon", `${op} : ${names}`);
  }
});

test("un fichier présent mais illisible n'est jamais pris pour une cave vide", async () => {
  const fs = fakeFs();
  await open(fs).add(fields());
  const before = fs.files.get("pikrat-cave.json");
  fs.brokenRead = true;
  await assert.rejects(open(fs).load());
  await assert.rejects(open(fs).add(fields({ name: "Morgon" })));
  fs.brokenRead = false;
  assert.equal(fs.files.get("pikrat-cave.json"), before);
});

test("un appel au téléphone qui ne répond jamais devient une erreur explicite", async () => {
  const fs = fakeFs();
  fs.readdir = () => new Promise(() => {});  // ne répond jamais
  const storage = fileStorage(fs, 50);
  await assert.rejects(storage.read("pikrat-cave"), /le téléphone ne répond pas \(liste des fichiers\)/);
});
