// GAU-43 : accords mets-vins, hors ligne. Base écrite à la main, relue par l'utilisateur.
// Un vin tranquille trouve ses plats par son cépage et sa région (clé de regions.js) en alternance, puis son type.
// Bulles, moelleux, rosés… : le style prime, donc type et région en alternance, le cépage ne compte pas.
import { fold } from "./cellar.js";
import { regionOf } from "./regions.js";

/** Plat -> famille. */
export const PLATS = {
  // Entrées, apéritif, charcuterie
  "Gougères": "entrée", "Huîtres": "poisson", "Plateau de fruits de mer": "poisson", "Saumon fumé": "poisson",
  "Foie gras mi-cuit": "entrée", "Terrine de campagne": "entrée", "Jambon persillé": "entrée", "Rillettes": "entrée",
  "Quiche lorraine": "entrée", "Tarte flambée": "entrée", "Escargots de Bourgogne": "entrée", "Œufs en meurette": "entrée",
  "Asperges sauce mousseline": "entrée", "Salade niçoise": "entrée", "Salade de chèvre chaud": "entrée",
  "Tapenade et anchoïade": "entrée", "Charcuterie corse": "entrée", "Saucisson sec": "entrée",
  "Bouchées à la reine": "entrée", "Velouté de potimarron": "entrée", "Tarte à l'oignon": "entrée",
  "Pâté en croûte": "entrée", "Gaspacho": "entrée", "Carpaccio de bœuf": "entrée", "Melon au jambon de Bayonne": "entrée",
  "Accras de morue": "poisson", "Pissaladière": "entrée", "Nems": "entrée",
  // Poissons et fruits de mer
  "Moules marinières": "poisson", "Bouillabaisse": "poisson", "Sole meunière": "poisson", "Saint-Jacques snackées": "poisson",
  "Bar grillé au fenouil": "poisson", "Dorade royale au four": "poisson", "Saumon à l'oseille": "poisson",
  "Pavé de saumon grillé": "poisson", "Truite aux amandes": "poisson", "Sandre au beurre blanc": "poisson",
  "Filets de perche": "poisson", "Lotte à l'armoricaine": "poisson", "Homard grillé": "poisson",
  "Langoustines rôties": "poisson", "Crevettes à l'ail": "poisson", "Calamars à la plancha": "poisson",
  "Brandade de morue": "poisson", "Aïoli provençal": "poisson", "Thon mi-cuit": "poisson", "Choucroute de la mer": "poisson",
  "Raie au beurre noisette": "poisson", "Sardines grillées": "poisson", "Paella": "poisson", "Sushis et sashimis": "poisson",
  "Ceviche": "poisson", "Cabillaud sauce vierge": "poisson", "Bourride sétoise": "poisson", "Tielle sétoise": "poisson",
  "Quenelles de brochet sauce Nantua": "poisson",
  // Volailles et viandes blanches
  "Poulet rôti": "viande blanche", "Poulet à la crème et aux morilles": "viande blanche", "Poulet au vin jaune": "viande blanche",
  "Poularde de Bresse": "viande blanche", "Coq au riesling": "viande blanche", "Coq au vin": "viande blanche",
  "Poulet basquaise": "viande blanche", "Blanquette de veau": "viande blanche", "Côte de veau aux girolles": "viande blanche",
  "Ris de veau aux morilles": "viande blanche", "Axoa de veau": "viande blanche", "Rôti de porc aux pruneaux": "viande blanche",
  "Filet mignon à la moutarde": "viande blanche", "Travers de porc caramélisés": "viande blanche",
  "Choucroute garnie": "viande blanche", "Andouillette de Troyes": "viande blanche", "Jambon braisé": "viande blanche",
  "Saucisse de Morteau aux lentilles": "viande blanche", "Saucisse de Toulouse": "viande blanche",
  "Diots savoyards": "viande blanche", "Lapin à la moutarde": "viande blanche", "Lapin aux pruneaux": "viande blanche",
  "Pintade aux choux": "viande blanche", "Dinde aux marrons": "viande blanche", "Baeckeoffe": "viande blanche",
  "Porc au caramel": "viande blanche", "Tajine de poulet au citron": "viande blanche", "Poulet tikka masala": "viande blanche",
  "Canard laqué": "viande blanche", "Pad thaï": "viande blanche",
  // Viandes rouges, canard et gibier
  "Côte de bœuf grillée": "viande rouge", "Entrecôte bordelaise": "viande rouge", "Tournedos Rossini": "viande rouge",
  "Bœuf bourguignon": "viande rouge", "Daube provençale": "viande rouge", "Pot-au-feu": "viande rouge",
  "Steak frites": "viande rouge", "Steak tartare": "viande rouge", "Hachis parmentier": "viande rouge",
  "Carbonnade flamande": "viande rouge", "Joue de bœuf au vin rouge": "viande rouge", "Burger maison": "viande rouge",
  "Lasagnes à la bolognaise": "viande rouge", "Chili con carne": "viande rouge", "Moussaka": "viande rouge",
  "Gigot d'agneau rôti": "viande rouge", "Souris d'agneau confite": "viande rouge", "Navarin d'agneau": "viande rouge",
  "Carré d'agneau en croûte d'herbes": "viande rouge", "Tajine d'agneau aux pruneaux": "viande rouge",
  "Couscous royal": "viande rouge", "Merguez et grillades": "viande rouge", "Magret de canard": "viande rouge",
  "Canard à l'orange": "viande rouge", "Confit de canard": "viande rouge", "Cassoulet": "viande rouge", "Garbure": "viande rouge",
  "Aligot et saucisse": "viande rouge", "Rognons à la moutarde": "viande rouge", "Pigeon rôti": "viande rouge",
  "Perdreau rôti": "viande rouge", "Civet de lièvre": "viande rouge", "Chevreuil sauce grand veneur": "viande rouge",
  "Sanglier en civet": "viande rouge",
  // Plats végétariens, montagne et d'ailleurs
  "Risotto aux champignons": "végétarien", "Poêlée de cèpes": "végétarien", "Brouillade de truffes": "végétarien",
  "Gratin dauphinois": "végétarien", "Ratatouille": "végétarien", "Tian de légumes": "végétarien",
  "Pizza margherita": "végétarien", "Pâtes au pesto": "végétarien", "Curry de légumes": "végétarien",
  "Quiche aux poireaux": "végétarien", "Œufs cocotte": "végétarien", "Fondue savoyarde": "végétarien",
  "Raclette": "végétarien", "Tartiflette": "végétarien", "Croziflette": "végétarien",
  // Fromages
  "Comté affiné": "fromage", "Beaufort": "fromage", "Munster": "fromage", "Époisses": "fromage", "Brie de Meaux": "fromage",
  "Camembert": "fromage", "Chaource": "fromage", "Langres": "fromage", "Roquefort": "fromage", "Bleu d'Auvergne": "fromage",
  "Fourme d'Ambert": "fromage", "Crottin de Chavignol": "fromage", "Sainte-Maure de Touraine": "fromage",
  "Selles-sur-Cher": "fromage", "Ossau-Iraty": "fromage", "Mimolette vieille": "fromage", "Reblochon": "fromage",
  "Tomme de Savoie": "fromage", "Mont d'Or chaud": "fromage", "Morbier": "fromage", "Saint-Nectaire": "fromage",
  "Cantal entre-deux": "fromage", "Parmesan": "fromage", "Banon": "fromage", "Brocciu": "fromage", "Pélardon": "fromage",
  "Picodon": "fromage", "Rocamadour": "fromage", "Saint-Marcellin": "fromage", "Maroilles": "fromage",
  // Desserts
  "Tarte Tatin": "dessert", "Tarte aux fraises": "dessert", "Tarte au citron meringuée": "dessert",
  "Tarte aux mirabelles": "dessert", "Fondant au chocolat": "dessert", "Mousse au chocolat": "dessert",
  "Forêt-noire": "dessert", "Crème brûlée": "dessert", "Kouglof": "dessert", "Bredele": "dessert",
  "Galette des rois": "dessert", "Clafoutis aux cerises": "dessert", "Salade de fruits rouges": "dessert",
  "Crumble aux fruits rouges": "dessert", "Poire Belle-Hélène": "dessert", "Macarons": "dessert",
  "Nougat glacé": "dessert", "Tiramisu": "dessert", "Pêches pochées": "dessert", "Crêpes Suzette": "dessert",
  "Cannelés": "dessert",
};

/** Cépage (nom de la liste de l'appli) -> arômes typiques et plats. */
export const CEPAGES = {
  // Blancs
  "Chardonnay": ["beurre, noisette, fruits blancs ; minéral à Chablis, boisé en Côte de Beaune",
    ["Saint-Jacques snackées", "Poulet à la crème et aux morilles", "Sole meunière", "Homard grillé", "Gougères", "Comté affiné"]],
  "Sauvignon": ["agrumes, buis, fruit de la passion, pierre à fusil",
    ["Crottin de Chavignol", "Huîtres", "Salade de chèvre chaud", "Saumon à l'oseille", "Ceviche", "Asperges sauce mousseline", "Nems"]],
  "Chenin": ["coing, pomme, miel, tilleul ; du sec au moelleux",
    ["Sandre au beurre blanc", "Rillettes", "Blanquette de veau", "Sainte-Maure de Touraine", "Tarte Tatin", "Porc au caramel", "Foie gras mi-cuit"]],
  "Riesling": ["citron, fleurs blanches, minéral ; notes pétrolées avec l'âge",
    ["Choucroute garnie", "Coq au riesling", "Truite aux amandes", "Choucroute de la mer", "Sushis et sashimis", "Pad thaï"]],
  "Gewurztraminer": ["litchi, rose, épices douces",
    ["Munster", "Foie gras mi-cuit", "Poulet tikka masala", "Canard laqué", "Maroilles", "Kouglof"]],
  "Pinot gris": ["fruits jaunes, fumé, miel",
    ["Foie gras mi-cuit", "Poularde de Bresse", "Baeckeoffe", "Tarte à l'oignon", "Ris de veau aux morilles", "Pâté en croûte"]],
  "Pinot blanc": ["fruits blancs, frais et rond",
    ["Tarte flambée", "Quiche lorraine", "Bouchées à la reine", "Asperges sauce mousseline", "Filets de perche", "Filet mignon à la moutarde"]],
  "Sylvaner": ["frais, végétal, léger",
    ["Tarte flambée", "Choucroute de la mer", "Huîtres", "Quiche aux poireaux", "Filets de perche"]],
  "Muscat": ["raisin frais, fleurs ; sec en Alsace, doux en vin doux naturel",
    ["Asperges sauce mousseline", "Melon au jambon de Bayonne", "Tarte au citron meringuée", "Nougat glacé", "Pêches pochées", "Poire Belle-Hélène"]],
  "Viognier": ["abricot, pêche, violette",
    ["Langoustines rôties", "Saint-Jacques snackées", "Tajine de poulet au citron", "Curry de légumes", "Picodon", "Velouté de potimarron"]],
  "Marsanne": ["noisette, fruits secs, miel",
    ["Homard grillé", "Poulet à la crème et aux morilles", "Lotte à l'armoricaine", "Ris de veau aux morilles", "Comté affiné", "Côte de veau aux girolles", "Quenelles de brochet sauce Nantua"]],
  "Roussanne": ["fleurs, poire, cire, miel",
    ["Homard grillé", "Bar grillé au fenouil", "Poularde de Bresse", "Lotte à l'armoricaine", "Beaufort"]],
  "Sémillon": ["agrumes confits, cire, miel ; liquoreux à Sauternes",
    ["Foie gras mi-cuit", "Roquefort", "Tarte Tatin", "Poularde de Bresse", "Bar grillé au fenouil", "Crêpes Suzette"]],
  "Melon de Bourgogne": ["iodé, citron, vif (Muscadet)",
    ["Huîtres", "Moules marinières", "Plateau de fruits de mer", "Crevettes à l'ail", "Sandre au beurre blanc", "Raie au beurre noisette"]],
  "Savagnin": ["noix, curry, épices (vin jaune)",
    ["Poulet au vin jaune", "Comté affiné", "Ris de veau aux morilles", "Curry de légumes", "Truite aux amandes", "Risotto aux champignons"]],
  "Vermentino": ["agrumes, herbes, amande",
    ["Bouillabaisse", "Aïoli provençal", "Calamars à la plancha", "Bar grillé au fenouil", "Salade niçoise", "Pâtes au pesto"]],
  "Aligoté": ["citron, pomme verte, vif",
    ["Escargots de Bourgogne", "Gougères", "Jambon persillé", "Huîtres", "Œufs cocotte", "Lapin à la moutarde"]],
  "Gros manseng": ["fruits exotiques, agrumes, frais",
    ["Poulet basquaise", "Ossau-Iraty", "Garbure", "Crevettes à l'ail", "Tarte Tatin"]],
  "Petit manseng": ["ananas, mangue, miel ; souvent moelleux (Jurançon)",
    ["Foie gras mi-cuit", "Ossau-Iraty", "Tarte Tatin", "Roquefort", "Canard à l'orange"]],
  "Picpoul": ["citron, iodé, vif",
    ["Huîtres", "Tielle sétoise", "Bourride sétoise", "Moules marinières", "Calamars à la plancha", "Cabillaud sauce vierge"]],
  "Jacquère": ["léger, floral, minéral (Savoie)",
    ["Fondue savoyarde", "Raclette", "Tartiflette", "Filets de perche", "Croziflette"]],
  "Altesse": ["amande, bergamote, miel (Roussette)",
    ["Filets de perche", "Reblochon", "Fondue savoyarde", "Truite aux amandes", "Beaufort"]],
  "Chasselas": ["léger, tilleul, fruits blancs",
    ["Fondue savoyarde", "Raclette", "Filets de perche", "Crottin de Chavignol"]],
  // Rouges
  "Pinot noir": ["cerise, framboise, sous-bois",
    ["Bœuf bourguignon", "Œufs en meurette", "Coq au vin", "Magret de canard", "Pigeon rôti", "Pavé de saumon grillé", "Brie de Meaux", "Pot-au-feu"]],
  "Gamay": ["fruits rouges croquants, léger",
    ["Saucisson sec", "Terrine de campagne", "Coq au vin", "Andouillette de Troyes", "Hachis parmentier", "Pot-au-feu", "Saint-Nectaire"]],
  "Cabernet franc": ["framboise, poivron, graphite",
    ["Rillettes", "Poulet rôti", "Rôti de porc aux pruneaux", "Lapin aux pruneaux", "Gigot d'agneau rôti", "Steak tartare", "Confit de canard"]],
  "Cabernet sauvignon": ["cassis, cèdre, tanins fermes",
    ["Entrecôte bordelaise", "Gigot d'agneau rôti", "Carré d'agneau en croûte d'herbes", "Côte de bœuf grillée", "Mimolette vieille", "Rognons à la moutarde"]],
  "Merlot": ["prune, fruits noirs, rond",
    ["Magret de canard", "Tournedos Rossini", "Poêlée de cèpes", "Lasagnes à la bolognaise", "Dinde aux marrons", "Cantal entre-deux", "Lapin aux pruneaux"]],
  "Syrah": ["poivre, violette, olive noire",
    ["Côte de bœuf grillée", "Souris d'agneau confite", "Chevreuil sauce grand veneur", "Merguez et grillades", "Chili con carne", "Daube provençale"]],
  "Grenache": ["fruits mûrs, garrigue, épices",
    ["Daube provençale", "Tajine d'agneau aux pruneaux", "Couscous royal", "Gigot d'agneau rôti", "Moussaka", "Ratatouille"]],
  "Mourvèdre": ["fruits noirs, cuir, garrigue",
    ["Daube provençale", "Sanglier en civet", "Civet de lièvre", "Carré d'agneau en croûte d'herbes", "Joue de bœuf au vin rouge", "Navarin d'agneau"]],
  "Carignan": ["fruits noirs, épices, rustique",
    ["Cassoulet", "Merguez et grillades", "Chili con carne", "Couscous royal", "Saucisson sec", "Travers de porc caramélisés"]],
  "Cinsault": ["fruits rouges, léger, souple",
    ["Ratatouille", "Salade niçoise", "Tian de légumes", "Paella", "Pissaladière", "Thon mi-cuit"]],
  "Côt (Malbec)": ["fruits noirs, violette, tanins denses",
    ["Confit de canard", "Cassoulet", "Poêlée de cèpes", "Brouillade de truffes", "Côte de bœuf grillée", "Rocamadour", "Sanglier en civet"]],
  "Tannat": ["fruits noirs, tanins puissants",
    ["Cassoulet", "Garbure", "Confit de canard", "Magret de canard", "Axoa de veau", "Ossau-Iraty"]],
  "Nielluccio": ["cerise, maquis, épices",
    ["Charcuterie corse", "Sanglier en civet", "Gigot d'agneau rôti", "Brocciu"]],
  "Sciaccarellu": ["fruits rouges, poivre, léger",
    ["Charcuterie corse", "Calamars à la plancha", "Brocciu", "Pigeon rôti"]],
  "Mondeuse": ["fruits noirs, poivre, violette",
    ["Diots savoyards", "Raclette", "Civet de lièvre", "Tomme de Savoie", "Perdreau rôti"]],
  "Poulsard": ["fruits rouges, léger, pâle",
    ["Saucisse de Morteau aux lentilles", "Terrine de campagne", "Poulet rôti", "Morbier", "Jambon braisé"]],
  "Trousseau": ["fruits rouges, épices, plus charpenté",
    ["Saucisse de Morteau aux lentilles", "Magret de canard", "Morbier", "Mont d'Or chaud", "Pintade aux choux"]],
  "Négrette": ["violette, réglisse, fruits rouges",
    ["Saucisse de Toulouse", "Cassoulet", "Lapin aux pruneaux", "Magret de canard"]],
  "Fer servadou": ["cassis, poivron, rustique",
    ["Aligot et saucisse", "Côte de bœuf grillée", "Saucisson sec", "Cantal entre-deux"]],
  "Pinot meunier": ["fruits rouges, rond (Champagne)",
    ["Gougères", "Chaource", "Saumon fumé", "Langres", "Camembert"]],
};

/** Région (clé de regions.js) -> plats du terroir. */
export const REGIONS = {
  "alsace": ["Choucroute garnie", "Baeckeoffe", "Tarte flambée", "Munster", "Kouglof", "Bredele"],
  "champagne": ["Gougères", "Huîtres", "Chaource", "Langres", "Andouillette de Troyes", "Saumon fumé"],
  "lorraine": ["Quiche lorraine", "Bouchées à la reine", "Tarte aux mirabelles", "Truite aux amandes"],
  "bourgogne": ["Bœuf bourguignon", "Escargots de Bourgogne", "Jambon persillé", "Époisses"],
  "beaujolais": ["Saucisson sec", "Andouillette de Troyes", "Quenelles de brochet sauce Nantua", "Saint-Marcellin"],
  "jura": ["Poulet au vin jaune", "Comté affiné", "Saucisse de Morteau aux lentilles", "Mont d'Or chaud", "Morbier"],
  "savoie": ["Fondue savoyarde", "Raclette", "Tartiflette", "Diots savoyards", "Filets de perche", "Reblochon"],
  "bugey": ["Poularde de Bresse", "Quenelles de brochet sauce Nantua", "Fondue savoyarde", "Filets de perche"],
  "rhone": ["Côte de bœuf grillée", "Gigot d'agneau rôti", "Civet de lièvre", "Picodon", "Saint-Marcellin", "Gratin dauphinois"],
  "provence": ["Bouillabaisse", "Aïoli provençal", "Daube provençale", "Ratatouille", "Pissaladière", "Banon"],
  "corse": ["Charcuterie corse", "Sanglier en civet", "Brocciu", "Calamars à la plancha"],
  "languedoc": ["Cassoulet", "Bourride sétoise", "Tielle sétoise", "Brandade de morue", "Huîtres", "Pélardon"],
  "roussillon": ["Tapenade et anchoïade", "Paella", "Sardines grillées", "Crème brûlée", "Fondant au chocolat", "Roquefort"],
  "sud-ouest": ["Confit de canard", "Magret de canard", "Garbure", "Foie gras mi-cuit", "Poulet basquaise", "Ossau-Iraty"],
  "bordeaux": ["Entrecôte bordelaise", "Gigot d'agneau rôti", "Poêlée de cèpes", "Tournedos Rossini", "Huîtres", "Cannelés"],
  "loire": ["Rillettes", "Sandre au beurre blanc", "Crottin de Chavignol", "Selles-sur-Cher", "Tarte Tatin", "Moules marinières"],
};

/** Type (TYPES de cellar.js) -> description générique et plats, en dernier recours. */
export const TYPES = {
  "Blanc": ["frais et fruité, du plus vif au plus rond",
    ["Sole meunière", "Poulet rôti", "Moules marinières", "Quiche lorraine", "Salade de chèvre chaud", "Dorade royale au four"]],
  "Rouge": ["fruits rouges ou noirs, plus ou moins tannique",
    ["Côte de bœuf grillée", "Bœuf bourguignon", "Steak frites", "Lasagnes à la bolognaise", "Pizza margherita", "Saint-Nectaire", "Carbonnade flamande"]],
  "Rosé": ["fruits rouges frais, léger",
    ["Salade niçoise", "Paella", "Merguez et grillades", "Pizza margherita", "Gaspacho", "Tajine de poulet au citron"]],
  "Champagne": ["bulles fines, brioche, agrumes",
    ["Gougères", "Huîtres", "Saumon fumé", "Sushis et sashimis", "Chaource", "Parmesan"]],
  "Champagne rosé": ["bulles, fruits rouges",
    ["Carpaccio de bœuf", "Saumon fumé", "Tarte aux fraises", "Salade de fruits rouges", "Macarons"]],
  "Effervescent": ["bulles, fruits blancs, frais",
    ["Gougères", "Accras de morue", "Nems", "Tarte flambée", "Huîtres", "Galette des rois"]],
  "Effervescent rosé": ["bulles, fruits rouges",
    ["Saucisson sec", "Tarte aux fraises", "Crumble aux fruits rouges", "Clafoutis aux cerises"]],
  "Moelleux / liquoreux": ["miel, fruits confits, sucre",
    ["Foie gras mi-cuit", "Roquefort", "Fourme d'Ambert", "Tarte Tatin", "Tarte au citron meringuée", "Bleu d'Auvergne"]],
  "Orange": ["macération, épices, tanins légers",
    ["Tajine d'agneau aux pruneaux", "Curry de légumes", "Comté affiné", "Mimolette vieille", "Couscous royal"]],
  "Fortifié": ["sucré, fruits secs, cacao",
    ["Fondant au chocolat", "Mousse au chocolat", "Forêt-noire", "Roquefort", "Tiramisu", "Nougat glacé"]],
  "Autre": ["",
    ["Pizza margherita", "Burger maison", "Raclette", "Hachis parmentier"]],
};

// --- Recherche --------------------------------------------------------------------------------------

const key = (text) => fold(String(text).replace(/[-'’()]/g, " "));
// Autres noms courants (INAO, étiquettes, saisie libre) -> cépage de la base.
const ALIASES = {
  "cabernet sauvignon": "Cabernet sauvignon", "cot": "Côt (Malbec)", "côt": "Côt (Malbec)", "malbec": "Côt (Malbec)",
  "cinsaut": "Cinsault", "melon": "Melon de Bourgogne", "muscadet": "Melon de Bourgogne",
  "meunier": "Pinot meunier", "rolle": "Vermentino", "piquepoul": "Picpoul", "piquepoul blanc": "Picpoul",
  "sciaccarello": "Sciaccarellu", "fer": "Fer servadou", "braucol": "Fer servadou", "mansois": "Fer servadou",
  "gewurz": "Gewurztraminer", "muscat a petits grains": "Muscat", "muscat ottonel": "Muscat", "muscat d alexandrie": "Muscat",
  "grenache noir": "Grenache", "savagnin blanc": "Savagnin", "naturé": "Savagnin", "roussette": "Altesse",
  "chenin blanc": "Chenin", "sauvignon blanc": "Sauvignon", "ploussard": "Poulsard", "niellucciu": "Nielluccio",
};
const BY_KEY = new Map([...Object.keys(CEPAGES).map((c) => [key(c), c]), ...Object.entries(ALIASES).map(([a, c]) => [key(a), c])]);

// Les plats d'une région valent pour toutes ses couleurs : on ne garde que ceux qui vont avec le type
// (pas d'huîtres avec un bordeaux rouge). Les listes par cépage et par type sont déjà propres à une couleur.
const FAMILIES = {
  "Blanc": ["entrée", "poisson", "viande blanche", "végétarien", "fromage"],
  "Rouge": ["entrée", "viande blanche", "viande rouge", "végétarien", "fromage"],
  "Rosé": ["entrée", "poisson", "viande blanche", "végétarien"],
  "Orange": ["entrée", "poisson", "viande blanche", "végétarien", "fromage"],
  "Moelleux / liquoreux": ["entrée", "fromage", "dessert"],
  "Fortifié": ["entrée", "fromage", "dessert"],
};
const fitsType = (plat, type) => (FAMILIES[type] || ["entrée", "poisson", "viande blanche", "fromage", "dessert"]).includes(PLATS[plat]);
const regionPlats = (region, type) => (REGIONS[region.key] || []).filter((p) => fitsType(p, type));
// Les listes des cépages supposent un vin tranquille de leur couleur : un champagne de pinot noir ne se boit
// pas avec un coq au vin, un rosé de mourvèdre pas avec une daube. Hors de ce cas, le cépage est ignoré.
const RED = new Set(Object.keys(CEPAGES).slice(Object.keys(CEPAGES).indexOf("Pinot noir")));
const grapePlats = (grape, type) => (RED.has(grape) ? type === "Rouge" : type === "Blanc") ? CEPAGES[grape][1] : [];
// Rouges légers (cépage partout, ou cépage dans ces régions) : ils vont aussi avec un poisson.
const LEGERS = { "Gamay": null, "Poulsard": null, "Cinsault": null, "Sciaccarellu": null,
  "Pinot noir": ["alsace", "loire", "jura", "savoie", "bugey", "lorraine", "champagne"] };
const POISSONS_ROUGE = ["Pavé de saumon grillé", "Thon mi-cuit"];
const lightPlats = (grapes, region, type) => type === "Rouge" && grapes.some((g) => g in LEGERS
  && (!LEGERS[g] || LEGERS[g].includes(region.key))) ? POISSONS_ROUGE : [];
const alternate = (lists) => {
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
};

/** Cépages de la base trouvés dans la cellule « Cépage » (plusieurs, séparés par des virgules). */
export function grapesOf(text) {
  const found = [];
  for (const part of String(text || "").split(/[,;/+&]| et /)) {
    const k = key(part);
    const c = BY_KEY.get(k) ?? [...BY_KEY].find(([name]) => k.startsWith(`${name} `))?.[1];
    if (c && !found.includes(c)) found.push(c);
  }
  return found;
}

/** Plats pour un vin : cépage et région alternés puis type (vin tranquille), type et région alternés (autres) ; au plus deux par famille tant que possible. */
export function pairingsFor(wine, count = 6) {
  const grapes = grapesOf(wine.grape).filter((g) => grapePlats(g, wine.type).length);
  const region = regionOf(wine.region || "");
  // Plusieurs cépages : on les alterne (assemblage), puis on alterne avec la région.
  const byGrape = alternate(grapes.map((g) => grapePlats(g, wine.type)));
  const local = regionPlats(region, wine.type);
  const type = TYPES[wine.type] || TYPES.Autre;
  const still = wine.type === "Rouge" || wine.type === "Blanc";
  const ordered = still ? [...alternate([byGrape, local]), ...type[1]] : alternate([type[1], local]);
  ordered.splice(2, 0, ...lightPlats(grapes, region, wine.type));
  const pool = [...new Set(ordered)];
  const picked = [];
  const perFamily = new Map();
  for (const pass of [2, Infinity]) {
    for (const p of pool) {
      if (picked.length === count) break;
      if (picked.includes(p) || (perFamily.get(PLATS[p]) || 0) >= pass) continue;
      picked.push(p);
      perFamily.set(PLATS[p], (perFamily.get(PLATS[p]) || 0) + 1);
    }
  }
  const reason = grapes.length ? grapes.join(", ") + (local.length ? ` (${region.label})` : "")
    : still && local.length ? region.label : wine.type;
  const description = grapes.length ? grapes.map((g) => CEPAGES[g][0]).join(" · ") : type[0];
  return { plats: picked, reason, description };
}

/** Vins de la cave (en stock) qui vont avec un plat, les plus sûrs puis les prêts à boire d'abord. */
export function winesFor(plat, wines) {
  const scored = [];
  for (const wine of wines) {
    if (!wine.bottles) continue;
    const region = regionOf(wine.region || "");
    const grapes = grapesOf(wine.grape);
    const grape = grapes.find((g) => grapePlats(g, wine.type).includes(plat))
      ?? (lightPlats(grapes, region, wine.type).includes(plat) ? `${grapes.find((g) => g in LEGERS)}, rouge léger` : undefined);
    const why = grape ? grape
      : regionPlats(region, wine.type).includes(plat) ? region.label
        : (TYPES[wine.type] || TYPES.Autre)[1].includes(plat) ? wine.type : null;
    if (!why) continue;
    const score = grape ? 3 : why === region.label ? 2 : 1;
    const ready = wine.alert && wine.alert.status !== "ok" ? 1 : 0;
    scored.push({ wine, why, score, ready });
  }
  return scored.sort((a, b) => b.score - a.score || b.ready - a.ready || a.wine.name.localeCompare(b.wine.name, "fr"));
}
