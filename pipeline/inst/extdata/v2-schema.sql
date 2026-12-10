-- lusk_v2 : schéma de la publication reconstruite (ADR-0053, #1356).
-- Ce fichier est la forme canonique du schéma ; il est appliqué par
-- l'installateur de `publish` (PR2) et n'est appliqué nulle part dans PR1.
--
-- Une ligne par (resource, combinaison de coordonnées, Ensemble de cibles).
-- Les listes (valeurs ou Composantes, statuts, source-set ids) sont alignées
-- sur l'ordre propre du jeu de cibles : l'ordre de la Référence territoriale
-- vivante restreint aux membres du jeu (position 0 dans le jeu = premier
-- élément du tableau). Aucun rang ni comparaison précalculée : ils sont
-- calculés par l'application (loi unique).
--
-- coordinate text[] : les clés portent le nom de leur axe, dans l'ordre des
-- axes déclarés par le descripteur de la ressource — par exemple
-- {typequ:A104,measure:count_5_car_max}, ou {} pour une ressource sans axe.
-- Le préfixe est ajouté par `publish` au moment de l'insertion ; le fichier
-- Forme commune ne connaît que la clé nue (le nom de la colonne Parquet est
-- l'axe). Un filtre de coordonnées est alors une
-- containment exacte, sans post-filtre.

CREATE TABLE reference_info (
  id      smallint PRIMARY KEY CHECK (id = 1),
  version text NOT NULL
);

CREATE TABLE territory (
  reference_position int NOT NULL PRIMARY KEY,
  territory_type     text NOT NULL,
  territory_id       text NOT NULL,
  name               text NOT NULL,
  department_id      text,
  epci_id            text,
  density_class_code text,
  littoral_code      text,
  aav_id             text,
  aav_category_code  text,
  uu_id              text,
  uu_category_code   text,
  bv_id              text,
  bv_category_code   text,
  ze_id              text,
  UNIQUE (territory_type, territory_id)
);

-- Le vocabulaire fermé du Statut de Cellule, en mots comme les sert l'API ;
-- la base stocke les codes. Les graines ci-dessous sont les cinq mots de
-- l'app (CELLULE_STATUSES, app/src/payload/celluleStatus.ts), dans le même
-- ordre que la constante R STATUTS_DE_CELLULE — les tests no-DB des deux
-- côtés gardent les trois copies identiques.
CREATE TABLE cellule_status (
  code  smallint PRIMARY KEY,
  label text NOT NULL UNIQUE
);

INSERT INTO cellule_status (code, label) VALUES
  (1, 'measured'),
  (2, 'suppressed'),
  (3, 'not_available'),
  (4, 'unsupported'),
  (5, 'not_published');

-- Provenance par cellule : un ENSEMBLE de versions de sources (un numérateur
-- et un dénominateur peuvent venir de deux sources). Le dictionnaire est par
-- version de source : {source, vintage, date d'observation} + faits de
-- publication ; plusieurs versions par source (OCS GE M1/M2) sont plusieurs
-- lignes. Un jeu est identifié par sa liste de membres : `publish`
-- déduplique les jeux identiques. Les tableaux alignés de `cell` portent
-- l'id du jeu utilisé par chaque cellule.
CREATE TABLE source_version (
  source_version_id smallint PRIMARY KEY,
  source_id         text NOT NULL,
  vintage_id        text NOT NULL,
  observation_date  date,
  publication_date  date,
  license           text,
  attribution       text,
  UNIQUE (source_id, vintage_id)
);

CREATE TABLE source_set (
  source_set_id smallint PRIMARY KEY
);

CREATE TABLE source_set_member (
  source_set_id     smallint NOT NULL REFERENCES source_set,
  source_version_id smallint NOT NULL REFERENCES source_version,
  PRIMARY KEY (source_set_id, source_version_id)
);

CREATE TABLE target_set (
  target_set_id smallint PRIMARY KEY,
  set_id        text NOT NULL UNIQUE
);

CREATE TABLE target_set_member (
  target_set_id      smallint NOT NULL REFERENCES target_set,
  set_position       int NOT NULL,
  reference_position int NOT NULL REFERENCES territory (reference_position),
  PRIMARY KEY (target_set_id, set_position),
  UNIQUE (target_set_id, reference_position)
);

-- Une ligne vivante par ressource publiée : descripteur (faits seuls),
-- hash de contenu du fichier Forme commune, version de référence alignée.
CREATE TABLE resource (
  resource_id       text PRIMARY KEY,
  target_set_id     smallint NOT NULL REFERENCES target_set,
  descriptor        jsonb NOT NULL,
  content_hash      text NOT NULL,
  reference_version text NOT NULL,
  row_count         bigint NOT NULL,
  element_count     bigint NOT NULL,
  published_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cell (
  resource_id    text NOT NULL REFERENCES resource,
  target_set_id  smallint NOT NULL REFERENCES target_set,
  coordinate     text[] NOT NULL,
  values         float8[],
  numerators     float8[],
  denominators   float8[],
  statuses       smallint[] NOT NULL,
  source_set_ids smallint[] NOT NULL,
  PRIMARY KEY (resource_id, target_set_id, coordinate),
  -- Exactement une forme : values seul, ou les deux Composantes.
  CHECK ((values IS NOT NULL AND numerators IS NULL AND denominators IS NULL)
      OR (values IS NULL AND numerators IS NOT NULL AND denominators IS NOT NULL)),
  CHECK (statuses <@ ARRAY[1,2,3,4,5]::smallint[]),
  CHECK (cardinality(statuses) = cardinality(source_set_ids)),
  CHECK (values IS NULL OR cardinality(values) = cardinality(statuses)),
  CHECK (numerators IS NULL OR cardinality(numerators) = cardinality(statuses)),
  CHECK (denominators IS NULL OR cardinality(denominators) = cardinality(statuses)),
  CHECK (cardinality(statuses) >= 1)
);

CREATE INDEX cell_coordinate_gin ON cell USING gin (coordinate);
