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
  cartésiens des blocs (ex. AEDAR : TYPEQU réels × mesures, plus
  `ensemble` × mesures de synthèse) ;
- `target_set` — l'Ensemble de cibles (identifiant du jeu) ;
- `sources` — les versions de sources utilisées :
  `[{source_id, vintage_id, observation_date, publication_date, license,
  attribution}]` ; `observation_date` peut être absent (`null`) ;
- `source_sets` — la provenance est un **ensemble** de versions par cellule
  (un numérateur et un dénominateur peuvent venir de deux sources) : chaque
  entrée est la liste triée des index dans `sources` d'un jeu utilisé ;
- `reference_version` — la version de la Référence territoriale vivante sur
  laquelle les listes sont alignées.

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
  tableau par cellule.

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
