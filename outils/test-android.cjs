// Parcours complet sur le vrai Android (émulateur Android 14, WebView Chrome), piloté par Playwright.
// Lancé par outils/emulateur.sh --test, sur une installation propre de l'APK.
const { _android } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ÉCHEC : ' + m); console.log('ok  ' + m); };
// attend qu'une condition devienne vraie (l'émulateur est plus lent qu'un vrai téléphone)
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch {} await new Promise((r) => setTimeout(r, 200)); } return false; };
(async () => {
  const [device] = await _android.devices({ host: process.env.ADB_HOST, port: 5038 });
  const sh = async (c) => (await device.shell(c)).toString();
  // touche un élément natif d'Android par son texte (boîtes de dialogue système)
  const tapText = async (re) => {
    const xml = await sh('uiautomator dump /dev/tty');
    const m = [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].find((n) => re.test(n[1]));
    if (!m) throw new Error('élément introuvable : ' + re);
    await sh(`input tap ${(+m[2] + +m[4]) >> 1} ${(+m[3] + +m[5]) >> 1}`);
  };
  const open = async () => { const w = await device.webView({ pkg: 'fr.pikrat.app' }); const p = await w.page(); await p.waitForTimeout(1500); return p; };
  let p = await open();
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  assert(await until(() => p.isVisible('#tutoView')), 'première ouverture : tuto, écran 1');
  await p.click('#tutoNext'); await p.click('#tutoNext');
  assert((await p.textContent('#tutoNext')) === "C'est parti", 'Suivant, Suivant : écran 3');
  await p.click('#tutoNext');
  assert(await until(() => p.isHidden('#tutoView')), 'C\'est parti : l\'appli');
  const add = async (name, year, bottles, garde) => {
    await p.click(await p.isVisible('#fabAdd') ? '#fabAdd' : '#viewEmpty [data-add]');
    await p.fill('#f-name', name); await p.click('.type-option:has-text("Rouge")');
    await p.fill('#f-region', 'Bourgogne'); await p.keyboard.press('Escape'); await p.fill('#f-year', String(year));
    await p.fill('#f-bottles', String(bottles)); await p.fill('#f-garde', String(garde));
    await p.click('#submitBtn'); await p.waitForSelector('#modal:not(.open)'); await p.waitForTimeout(800);
  };
  await add('Volnay Android', 2022, 3, 10);
  assert(await p.locator('.wine-card').count() === 1, 'ajout d\'un vin');
  const card = p.locator('.wine-card', { hasText: 'Volnay Android' });
  const plus = card.locator('button[aria-label^="Ajouter"]');
  await plus.waitFor(); await p.waitForTimeout(500);
  const y = (await plus.boundingBox()).y;
  for (let i = 0; i < 4; i++) { await plus.click(); await p.waitForTimeout(80); }
  const stock = async () => Number(await card.locator('.stepper-val').textContent());
  assert(await until(async () => await stock() === 7 && await p.isVisible('#historyBar') && (await p.textContent('#historyText')) === '+4'), '4 clics rapides : 3 → 7, anneau « +4 »');
  assert(Math.abs((await plus.boundingBox()).y - y) < 1, 'le bouton + ne bouge pas');
  await until(async () => !(await p.evaluate(() => document.querySelector('#submitBtn').disabled)));
  await p.waitForTimeout(1500);  // envoi terminé
  await p.click('#undoBtn');
  assert(await until(async () => await stock() === 3 && /Annulé/.test(await p.textContent('#toastText'))), 'Annuler → 3');
  await add('Pommard Dépassé', 2015, 2, 5);
  await p.waitForTimeout(3000);
  const allow = await until(async () => /text="(Allow|Autoriser)"/.test(await sh('uiautomator dump /dev/tty')), 30000);
  assert(allow, 'Android demande l\'autorisation des notifications');
  await device.screenshot({ path: '/tmp/android-permission.png' });
  await tapText(/^(Allow|Autoriser)$/);
  await until(async () => /Cave : 1 vin à boire/.test(await sh('dumpsys notification --noredact')), 15000);
  const top = await sh('dumpsys activity activities | grep -m1 topResumedActivity');
  assert(/fr\.pikrat\.app/.test(top), 'on reste dans Pi-Krat (pas d\'ouverture des Réglages)');
  const notifs = await sh('dumpsys notification --noredact');
  assert(/pkg=fr\.pikrat\.app/.test(notifs) && /Cave : 1 vin à boire/.test(notifs), 'notification « Cave : 1 vin à boire » affichée');
  assert(/Icon\(typ=RESOURCE pkg=fr\.pikrat\.app/.test(notifs) && /color=0xff8e2a3c/.test(notifs), 'avec la petite icône du verre, teinte bordeaux');
  await device.screenshot({ path: '/tmp/android-notif.png' });
  await sh('am force-stop fr.pikrat.app'); await sh('monkey -p fr.pikrat.app -c android.intent.category.LAUNCHER 1');
  await new Promise((r) => setTimeout(r, 6000));
  p = await open(); p.on('pageerror', e => errors.push(e.message));
  await until(async () => await p.locator('.wine-card').count() === 2);
  assert(await p.locator('.wine-card').count() === 2, 'appli fermée et relancée : les 2 vins sont là');
  await p.waitForTimeout(3000);
  const count = ((await sh('dumpsys notification --noredact')).match(/Cave : \d+ vins? à boire/g) || []).length;
  assert(count <= 2, `pas de nouvelle notification à la relance (${count} mention(s))`);
  await p.click('#cellarBtn'); await p.waitForTimeout(400);
  assert(/sur ce téléphone/.test(await p.textContent('#sourceText')) && await p.isChecked('#alertsToggle'), 'Paramètres : source et notifications activées');
  console.log('    version : ' + await p.textContent('#versionText'));
  await p.click('#exportBtn');
  const shared = await until(async () => /intentresolver|resolver_list|chooser|Exporter ma cave|Share/i.test(await sh('uiautomator dump /dev/tty')), 15000);
  await device.screenshot({ path: '/tmp/android-share.png' });
  assert(shared, 'Exporter ouvre le menu Partager d\'Android');
  await sh('input keyevent KEYCODE_BACK');
  await p.waitForTimeout(800);
  await p.click('[data-close-cellar]').catch(() => {});
  await p.click('#breakdownBtn'); await p.click('#breakdownTabs button:has-text("Région")'); await p.waitForTimeout(500);
  assert(await p.locator('.map-region.selected, .map-region:not(.empty)').count() === 1, 'Répartition › Région : la Bourgogne sur la carte');
  await device.screenshot({ path: '/tmp/android-carte.png' });
  // Partage par QR code : le scanner ouvre la caméra d'Android et rend la main à Pi-Krat.
  await p.click('[data-close-breakdown]');
  await p.waitForTimeout(500);
  await p.click('#cellarBtn'); await p.click('#sourceChoice [data-source="sheets"]');
  assert(await until(() => p.isVisible('#setupScan')), 'Google Sheets › assistant : « Scanner le QR code d\'un proche »');
  await p.click('#setupScan');
  await new Promise((r) => setTimeout(r, 2500));
  await tapText(/^(While using the app|Pendant l'utilisation de l'appli|Only this time|Uniquement cette fois-ci)$/).catch(() => {});
  assert(await until(async () => /OSBARCScannerActivity/.test(await sh('dumpsys activity activities | grep -i topResumedActivity')), 10000), 'la caméra du scanner s\'ouvre');
  await device.screenshot({ path: '/tmp/android-scan.png' });
  await sh('input keyevent KEYCODE_BACK');
  assert(await until(async () => /fr.pikrat.app\/.MainActivity/.test(await sh('dumpsys activity activities | grep -i topResumedActivity'))), 'retour (scan annulé) : de nouveau dans Pi-Krat');
  await p.waitForTimeout(800);
  assert(await p.isVisible('#viewSetup') && await p.isHidden('#setupError'), 'scan annulé : assistant intact, aucun message d\'erreur');
  await p.click('#setupBack'); await p.waitForTimeout(800);
  assert(errors.length === 0, 'aucune erreur JS ' + errors.join(' | '));
  await device.close();
})().catch(e => { console.error(e.message.split('\n')[0]); process.exit(1); });
