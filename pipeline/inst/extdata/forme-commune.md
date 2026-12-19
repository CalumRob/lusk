# Forme commune — contrat du fichier

La forme unique dans laquelle un producteur remet une ressource à la
publication reconstruite (ADR-0053, #1356). Un producteur n'écrit ni Parquet
ni SQL lui-même : il appelle `ecrire_forme_commune()` (`pipeline/R/forme_commune.R`).

## Les deux fichiers

Par ressource publiée, deux fichiers dans
`pipeline/data/formes_communes/<resource_id>/` (gitignorés), nommés par le
hash de contenu :

- `<hash>.parquet` — les faits, une ligne par combinaison de coordonnées ;
- `<hash>.descriptor.json` — le descripteur, les faits seuls ;
- `courant.txt` — le hash courant, pointeur local de convenance écrit
  atomiquement (jamais un pointeur de release) ; la forme reproductible
  est `publish` avec un hash explicite.

Le hash est le SHA-256 des octets du Parquet suivis des octets du JSON du
descripteur : un descripteur corrigé à données égales obtient un nouveau
hash. L'écrivain n'écrase ni ne supprime jamais un fichier publié (poses
atomiques en mode jamais écraser) ; republier le même contenu rend le
même hash et conserve les fichiers existants.

## Le Parquet

Colonnes, dans l'ordre :

| colonne | type | sens |
|---|---|---|
| une par axe déclaré, nommée comme l'axe | chaîne | la clé nue sur cet axe (aucune colonne pour une ressource sans axe) |
| `values` | liste de nombres | ressource non composable : une valeur par cible, `NULL` si la cellule n'a pas de valeur |
| `numerators`, `denominators` | listes de nombres | ressource composable : les Composantes, jamais la valeur seule |
| `statuses` | liste de chaînes | le Statut de Cellule de chaque cible (vocabulaire fermé : table `cellule_status` en base, `CELLULE_STATUSES` dans l'app — une seule liste, gardée identique par les tests) |
| `source_set_indexes` | liste d'entiers | index (1-based) dans `source_sets` du descripteur, par cible : le jeu de sources de la cellule |

Les lignes sont les combinaisons valides, triées selon l'ordre des clés
déclaré ; dans chaque liste, l'élément *i* est la *i*-ème cible de
l'Ensemble de cibles (ordre de la Référence territoriale vivante restreint
au jeu). Chaque combinaison valide porte chaque cible exactement une fois :
pas de cellule absente, « non couvert » est une valeur ou un statut.

Règle numérique, par cellule : `measured` exige des nombres finis (et un
dénominateur > 0 en composable) ; tout autre statut exige des nombres absents.

## Le descripteur

JSON, faits seuls :

- `resource_id` — l'identité de la ressource ;
- `unit` — l'unité, échelle comprise (`%`, `hab/km²`, `pour 1 000 habitants`…) ;
- `composable` — vrai si la statistique se compose (numérateur/dénominateur),
  faux si elle se publie comme valeur (médiane, score…) ;
- `axes` — `[{name, keys}]`, les clés dans leur ordre ;
- `valid_combinations` — `null` pour le produit cartésien complet des axes,
  sinon une liste de **blocs** : chaque bloc est une application axe → sous-
  ensemble de ses clés, et l'ensemble valide est l'union des produits
  cartésiens des blocs ;
- `target_set` — l'Ensemble de cibles (identifiant du jeu) ;
- `sources` — les versions de sources utilisées :
  `[{source_id, vintage_id, observation_date, publication_date, license,
  attribution, url}]` ; `observation_date` peut être absent (`null`) ;
  `attribution` (mention approuvée de la source) et `url` (page publique de
  la source, commençant par `https://`) sont requises non vides ; l'écrivain
  refuse une source sans l'une ou l'autre ;
  `publication_date` est la date de parution du **jeu de données** chez le
  producteur : pour un fichier d'un dossier complet INSEE, la date de parution
  du dossier complet (qui prime sur la date d'émission interne du fichier
  MELODI) ; hors dossier complet, la date d'émission du produit (décision
  propriétaire #1426, 2026-12-19) ;
- `source_sets` — la provenance est un **ensemble** de versions par cellule
  (un numérateur et un dénominateur peuvent venir de deux sources) : chaque
  entrée est la liste triée des index dans `sources` d'un jeu utilisé ;
- `reference_version` — la version de la Référence territoriale vivante sur
  laquelle les listes sont alignées ;
- `derivation` — la déclaration de dérivation par niveau de territoire :
  pour chaque niveau rempli, comment le chiffre de ce niveau a été obtenu
  (voir la section suivante). Requis, sans valeur par défaut ;
- `combinaison` — comment le chiffre se combine sur une **Cohorte**
  (CONTEXT.md « Combinaison ») : requise sur une ressource **non
  composable**, interdite sur une composable (voir la section suivante).

## La dérivation par niveau (#1407, ADR-0054)

Depuis que la relaxation d'ADR-0053 décision 3 permet au pipeline de
calculer les niveaux zonage (somme ou moyenne pondérée de communes), un
chiffre publié ne dit plus sa provenance par sa seule présence. Le champ
`derivation` du descripteur déclare, **par niveau**, comment le chiffre
de ce niveau a été obtenu. Un niveau = un type de territoire de la
Référence (`commune`, `epci`, `departement`, `region`, `aav`, `uu`,
`bv` — les trois zonages depuis #1399).

```json
"derivation": {
  "commune":     {"mode": "source"},
  "epci":        {"mode": "sum"},
  "departement": {"mode": "repool", "grain": "dvf_transactions"},
  "region":      {"mode": "weighted_mean", "weight": "population"}
}
```

Vocabulaire fermé — quatre modes, nommés pour leurs entrées (une seule
déclaration dans le code : `MODES_DERIVATION`, `forme_commune.R`) :

| mode | sens |
|---|---|
| `source` | la source **publie ce chiffre pour ce territoire** |
| `sum` | somme des chiffres des **communes membres** du territoire — jamais d'un niveau intermédiaire : un département est la somme de ses communes, pas de ses EPCI (les deux cas du `sum` — suppression vs non-couverture — sont énoncés juste après le tableau) |
| `weighted_mean` | moyenne sur les communes membres, pondérée par le poids déclaré (`weight`, requis) |
| `repool` | recalculé depuis un grain de lignes plus fin déclaré (`grain`, requis), à **tous les niveaux** où le producteur calcule depuis des lignes plus fines que le territoire, commune comprise : `prix_m2` depuis les transactions DVF brutes, presets AEDAR depuis les lignes d'adresses (`address_rows`) |

Précision de lecture (`source` vs `repool`) : la sommation sur les
cellules-coordonnées propres de la ressource (divisions NAF, APET ×
tranche d'effectifs, tranches d'âge — des axes du **même** territoire)
est la **définition** de la ressource, présente à tous les niveaux, et
n'est pas une dérivation. Un chiffre calculé depuis un grain de **lignes**
plus fin que le territoire (transactions, diagnostics) est `repool` à
tous les niveaux, commune comprise : des lignes sont une observation
plus fine, pas un axe du territoire. Le champ répond à « d'où vient le
chiffre de ce territoire », pas à « quelle arithmétique a tourné en dernier ».

**Les deux cas du `sum` (décision owner A, #1362).** Une commune membre
peut ne pas porter de chiffre publié au niveau commune pour deux
raisons opposées, et le `sum` les traite à l'inverse :

- une commune **supprimée** au niveau commune (secret, seuils) **contribue
  toujours** ses comptes à l'agrégat — la suppression protège la cellule
  publiée, pas la somme ;
- une commune **non couverte** par la source (absente du fichier source —
  Île-de-Sein et Île-Molène dans le fichier Cerema des consommations
  Milieux) **ne contribue rien et est exclue** de la somme : ni comptée 0,
  ni un poison. Chez elle, la cellule est `not_available` ;
- une valeur **inconnue dans la source** (commune couverte, cellule vide)
  rend l'agrégat **manquant** (`not_available`) : aucune somme partielle
  sur des valeurs manquantes de la source.

Un agrégat qui exclut des communes non couvertes est **`measured`** : le
chiffre est honnête pour les communes qu'il couvre. Il n'existe pas de
statut « partiel ». La complétude est récupérable depuis les cellules
membres : le lecteur compare les communes membres qui portent une valeur
(statut `measured` ou `suppressed`) avec l'appartenance du jeu pour ce
territoire, et voit exactement quelles communes le total couvre — c'est
la voie de lecture prévue (côté application). Le producteur n'ajoute
**aucun champ de couverture** à la Forme ni au descripteur.

Règles :

- **Aucun défaut, aucune héritage.** Chaque niveau rempli déclare son
  mode ; `weight` accompagne `weighted_mean` et lui seul, `grain`
  accompagne `repool` et lui seul — tout autre champ est refusé.
- **Complétude machine-vérifiée, inconditionnelle — loi A (#1399).**
  Un niveau est **rempli quand il porte un fait** : au moins une cellule
  dont le statut n'est pas `not_available`. `ecrire_forme_commune()`
  refuse un descripteur qui remplit un niveau sans le déclarer, ou qui
  déclare un niveau **hors du jeu** (pas un type du jeu). Un niveau
  déclaré mais entièrement `not_available` est **admis** : la règle
  existe, la donnée est absente. Le contrôle lit les cellules
  elles-mêmes, vectoriellement. Les types des cibles restent un argument
  **requis** (aucun défaut) à tous les points d'entrée : les omettre est
  un refus bruyant, jamais un passage silencieux. En production ils
  viennent de la référence elle-même (le jeu du graphe, la référence
  vivante de `publish`). Un niveau rempli ne peut pas passer en silence —
  c'est la propriété qu'un défaut ne peut pas avoir. Un producteur qui
  ne calcule pas un niveau du jeu (les zonages avant opt-in) le publie
  `not_available` sans le déclarer — jamais un niveau hérité de
  l'univers des types.
- Une ressource qui ne remplit aucun niveau déclare un objet vide et
  publie `not_available` partout.
- L'ordre canonique des niveaux dans le descripteur est l'ordre des types
  de la Référence (les futurs niveaux ensuite, alphabétiques) : le JSON
  stocké en base (`jsonb`) ne préserve pas l'ordre des clés, la
  canonicalisation rend la forme relue identique à la forme fichier.
- Le champ est servi **verbatim** par l'API v2 (fait de la ressource,
  stocké dans le descripteur publié) — jamais recalculé côté serveur.

Audit des 14 ressources actuelles (#1407) : démographie (7) et stock RP
habitat (4) = `source` en commune, `sum` aux autres niveaux (le graphe
somme les comptes communaux publiés, les ratios restent des ratios de
Composantes) ; DPE habitat (2) et `prix_m2` = `repool` à **tous** les
niveaux, commune comprise (grains `dpe_rows` / `dvf_transactions`) — la
source publie des lignes, pas des figures par territoire. Aucune
ressource actuelle ne déclare `weighted_mean` : le mode existe dans le
vocabulaire, pas encore dans les faits. Les niveaux zonage (#1399)
n'entrent dans la déclaration d'une ressource que si elle les calcule
(les types des cibles couverts par ses lignes d'agregats, appariés sur
le couple (type, code)) : les producteurs existants publient
`not_available` en `aav`/`uu`/`bv` sans les déclarer, valeurs inchangées
ailleurs.

## La Combinaison (#1500)

Un **Indicateur** composable se lit sur un groupe par la **Moyenne poolée**
(une seule loi, l'application) : son descripteur ne déclare aucune
Combinaison. Une ressource **valeur** (non composable) — une médiane, un
compte, un point de courbe — déclare, en fait du chiffre, comment elle se
combine sur une **Cohorte** : le champ `combinaison` est requis sur son
descripteur, sans valeur par défaut.

Vocabulaire fermé — quatre termes, une seule table dans le code
(`COMBINAISONS_VALEUR`, `forme_commune.R`) :

| terme | sens |
|---|---|
| `somme` | somme des valeurs des membres — exacte (comptes, longueurs, montants, adhésions) |
| `minimum` | le plus petit des minima des membres — exact |
| `maximum` | le plus grand des maxima des membres — exact |
| `moyenne_des_valeurs` | moyenne simple des valeurs publiées des membres, chacun comptant une fois — l'approximation déclarée d'une figure non récupérable des membres |

Le champ prend l'une des deux formes :

- **un terme unique** pour toute la ressource : `"combinaison": "somme"` ;
- **une carte clé → terme** couvrant exactement les clés d'**un** axe
  déclaré, pour une ressource qui mêle plusieurs statistiques :
  `"combinaison": {"min": "minimum", "max": "maximum", "decile1":
  "moyenne_des_valeurs", …}` (`aedar_distribution`, axe `statistique`).
  L'axe est celui dont l'ensemble des clés égale celui de la carte ; une
  carte incomplète, avec une clé en trop, ou couvrant les clés de plusieurs
  axes est refusée. La carte est normalisée dans l'ordre des clés de l'axe
  (le JSON stocké en base ne préserve pas l'ordre des clés).

Règles de validation (l'écrivain, `valider_combinaison_forme()`) :

- un descripteur **non composable sans `combinaison`** est refusé ;
- un descripteur **composable avec `combinaison`** est refusé ;
- un **terme inconnu** (terme unique ou valeur d'une carte) est refusé ;
- une **carte par clé** qui ne couvre pas exactement les clés d'un axe
  déclaré est refusée.

La Combinaison est un fait de la ressource, servi **verbatim** par l'API v2
comme les autres champs du descripteur — jamais recalculé ni complété côté
serveur. Repérage des 14 ressources valeur actuelles : onze `somme`
(`bornes_recharge`, `stations_service`, `reseaux`, `offre_cyclable`,
`population`, `effectifs_salaries`, `conso_enaf_annuel`,
`subventions_annuelles`, `subventions_par_domaine`,
`couverture_programmes`, `convention_valant_ort`), deux
`moyenne_des_valeurs` (`prix_m2`, `raccordement_courbe`), et
`aedar_distribution` par clé de `statistique` (`min` → `minimum`, `max` →
`maximum`, déciles et toute autre clé → `moyenne_des_valeurs`). Les 30
descripteurs composables ne changent pas (aucune clé `combinaison`).

## La forme canonique en mémoire : alignée

En mémoire comme au fichier et en base, la forme de travail est **alignée** :
une ligne par combinaison (ordre déclaré), les nombres en matrices
(combinaisons × cibles, dans l'ordre du jeu), les statuts en matrice de mots,
les index de jeux en matrice d'entiers, et le descripteur complet dont les
`sources` sont un tableau (une ligne par version) et les `source_sets` une
liste de vecteurs d'index. La validation (`valider_forme_commune()`) travaille
sur cette forme, vectoriellement sur les cellules délistées — c'est ce qui
rend la taille AEDAR (93 M cellules) tenable. `lire_forme_commune()` rend
cette forme alignée ; `forme_longue()` la déplie en table longue pour les
petits consommateurs et les tests seulement.

L'écrivain accepte trois entrées, une seule validation derrière :

- la **forme alignée directe** (liste canonique ci-dessus, ou tableau à
  colonnes matricielles/listées aux noms français canoniques — les seuls
  acceptés : une colonne par axe, puis `valeurs` (ou `numerateurs` +
  `denominators`), `statuts`, `source_set_indexes`. Les noms anglais sont
  ceux du seul fichier Parquet et ne sont pas acceptés en tableau aligné) —
  le chemin des gros volumes ;
- une **table longue** de convenance producteur (une ligne par cible ×
  combinaison), pivotée une seule fois par tri vectoriel. Sa provenance est
  déclarée vectoriellement : le descripteur d'entrée porte `sources`
  (tableau, une ligne par version) et `source_sets` (liste de vecteurs
  d'index dans `sources`, éventuellement nommée), et chaque ligne nomme son
  jeu dans la colonne `jeu` : un entier (index 1-based dans `source_sets`)
  ou, si `source_sets` est une liste nommée, le nom du jeu. Jamais de
  tableau par cellule. La cible s'identifie par le **couple (type, cible)**
  (#1399) : la colonne `type` la porte ; elle n'est omissible que si
  l'ordre des cibles ne répète aucun code nu entre types — sinon le pivot
  refuse bruyamment la ligne ambiguë.

Ni libellés, ni thèmes, ni direction, ni wording : ce sont des choix de
l'application. Aucun nom de forme de stockage.

## En base v2

`publish` (PR2) remplace la ressource en une transaction sérialisée par un
verrou advisory pris en premier énoncé : il ajoute le préfixe d'axe aux clés
(`typequ:A104`) pour `coordinate text[]`, traduit les mots de statut en
codes `smallint` et les jeux de sources en ids du dictionnaire
(`source_version` + `source_set`/`source_set_member`, jeux identiques
dédupliqués, ids alloués par `max()` des tables sous le verrou). Le schéma
canonique est `pipeline/inst/extdata/v2-schema.sql`.

`lire_ressource_v2(con, resource_id)` est l'unique lecteur de la base
publiée : il rend la forme alignée canonique relue en base (même validation
que le fichier), le descripteur JSON stocké et le `content_hash` — la forme
exacte à comparer au fichier (note §7).

## La référence territoriale

La Référence territoriale vivante voyage dans SA Forme (issue #1358,
ADR-0053 décision 4) : publiée avant toute ressource, elle est l'ordre et
les appartenances auxquels chaque ressource s'aligne. Ce n'est pas
une ressource alignée (aucune coordonnée, aucune Cellule) : même mécanique
de paire, autre contenu. L'écrivain est `ecrire_reference_v2()`, le lecteur
`lire_reference_v2()` (`pipeline/R/reference_v2.R`) ; un producteur ne
l'écrit jamais à la main — il passe par l'adaptateur
`reference_v2_depuis_canonique()`, qui emballe la sortie du producteur
canonique (`reference_territoires()`) sans rien recalculer.

La paire vit sous `data/formes_communes/reference_territoires/`
(gitignorée, même répertoire que les ressources), adressée par le même
hash de contenu (SHA-256 Paquet ‖ descripteur), posée jamais-écraser,
avec son `courant.txt`.

Le Parquet : une ligne par territoire, dans l'ordre produit par
l'adaptateur — canonicalisation par blocs de type (`commune`, `epci`,
`departement`, `region`, `aav`, `uu`, `bv`) puis `territory_id` en
collation C (l'ordre du producteur actuel et de l'export #1353 ; preuve
par comparaison en PR3) — colonnes dans l'ordre :

| colonne | type | sens |
|---|---|---|
| `reference_position` | entier | position 0-based dense — l'ordre d'alignement |
| `territory_type` | chaîne | `commune`, `epci`, `departement`, `region`, `aav`, `uu`, `bv` |
| `territory_id` | chaîne | code communal, SIREN d'EPCI, code de département, `53`, ou code INSEE verbatim du zonage (AAV 3 chiffres, UU 5 caractères, BV code de commune-pôle) — l'identité est le couple (type, id), le même code nu peut exister sous plusieurs types |
| `name` | chaîne | Nom de référence (fait versionné : un renommage est une nouvelle version) |
| `department_id` | chaîne ou `NULL` | département d'appartenance (pour un EPCI : sa pluralité de population) |
| `epci_id` | chaîne ou `NULL` | EPCI de la commune ; `NULL` pour les communes sans EPCI (les îles) et les non-communes |
| `density_class_code` | chaîne ou `NULL` | classe de densité 1–7, obligatoire sur les communes, `NULL` ailleurs |
| `littoral_code` | chaîne ou `NULL` | `C`/`NC`, obligatoire sur les communes, `NULL` ailleurs |
| `aav_id` | chaîne ou `NULL` | code AAV2020 (3 chiffres) ; `NULL` hors attraction des villes, obligatoire sinon, `NULL` sur les non-communes |
| `aav_category_code` | chaîne ou `NULL` | `CATEAAV2020` 11/12/13/20/30 (`30` = hors attraction), obligatoire sur les communes, `NULL` ailleurs |
| `uu_id` | chaîne ou `NULL` | code UU2020 (5 chiffres) ; `NULL` hors unité urbaine, obligatoire sinon, `NULL` sur les non-communes |
| `uu_category_code` | chaîne ou `NULL` | `STATUT_COM_UU` B/C/H/I (`H` = hors unité urbaine), obligatoire sur les communes, `NULL` ailleurs |
| `bv_id` | chaîne ou `NULL` | code BV2022 (code de la commune-pôle, Corse `2A`/`2B` comprise), obligatoire sur les communes, `NULL` ailleurs |
| `bv_category_code` | chaîne ou `NULL` | `TYPE_COMMUNE_BV2022` 00/11/12/20, obligatoire sur les communes, `NULL` ailleurs |
| `ze_id` | chaîne ou `NULL` | code ZE2020 (4 chiffres), obligatoire sur les communes, `NULL` ailleurs |

Les quatre appartenances géographiques (#1397) viennent des bases INSEE de
composition communale au 01/01/2025 épinglées par SHA-256 (AAV2020, UU2020,
BV2022, ZE2020), une base par zonage, propriétaire de son code et de sa
catégorie. L'état hors n'existe que pour l'AAV (code `000` au fichier,
catégorie `30`) et l'UU (code `<DEP>000`, statut `H`) : il se publie en code
`NULL` avec la catégorie hors préservée — jamais l'inverse. BV et ZE sont
des partitions sans état hors : un code absent sur une commune est une
épingle cassée, refusée par le producteur avant publication. Les libellés
de catégories restent côté application.

**Contrat des lignes zonage (`aav`/`uu`/`bv`, #1399).** Une ligne zonage
porte son code INSEE verbatim, le libellé de la feuille zonage de la même
base épinglée (`AAV2020`/`UU2020`/`BV2022`, colonnes `LIBAAV2020` /
`LIBUU2020` / `LIBBV2022`) et `NULL` partout ailleurs : `department_id`
et `epci_id` sont `NULL` (un périmètre statistique n'a pas de parent
administratif — décision propriétaire 2026-12-11), densité, littoral et
les sept appartenances sont `NULL` — y compris la colonne de son propre
zonage : la ligne BV `35238` porte `bv_id = NULL`, son identité est le
couple (`bv`, `35238`). Le code porté par une commune (`aav_id`/`uu_id`/
`bv_id`) désigne la ligne du type de sa colonne, et chaque zonage a au
moins une commune membre (intégrité typée du validateur, pilotée par le
descripteur des zonages). Les codes hors (`000` AAV, `<DEP>000` UU) ne
sont jamais des lignes. La ZE2020 n'a pas de ligne : elle reste
l'appartenance `ze_id` des communes. Périmètre breton : les zonages avec
au moins une commune membre de la référence (≈46 AAV / 206 UU / 135 BV).

Ce sont exactement les colonnes de la table `territory` (v2-schema.sql).
Ni les libellés de densité ni le classement source littoral ne sont portés :
les libellés sont de la présentation liée au code par l'application, le
classement est un détail de la source.

Le descripteur JSON : `format_version` (2), `reference_version`,
`territory_count`, `sets` — chaque Ensemble de cibles : `set_id` et
`members` = **positions de référence** (entiers 0-based, format 2
#1399) dans l'ordre du jeu (l'ordre de la référence restreint au jeu) :
la position désigne la ligne, donc le couple (type, id), sans ambiguïté
quand le même code nu existe sous deux types ;
exactement les huit jeux requis : `tous_territoires`, `communes`, `epci`,
`departements`, `region`, `aav`, `uu`, `bv` — et `sources` : exactement les neuf versions d'entrée
(base INSEE des EPCI, grille de densité, liste littorale DREAL, snapshot
des noms Geo-API, épingle de population RP2023, compositions communales
INSEE AAV2020/UU2020/BV2022/ZE2020 au 01/01/2025), chacune
`{source_id, vintage_id, observation_date, publication_date, license,
attribution, url}` comme pour une ressource. Les sources documentent les faits
dans le sidecar seul ; elles ne vivent pas en base.

La version (`reference_version`, stockée dans `reference_info.version`) est
le SHA-256 hex du flux canonique : en-tête `lusk-reference-v2`, une ligne
`T` par territoire (position, type, id, nom, département, EPCI, densité,
littoral et les sept appartenances géographiques — `NULL` = champ vide),
puis par jeu une ligne `S` et une ligne `M` par
membre (positions dans le jeu et dans la référence) — les jeux sérialisés
dans l'ordre canonique des slugs (`tous_territoires`, `communes`, `epci`,
`departements`, `region`, `aav`, `uu`, `bv`), quel que soit l'ordre déclaré au descripteur —
les positions rendent le flux non ambigu même quand un code nu se répète
entre types (commune `35238` / bv `35238`) —
en UTF-8, TAB comme séparateur, LF partout. Elle ne dépend que des faits : deux constructions
de la même référence donnent la même version, tout changement de fait en
donne une nouvelle. La version v1 `ec2d980c…` du tableau
`territory_reference` n'est jamais réutilisée.

`valider_reference_v2()` est l'unique validation (positions denses, couples
(type, id) uniques, contrat d'appartenance par type avec classifications obligatoires
des communes et contrat zonage ci-dessus, intégrité des appartenances dans le fichier, jeux dans
l'ordre des positions déclarées, exactement les huit jeux et les neuf
sources, version requise et recalculée). La canonicalisation de l'ordre
est l'affaire de l'adaptateur, pas du validateur : celui-ci vérifie des
positions denses 0..n-1 et la cohérence de la version avec le contenu.
Une forme construite à la main dans un autre ordre — positions et jeux
ajustés ensemble, version recalculée par la fonction de production — est
une autre référence autosuffisante : la sécurité d'alignement vient de
l'égalité de version, que la publication contrôle, pas d'un ordre imposé
au fichier. La publication en base est `publish-reference` (même script
que `publish`, une transaction sous le même verrou advisory, schéma déjà
installé exigé) : elle remplace territoires, membres et `reference_info`
en préservant les `target_set_id` par slug, refuse de supprimer un slug
référencé par une ressource publiée, et laisse les ressources intactes —
sur changement de version elles sont périmées (leur `reference_version`
diffère de la vivante) et le reçu imprime leur compte. Le lecteur base
`lire_reference_publiee_v2()` rend territoires, ensembles et version
relus en base — forme du fichier privée des `sources`, qui restent dans
le sidecar seul.

## Publication de la référence et cibles servies (#1399 PR2)

`publish-reference` publie la référence à huit Ensembles et aux lignes
zonage en une transaction : territoires insérés dans l'ordre des
positions (membres en positions, format 2), `target_set` upserté par slug
(ids préservés pour les survivants ; ids frais alloués en `max+1` sous
le verrou pour les nouveaux Ensembles, sans réutiliser dans la même
transaction l'id d'un slug qui vient de disparaître), puis
`reference_info`. Le chemin rapide compare la
version et les comptes vivants (territoires, membres, Ensembles) à ceux
du fichier — comptes dérivés du fichier, les types zonage comptent comme
les autres. **Un niveau qu'aucune ressource ne sert encore est accepté**
(décision propriétaire 2026-12-11) : les Ensembles `aav`/`uu`/`bv`
existent en base avant toute ressource alignée dessus ; une ressource sur
`tous_territoires` porte alors des slots `not_available` à ces niveaux,
sans entrée de dérivation (loi A), jusqu'à ce qu'un producteur les calcule
et les déclare.

Le schéma (`v2-schema.sql`) n'énumère ni les types ni les Ensembles :
`territory_type` est un `text` libre sous `UNIQUE (territory_type,
territory_id)`, `target_set.set_id` un slug libre — la liste fermée vit
uniquement dans `REFERENCE_V2_TYPES` / `REFERENCE_V2_SETS_REQUIS` (le
contrôle sans base de `test-forme-commune.R` refuse tout `CHECK` sur le
type ou le slug et tout `INSERT` de territoires ou d'Ensembles).

L'API v2 sert les huit Ensembles par slug sur `GET /api/v2/targets/{set}`
(jeu inconnu — `ze` compris, qui n'est pas un niveau — en 404
`target_set_not_found`). Chaque membre est servi comme un objet portant
le couple (`territory_type`, `territory_id`) : jamais le code nu comme
clé, ambigu quand un code se répète entre types (commune `22001` / bv
`22001`). Une ligne zonage y porte `department_id`/`epci_id` et toutes
les appartenances à `NULL`, son nom INSEE verbatim (contrat par type
ci-dessus). `catalogue` et `values/{resource}` gardent leurs formes :
les lignes de valeurs sont positionnelles, alignées sur l'ordre du jeu —
les slots zonage `not_available` y sont façonnés comme les autres
(valeur `null`, statut, index de sources verbatim), jamais supprimés ni
remplis par zéro.
