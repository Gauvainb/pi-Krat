// GAU-44 : base des accords mets-vins (hors ligne). Profils des vins et des plats, relus et vérifiés
// (documents Linear « GAU-44 · Étape 1 » et « Étape 2 »). La logique est dans accords.js.
//
// Vins : c corps 1 léger · 2 moyen · 3 corsé ; t tanins 0 aucun → 3 fermes ; a acidité 1 douce · 2 fraîche
// · 3 vive ; s sucre 0 sec · 1 demi-sec · 2 moelleux · 3 liquoreux ; b bulles ; ar arômes ; g garde typique
// [min, max] en années ; evo arômes d'évolution (null = aucune retenue, faute de source sûre) ;
// doux : garde et évolution quand le vin est moelleux ; v variantes par appellation ou région.

/** Arômes : étiquette affichée. Les plats utilisent le même vocabulaire (bonus quand ils se répondent). */
export const AROMES = {
  fruite: "fruité", floral: "floral", agrumes: "agrumes", vegetal: "végétal", mineral: "minéral", iode: "iodé",
  epice: "épices", poivre: "poivre", boise: "boisé", beurre: "beurré", terreux: "sous-bois", miel: "miel",
  oxydatif: "oxydatif", garrigue: "garrigue", fume: "fumé", noix: "noix, noisette", cacao: "cacao",
  exotique: "fruits exotiques", confit: "fruits confits", cuir: "cuir", petrole: "pétrolé",
};

const LEGER_FRAIS = { c: 1, t: 1, a: 3, ar: "fruite", g: [2, 6], evo: "terreux" };

/** Cépage (nom de la liste de l'appli) -> profil. */
export const VINS = {
  // Blancs
  "Chardonnay": { c: 2, a: 2, ar: "fruite beurre", g: [2, 5], v: {
    "chablis": { c: 1, a: 3, ar: "mineral agrumes", g: [5, 15], evo: "miel terreux" },
    "champagne": { c: 1, a: 3, ar: "mineral agrumes" },
    "maconnais": { c: 2, a: 2, ar: "fruite", g: [2, 5] },
    "cote-de-beaune": { c: 3, a: 2, ar: "boise beurre noix", g: [5, 15], evo: "noix beurre miel terreux" },
    "jura": { c: 2, a: 3, ar: "mineral noix" } } },
  "Sauvignon": { c: 1, a: 3, ar: "agrumes vegetal", g: [1, 4], v: {
    "sancerre": { c: 2, a: 3, ar: "mineral agrumes vegetal", g: [3, 10], evo: "mineral miel" },
    "bordeaux": { c: 2, a: 2, ar: "agrumes" },
    "graves": { c: 2, a: 2, ar: "agrumes boise", g: [5, 15], evo: "miel confit" } } },
  "Chenin": { c: 2, a: 3, ar: "confit miel mineral", g: [5, 20], evo: "miel noix terreux confit",
    doux: { g: [10, 40], evo: "confit miel noix" }, v: {
      "savennieres": { c: 2, a: 3, ar: "mineral miel" },
      "layon": { c: 2, a: 3, s: 3, ar: "confit miel" } } },
  "Riesling": { c: 2, a: 3, ar: "agrumes mineral", g: [5, 20], evo: "petrole miel confit" },
  "Gewurztraminer": { c: 3, a: 1, s: 1, ar: "epice floral exotique", g: [3, 10], evo: "confit epice miel",
    doux: { g: [10, 30], evo: "confit miel epice" } },
  "Pinot gris": { c: 3, a: 2, s: 1, ar: "confit fume miel", g: [5, 15], evo: "fume miel terreux",
    doux: { g: [10, 30], evo: "confit miel fume" } },
  "Pinot blanc": { c: 1, a: 2, ar: "fruite", g: [1, 4] },
  "Sylvaner": { c: 1, a: 3, ar: "vegetal", g: [1, 4] },
  "Muscat": { c: 1, a: 2, ar: "floral fruite", g: [1, 4] },
  "Viognier": { c: 3, a: 1, ar: "fruite floral", g: [2, 5] },
  "Marsanne": { c: 3, a: 1, ar: "noix miel", g: [3, 8], evo: "noix miel", v: {
    "rhone-nord": { c: 3, g: [10, 30], evo: "noix miel" } } },
  "Roussanne": { c: 2, a: 2, ar: "floral miel", g: [5, 15], evo: "miel noix" },
  "Sémillon": { c: 2, a: 2, ar: "agrumes confit", g: [2, 5], v: {
    "graves": { c: 2, a: 2, ar: "agrumes boise", g: [5, 15], evo: "miel confit" },
    "sauternes": { c: 3, a: 2, s: 3, ar: "confit miel exotique", g: [10, 50], evo: "confit miel epice" } } },
  "Melon de Bourgogne": { c: 1, a: 3, ar: "iode agrumes mineral", g: [2, 5] },
  "Savagnin": { c: 2, a: 3, ar: "noix epice oxydatif", g: [2, 5], v: {
    "vin-jaune": { c: 3, a: 3, g: [10, 50], evo: "noix epice terreux" } } },
  "Vermentino": { c: 2, a: 2, ar: "agrumes garrigue noix", g: [1, 4] },
  "Aligoté": { c: 1, a: 3, ar: "agrumes", g: [1, 4] },
  "Gros manseng": { c: 2, a: 3, ar: "exotique agrumes", g: [1, 4] },
  "Petit manseng": { c: 2, a: 3, s: 2, ar: "exotique miel", g: [5, 20], evo: "confit miel epice" },
  "Picpoul": { c: 1, a: 3, ar: "agrumes iode", g: [1, 3] },
  "Jacquère": { c: 1, a: 3, ar: "floral mineral", g: [1, 3] },
  "Altesse": { c: 2, a: 3, ar: "noix agrumes", g: [2, 5] },
  "Chasselas": { c: 1, a: 2, ar: "floral fruite", g: [1, 5] },
  // Rouges
  "Pinot noir": { c: 2, t: 1, a: 2, ar: "fruite terreux", g: [5, 10], evo: "terreux cuir", v: {
    "alsace": LEGER_FRAIS, "loire": LEGER_FRAIS, "sancerre": LEGER_FRAIS, "jura": LEGER_FRAIS, "savoie": LEGER_FRAIS,
    "bugey": LEGER_FRAIS, "lorraine": LEGER_FRAIS, "champagne": LEGER_FRAIS,
    "cote-de-nuits": { c: 2, t: 2, a: 2, g: [10, 25], evo: "terreux cuir" } } },
  "Gamay": { c: 1, t: 1, a: 3, ar: "fruite", g: [1, 4], v: {
    "crus-structures": { c: 2, t: 2, a: 2, g: [5, 10], evo: "terreux confit" },
    "crus": { g: [5, 10], evo: "terreux confit" } } },
  "Cabernet franc": { c: 2, t: 2, a: 2, ar: "fruite vegetal", g: [3, 10], evo: "terreux", v: {
    "chinon": { c: 2, t: 1, a: 3, g: [3, 15], evo: "terreux epice" },
    "loire": { c: 2, t: 1, a: 3, g: [3, 15], evo: "terreux epice" },
    "rive-droite": { c: 3, t: 2, a: 2, ar: "fruite boise", g: [8, 25], evo: "terreux confit" } } },
  "Cabernet sauvignon": { c: 3, t: 3, a: 2, ar: "fruite boise", g: [5, 15], evo: "cuir terreux boise", v: {
    "medoc": { g: [10, 30], evo: "boise cuir terreux" } } },
  "Merlot": { c: 2, t: 2, a: 1, ar: "fruite", g: [2, 6], v: {
    "rive-droite": { c: 3, t: 2, ar: "fruite boise", g: [8, 25], evo: "terreux confit" } } },
  "Syrah": { c: 2, t: 2, a: 2, ar: "poivre floral fruite", g: [4, 10], evo: "cuir epice confit", v: {
    "rhone-nord": { c: 3, t: 2, g: [8, 20], evo: "cuir fume terreux" },
    "rhone-sud": { c: 3, t: 2, a: 1, ar: "epice garrigue fruite" },
    "languedoc": { c: 3, t: 2, a: 1, ar: "epice garrigue fruite" },
    "roussillon": { c: 3, t: 2, a: 1, ar: "epice garrigue fruite" } } },
  "Grenache": { c: 3, t: 1, a: 1, ar: "fruite garrigue epice", g: [3, 8], evo: "confit", v: {
    "rhone-sud": { t: 2, g: [8, 20], evo: "confit epice cuir" } } },
  "Mourvèdre": { c: 3, t: 3, a: 2, ar: "fruite cuir garrigue", g: [5, 12], v: {
    "bandol": { g: [10, 25], evo: "cuir terreux" } } },
  "Carignan": { c: 2, t: 2, a: 2, ar: "fruite epice", g: [3, 8] },
  "Cinsault": { c: 1, t: 1, a: 2, ar: "fruite", g: [1, 4] },
  "Côt (Malbec)": { c: 3, t: 3, a: 2, ar: "fruite floral", g: [4, 10], v: {
    "cahors": { g: [8, 20], evo: "terreux cuir" },
    "loire": { c: 2, t: 2, g: [2, 6] } } },
  "Tannat": { c: 3, t: 3, a: 2, ar: "fruite", g: [5, 15], v: {
    "madiran": { g: [10, 25], evo: "cuir confit epice" } } },
  "Nielluccio": { c: 2, t: 2, a: 2, ar: "fruite garrigue", g: [3, 5], v: { "patrimonio": { c: 3 } } },
  "Sciaccarellu": { c: 1, t: 1, a: 2, ar: "fruite poivre", g: [1, 5] },
  "Mondeuse": { c: 2, t: 2, a: 3, ar: "poivre fruite", g: [5, 10] },
  "Poulsard": { c: 1, t: 0, a: 3, ar: "fruite", g: [3, 8] },
  "Trousseau": { c: 2, t: 2, a: 2, ar: "fruite epice", g: [5, 15] },
  "Négrette": { c: 2, t: 1, a: 1, ar: "floral fruite", g: [2, 5] },
  "Fer servadou": { c: 2, t: 2, a: 2, ar: "fruite vegetal", g: [3, 8] },
  "Pinot meunier": { c: 1, t: 1, a: 2, ar: "fruite", g: [2, 5] },
};

/** Types autres que rouge et blanc tranquilles : le style prime, le cépage n'ajoute que des arômes. */
export const STYLES = {
  "Champagne": { c: 1, a: 3, b: 1, ar: "agrumes mineral", g: [10, 20], evo: "noix miel terreux" },
  "Champagne rosé": { c: 2, a: 3, b: 1, ar: "fruite", g: [3, 8] },
  "Effervescent": { c: 1, a: 3, b: 1, ar: "fruite agrumes", g: [2, 4] },
  "Effervescent rosé": { c: 1, a: 3, b: 1, ar: "fruite", g: [2, 4] },
  "Rosé": { c: 1, a: 2, ar: "fruite", g: [1, 2], v: {
    "bandol": { c: 2, t: 1, g: [3, 5] }, "tavel": { c: 2, t: 1, g: [3, 5] } } },
  "Moelleux / liquoreux": { c: 2, a: 2, s: 2, ar: "confit miel", g: [5, 15] },
  "Orange": { c: 2, t: 1, a: 2, ar: "epice oxydatif noix", g: [3, 10] },
  "Fortifié": { c: 3, t: 1, a: 1, s: 3, ar: "confit", g: [5, 15], v: {
    "banyuls": { t: 2, ar: "cacao confit noix", g: [10, 50], evo: "cacao noix oxydatif" },
    "muscat-doux": { t: 0, ar: "floral fruite", g: [1, 4] } } },
  "Autre": { c: 2, t: 1, a: 2, ar: "fruite" },
};

/** Rouge ou blanc sans cépage reconnu : profil par défaut, ou cépages usuels de la région. */
export const DEFAUTS = { "Rouge": { c: 2, t: 2, a: 2, ar: "fruite" }, "Blanc": { c: 2, a: 2, ar: "fruite" } };
export const CEPAGES_REGION = {
  "Rouge": { "bordeaux": ["Merlot", "Cabernet sauvignon"], "bourgogne": ["Pinot noir"], "beaujolais": ["Gamay"],
    "alsace": ["Pinot noir"], "champagne": ["Pinot noir"], "loire": ["Cabernet franc"], "rhone": ["Syrah", "Grenache"],
    "languedoc": ["Syrah", "Grenache", "Carignan"], "corse": ["Nielluccio", "Sciaccarellu"] },
  "Blanc": { "bourgogne": ["Chardonnay"], "bordeaux": ["Sauvignon", "Sémillon"], "savoie": ["Jacquère"] },
};

/**
 * Appellations reconnues dans le nom ou la région du vin : [clé de variante, noms, cépages usuels par type].
 * La région de la carte (regions.js) sert aussi de clé de variante (« alsace », « loire »…).
 */
export const APPELLATIONS = [
  ["chablis", ["Chablis", "Petit Chablis"], { Blanc: ["Chardonnay"] }],
  ["cote-de-beaune", ["Meursault", "Puligny-Montrachet", "Chassagne-Montrachet", "Corton-Charlemagne", "Corton",
    "Pommard", "Volnay", "Beaune", "Savigny-lès-Beaune", "Aloxe-Corton", "Saint-Aubin", "Santenay", "Côte de Beaune"],
  { Blanc: ["Chardonnay"], Rouge: ["Pinot noir"] }],
  ["cote-de-nuits", ["Gevrey-Chambertin", "Chambertin", "Vosne-Romanée", "Romanée", "Nuits-Saint-Georges",
    "Chambolle-Musigny", "Morey-Saint-Denis", "Clos de Vougeot", "Vougeot", "Fixin", "Marsannay", "Côte de Nuits"],
  { Rouge: ["Pinot noir"], Blanc: ["Chardonnay"] }],
  ["maconnais", ["Mâcon", "Mâconnais", "Pouilly-Fuissé", "Saint-Véran", "Viré-Clessé"], { Blanc: ["Chardonnay"] }],
  ["sancerre", ["Sancerre", "Pouilly-Fumé", "Menetou-Salon", "Quincy", "Reuilly"], { Blanc: ["Sauvignon"], Rouge: ["Pinot noir"] }],
  ["savennieres", ["Savennières"], { Blanc: ["Chenin"] }],
  ["vouvray", ["Vouvray", "Montlouis"], { Blanc: ["Chenin"], "Moelleux / liquoreux": ["Chenin"] }],
  ["layon", ["Coteaux du Layon", "Bonnezeaux", "Quarts de Chaume", "Coteaux de l'Aubance"], { "Moelleux / liquoreux": ["Chenin"], Blanc: ["Chenin"] }],
  ["chinon", ["Chinon", "Bourgueil", "Saint-Nicolas-de-Bourgueil", "Saumur-Champigny"], { Rouge: ["Cabernet franc"] }],
  ["muscadet", ["Muscadet"], { Blanc: ["Melon de Bourgogne"] }],
  ["condrieu", ["Condrieu", "Château-Grillet"], { Blanc: ["Viognier"] }],
  ["rhone-nord", ["Hermitage", "Crozes-Hermitage", "Saint-Joseph", "Côte-Rôtie", "Cornas"], { Rouge: ["Syrah"], Blanc: ["Marsanne"] }],
  ["rhone-sud", ["Châteauneuf-du-Pape", "Gigondas", "Vacqueyras"], { Rouge: ["Grenache", "Syrah", "Mourvèdre"] }],
  ["bandol", ["Bandol"], { Rouge: ["Mourvèdre", "Grenache"] }],
  ["tavel", ["Tavel"], {}],
  ["cahors", ["Cahors"], { Rouge: ["Côt (Malbec)"] }],
  ["madiran", ["Madiran"], { Rouge: ["Tannat"] }],
  ["jurancon", ["Jurançon", "Pacherenc"], { "Moelleux / liquoreux": ["Petit manseng"], Blanc: ["Gros manseng"] }],
  ["sauternes", ["Sauternes", "Barsac", "Loupiac", "Monbazillac", "Sainte-Croix-du-Mont"], { "Moelleux / liquoreux": ["Sémillon"], Blanc: ["Sémillon"] }],
  ["graves", ["Graves", "Pessac-Léognan"], { Blanc: ["Sémillon", "Sauvignon"], Rouge: ["Cabernet sauvignon", "Merlot"] }],
  ["medoc", ["Médoc", "Haut-Médoc", "Pauillac", "Margaux", "Saint-Julien", "Saint-Estèphe", "Listrac", "Moulis"], { Rouge: ["Cabernet sauvignon", "Merlot"] }],
  ["rive-droite", ["Pomerol", "Lalande-de-Pomerol", "Saint-Émilion", "Fronsac"], { Rouge: ["Merlot", "Cabernet franc"] }],
  ["crus-structures", ["Morgon", "Moulin-à-Vent", "Côte de Brouilly"], { Rouge: ["Gamay"] }],
  ["crus", ["Brouilly", "Fleurie", "Juliénas", "Chénas", "Chiroubles", "Régnié", "Saint-Amour"], { Rouge: ["Gamay"] }],
  ["vin-jaune", ["Vin jaune", "Château-Chalon"], { Blanc: ["Savagnin"] }],
  ["patrimonio", ["Patrimonio"], { Rouge: ["Nielluccio"] }],
  ["chignin", ["Chignin-Bergeron"], { Blanc: ["Roussanne"] }],
  ["muscat-doux", ["Muscat de Frontignan", "Muscat de Rivesaltes", "Muscat de Beaumes-de-Venise", "Muscat de Lunel",
    "Muscat de Mireval", "Muscat du Cap Corse"], { "Fortifié": ["Muscat"] }],
  ["banyuls", ["Banyuls", "Maury", "Rivesaltes"], {}],
];

// Plats : famille | intensité 1 délicat · 2 moyen · 3 puissant | gras 0-2 | marqueurs | arômes.
// Marqueurs : iode, chair (poisson qui accepte un rouge léger), oeuf, acide, acide2 (très acide),
// piquant, sale, sucresale, amer, riche, creme, friture, vinrouge, vinblanc, vinjaune,
// lait (fromage fondu ou pâte molle : pas de tanins), lave (croûte lavée), bleu, chevre, dur,
// d1 · d2 · d3 (dessert peu, moyennement, très sucré), chocolat.
const P = (family, list) => Object.fromEntries(Object.entries(list).map(([name, spec]) => {
  const [i, g, marks = "", ar = ""] = spec.split("|");
  return [name, { family, i: +i, g: +g, m: new Set(marks.split(" ").filter(Boolean)), ar: ar.split(" ").filter(Boolean) }];
}));

export const PROFILS = {
  ...P("entrée", {
    "Gougères": "1|1|sale|", "Foie gras mi-cuit": "3|2|riche|", "Terrine de campagne": "2|2|sale|epice",
    "Jambon persillé": "2|1|sale vinblanc|vegetal", "Rillettes": "2|2|sale|", "Quiche lorraine": "2|2|oeuf sale|fume",
    "Tarte flambée": "2|2|creme sale|fume", "Escargots de Bourgogne": "2|2||vegetal",
    "Œufs en meurette": "2|1|oeuf vinrouge|terreux", "Asperges sauce mousseline": "1|2|amer oeuf|vegetal",
    "Salade niçoise": "1|1|acide iode oeuf|garrigue", "Salade de chèvre chaud": "1|2|acide chevre|",
    "Tapenade et anchoïade": "3|2|sale iode|garrigue", "Charcuterie corse": "3|2|sale|fume epice garrigue",
    "Saucisson sec": "2|2|sale|", "Bouchées à la reine": "2|2|creme|terreux", "Velouté de potimarron": "1|1|creme|noix",
    "Tarte à l'oignon": "2|2|creme sucresale|", "Pâté en croûte": "2|2|sale|epice", "Gaspacho": "1|0|acide amer|vegetal",
    "Carpaccio de bœuf": "1|1|acide sale|", "Melon au jambon de Bayonne": "1|1|sucresale|", "Pissaladière": "2|1|sucresale iode|garrigue",
    "Nems": "2|2|friture sucresale piquant|vegetal",
  }),
  ...P("poisson", {
    "Huîtres": "1|0|iode sale|iode mineral", "Plateau de fruits de mer": "1|0|iode sale|iode mineral",
    "Saumon fumé": "2|2|sale|fume", "Accras de morue": "2|2|friture sale|vegetal epice",
    "Moules marinières": "1|0|iode vinblanc|vegetal", "Bouillabaisse": "3|1|iode|garrigue epice",
    "Sole meunière": "1|2|creme|beurre agrumes", "Saint-Jacques snackées": "1|1|iode|noix",
    "Bar grillé au fenouil": "1|0||vegetal", "Dorade royale au four": "1|1|acide|garrigue agrumes",
    "Saumon à l'oseille": "2|2|creme acide|vegetal", "Pavé de saumon grillé": "2|2|chair|",
    "Truite aux amandes": "1|2|creme|noix beurre", "Sandre au beurre blanc": "2|2|creme acide|beurre",
    "Filets de perche": "1|1|creme|beurre", "Lotte à l'armoricaine": "3|1|iode|epice",
    "Homard grillé": "2|2|iode|beurre", "Langoustines rôties": "2|1|iode|", "Crevettes à l'ail": "2|1|iode|vegetal",
    "Calamars à la plancha": "2|0|iode|vegetal", "Brandade de morue": "2|2|sale|vegetal", "Aïoli provençal": "3|2|sale|vegetal garrigue",
    "Thon mi-cuit": "2|1|chair|", "Choucroute de la mer": "2|2|vinblanc acide|fume", "Raie au beurre noisette": "2|2|acide sale|noix beurre",
    "Sardines grillées": "2|2|iode|fume", "Paella": "3|1|iode|epice", "Sushis et sashimis": "1|1|iode sale acide piquant|iode",
    "Ceviche": "1|0|acide2 piquant iode|agrumes vegetal", "Cabillaud sauce vierge": "1|1|acide|garrigue vegetal",
    "Bourride sétoise": "2|2|iode|vegetal", "Tielle sétoise": "3|1|iode|epice", "Quenelles de brochet sauce Nantua": "2|2|creme|beurre",
  }),
  ...P("viande blanche", {
    "Poulet rôti": "2|1||", "Poulet à la crème et aux morilles": "2|2|creme|terreux beurre",
    "Poulet au vin jaune": "2|2|creme vinjaune|noix terreux", "Poularde de Bresse": "2|1||beurre",
    "Coq au riesling": "2|2|creme vinblanc|terreux", "Coq au vin": "2|1|vinrouge|terreux",
    "Poulet basquaise": "2|1|acide|epice", "Blanquette de veau": "1|2|creme|beurre terreux",
    "Côte de veau aux girolles": "2|1||terreux", "Ris de veau aux morilles": "2|2|creme|terreux",
    "Axoa de veau": "2|1|piquant|epice", "Rôti de porc aux pruneaux": "2|1|sucresale|confit",
    "Filet mignon à la moutarde": "2|2|creme|epice", "Travers de porc caramélisés": "3|2|sucresale|epice fume",
    "Choucroute garnie": "3|2|acide sale|fume", "Andouillette de Troyes": "3|2||", "Jambon braisé": "2|1|sale|confit",
    "Saucisse de Morteau aux lentilles": "3|2|sale|fume terreux", "Saucisse de Toulouse": "2|2|sale|epice",
    "Diots savoyards": "2|2|vinblanc|", "Lapin à la moutarde": "2|1|creme|epice", "Lapin aux pruneaux": "2|1|sucresale|confit",
    "Pintade aux choux": "2|1||fume", "Dinde aux marrons": "2|1||terreux noix", "Baeckeoffe": "3|2|vinblanc|epice",
    "Porc au caramel": "2|2|sucresale sale|epice", "Tajine de poulet au citron": "2|1|acide|epice agrumes",
    "Poulet tikka masala": "3|2|piquant creme|epice", "Canard laqué": "2|2|sucresale|epice",
    "Pad thaï": "2|1|piquant sucresale acide|epice agrumes noix",
  }),
  ...P("viande rouge", {
    "Côte de bœuf grillée": "3|2||fume", "Entrecôte bordelaise": "3|2|vinrouge|", "Tournedos Rossini": "3|2||terreux",
    "Bœuf bourguignon": "3|1|vinrouge|terreux", "Daube provençale": "3|1|vinrouge|garrigue", "Pot-au-feu": "2|1||vegetal",
    "Steak frites": "2|2|friture|", "Steak tartare": "2|1|acide|epice", "Hachis parmentier": "2|2||",
    "Carbonnade flamande": "3|1|sucresale|epice", "Joue de bœuf au vin rouge": "3|2|vinrouge|", "Burger maison": "2|2||fume",
    "Lasagnes à la bolognaise": "2|2|acide|garrigue", "Chili con carne": "3|1|piquant|epice", "Moussaka": "3|2||epice garrigue",
    "Gigot d'agneau rôti": "3|1||garrigue", "Souris d'agneau confite": "3|2||garrigue confit", "Navarin d'agneau": "2|1||vegetal",
    "Carré d'agneau en croûte d'herbes": "3|1||garrigue vegetal", "Tajine d'agneau aux pruneaux": "3|1|sucresale|epice confit",
    "Couscous royal": "3|1||epice", "Merguez et grillades": "3|2|piquant|epice fume", "Magret de canard": "3|2||",
    "Canard à l'orange": "2|2|sucresale|agrumes", "Confit de canard": "3|2|sale|", "Cassoulet": "3|2||", "Garbure": "3|2|sale|fume",
    "Aligot et saucisse": "3|2||", "Rognons à la moutarde": "3|1|creme|epice", "Pigeon rôti": "2|1||terreux",
    "Perdreau rôti": "2|1||terreux", "Civet de lièvre": "3|1|vinrouge|cuir terreux",
    "Chevreuil sauce grand veneur": "3|1|vinrouge sucresale|cuir confit", "Sanglier en civet": "3|1|vinrouge|cuir terreux",
  }),
  ...P("végétarien", {
    "Risotto aux champignons": "2|2|creme|terreux", "Poêlée de cèpes": "2|1||terreux", "Brouillade de truffes": "2|2|oeuf|terreux",
    "Gratin dauphinois": "2|2|creme|", "Ratatouille": "2|1|acide|garrigue vegetal", "Tian de légumes": "1|1||garrigue vegetal",
    "Pizza margherita": "2|1|acide|garrigue", "Pâtes au pesto": "2|2||vegetal noix", "Curry de légumes": "2|1|piquant|epice exotique",
    "Quiche aux poireaux": "2|2|oeuf creme|vegetal", "Œufs cocotte": "1|2|oeuf creme|", "Fondue savoyarde": "2|2|lait|noix",
    "Raclette": "2|2|lait sale|fume", "Tartiflette": "3|2|lait|fume", "Croziflette": "3|2|lait|fume",
  }),
  ...P("fromage", {
    "Comté affiné": "3|2|dur sale|noix", "Beaufort": "2|2|dur|noix", "Munster": "3|2|lave|epice", "Époisses": "3|2|lave|",
    "Brie de Meaux": "2|2|lait|terreux", "Camembert": "2|2|lait|terreux", "Chaource": "1|2|lait acide|beurre", "Langres": "3|2|lave|",
    "Roquefort": "3|2|bleu sale|", "Bleu d'Auvergne": "3|2|bleu sale|", "Fourme d'Ambert": "2|2|bleu|",
    "Crottin de Chavignol": "2|1|chevre acide|", "Sainte-Maure de Touraine": "2|1|chevre acide|", "Selles-sur-Cher": "1|1|chevre acide|",
    "Ossau-Iraty": "2|2|dur|noix", "Mimolette vieille": "3|2|dur sale|noix", "Reblochon": "2|2|lait|noix",
    "Tomme de Savoie": "1|1|lait|terreux", "Mont d'Or chaud": "2|2|lait|boise", "Morbier": "2|2|lait|", "Saint-Nectaire": "2|2|lait|terreux",
    "Cantal entre-deux": "2|2|dur|", "Parmesan": "3|2|dur sale|noix", "Banon": "2|1|chevre|terreux", "Brocciu": "1|1|lait|",
    "Pélardon": "2|1|chevre acide|noix", "Picodon": "2|1|chevre acide|", "Rocamadour": "1|1|chevre|noix",
    "Saint-Marcellin": "1|2|lait|", "Maroilles": "3|2|lave|",
  }),
  ...P("dessert", {
    "Tarte Tatin": "2|1|d2|confit", "Tarte aux fraises": "1|1|d1|fruite", "Tarte au citron meringuée": "2|1|d2 acide|agrumes",
    "Tarte aux mirabelles": "1|1|d1|fruite", "Fondant au chocolat": "3|2|d3 chocolat|cacao", "Mousse au chocolat": "2|2|d2 chocolat|cacao",
    "Forêt-noire": "2|2|d2 chocolat|cacao fruite", "Crème brûlée": "2|2|d2|miel", "Kouglof": "1|1|d1|confit", "Bredele": "1|1|d1|epice",
    "Galette des rois": "2|2|d2|noix beurre", "Clafoutis aux cerises": "1|1|d1|fruite", "Salade de fruits rouges": "1|0|d1 acide|fruite",
    "Crumble aux fruits rouges": "2|1|d2|fruite", "Poire Belle-Hélène": "2|1|d2 chocolat|cacao", "Macarons": "2|1|d3|noix",
    "Nougat glacé": "2|2|d3|noix miel", "Tiramisu": "2|2|d2|cacao", "Pêches pochées": "1|0|d1|fruite", "Crêpes Suzette": "2|1|d2|agrumes",
    "Cannelés": "2|1|d2|confit",
  }),
};

/** Plats du terroir par région (clé de regions.js) : petit bonus seulement, jamais une règle. */
export const TERROIRS = {
  "alsace": ["Choucroute garnie", "Baeckeoffe", "Tarte flambée", "Munster", "Kouglof", "Bredele", "Coq au riesling"],
  "champagne": ["Gougères", "Chaource", "Langres", "Andouillette de Troyes"],
  "lorraine": ["Quiche lorraine", "Bouchées à la reine", "Tarte aux mirabelles"],
  "bourgogne": ["Bœuf bourguignon", "Escargots de Bourgogne", "Jambon persillé", "Époisses", "Œufs en meurette", "Coq au vin"],
  "beaujolais": ["Saucisson sec", "Andouillette de Troyes", "Quenelles de brochet sauce Nantua", "Saint-Marcellin"],
  "jura": ["Poulet au vin jaune", "Comté affiné", "Saucisse de Morteau aux lentilles", "Mont d'Or chaud", "Morbier"],
  "savoie": ["Fondue savoyarde", "Raclette", "Tartiflette", "Diots savoyards", "Filets de perche", "Reblochon", "Beaufort", "Tomme de Savoie", "Croziflette"],
  "bugey": ["Poularde de Bresse", "Quenelles de brochet sauce Nantua", "Filets de perche"],
  "rhone": ["Picodon", "Saint-Marcellin", "Gratin dauphinois"],
  "provence": ["Bouillabaisse", "Aïoli provençal", "Daube provençale", "Ratatouille", "Pissaladière", "Banon", "Tapenade et anchoïade"],
  "corse": ["Charcuterie corse", "Sanglier en civet", "Brocciu"],
  "languedoc": ["Cassoulet", "Bourride sétoise", "Tielle sétoise", "Brandade de morue", "Pélardon"],
  "roussillon": ["Roquefort"],
  "sud-ouest": ["Confit de canard", "Magret de canard", "Garbure", "Foie gras mi-cuit", "Poulet basquaise", "Ossau-Iraty", "Axoa de veau"],
  "bordeaux": ["Entrecôte bordelaise", "Poêlée de cèpes", "Cannelés", "Huîtres"],
  "loire": ["Rillettes", "Sandre au beurre blanc", "Crottin de Chavignol", "Selles-sur-Cher", "Sainte-Maure de Touraine", "Tarte Tatin"],
};
