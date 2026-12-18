# Ajouter une source, une ressource ou un indicateur (v2)

Guide court pour ajouter un fait publié en v2 sans redécouvrir le chemin (ADR-0053). Les contrats
font foi et ne sont pas recopiés ici : [ADR-0053](adr/0053-publication-rebuild-components-computed-in-the-app.md),
[ADR-0054](adr/0054-derivation-declaration-par-niveau.md),
[ADR-0047](adr/0047-source-pins-and-derived-vintage.md),
[ADR-0048](adr/0048-unified-source-provenance.md),
[forme-commune.md](../pipeline/inst/extdata/forme-commune.md) (le contrat du fichier publié),
`CONTEXT.md` (le vocabulaire) et [AGENTS.md](../AGENTS.md) (« Publication rebuild », « Load-order
rule », « derive facts from contracts »). Le code v1 est une question, jamais une contrainte.

État au 2026-12-18 : **46 ressources et la Référence territoriale vivante sont publiées** dans
`lusk_v2` sur la Pi (`publish` y passe par `pipeline/scripts/publication_v2.R`, l'étape live est du
propriétaire) ; l'application lit v2 seulement.

## Les étapes

1. **Décider.** Trancher la nature du changement (nouvelle source, nouvelle ressource tirée d'une
   source existante, ou nouvelle figure/coupe d'une ressource existante), le type — **composable**
   (Composantes numérateur/dénominateur, la valeur est leur ratio) ou **valeur** —, les niveaux
   remplis et, pour chacun, sa dérivation (`source` / `sum` / `weighted_mean` / `repool`, fermé par
   `MODES_DERIVATION`, `pipeline/R/forme_commune.R`). Une ressource **valeur** déclare en plus sa
   **Combinaison** (`somme` / `minimum` / `maximum` / `moyenne_des_valeurs`, ou carte clé → terme
   sur un axe ; fermée par `COMBINAISONS_VALEUR`) : c'est un fait du descripteur, requis sans défaut
   et refusé sur une composable. Libellé, direction, thème et section sont de l'application.
   - Fichier à toucher : le descripteur que le builder produira (schéma dans
     [forme-commune.md](../pipeline/inst/extdata/forme-commune.md)).
   - Test qui attrape une erreur : `pipeline/tests/testthat/test-forme-commune.R` (validation du
     descripteur : dérivation, Combinaison, unité, attributions).

2. **Source.** Une ligne dans un fragment `MANIFEST_*` (`pipeline/R/sources_<famille>.R`, ex.
   `MANIFEST_BORNES` dans `pipeline/R/sources_mobilite.R`), lié dans `sources_registre()`
   (`pipeline/R/sources_registre.R`), et sa base de vintage déclarée dans `VINTAGE_BASIS_PAR_ID`
   (`pipeline/R/source_basis.R`) : vocabulaire fermé `declaree` / `contenu_date` /
   `contenu_timestamp` / `telechargement` (ADR-0048). La date d'observation n'est **jamais
   inventée** (ni « aujourd'hui », ni un en-tête HTTP). L'attribution approuvée et la page publique
   `https://` vont dans l'unique CSV `pipeline/inst/extdata/sources_attributions.csv`, lu par
   `sources_attributions()` (`pipeline/R/sources_attributions.R`) et par la production des cartes
   (`pipeline/maps/production/source_attributions.py`) ; l'écrivain de la Forme refuse une
   attribution vide ou une URL non `https://`, et la table refuse un id absent. Les octets se
   verrouillent ensuite : depuis `pipeline/`, `Rscript scripts/relock-sources.R <run-dir> [source_id...]`
   réécrit `pipeline/sources.lock.json` (commité avec les vintages dérivés).
   - Fichiers à toucher : `pipeline/R/sources_<famille>.R`, `pipeline/R/sources_registre.R`,
     `pipeline/R/source_basis.R`, `pipeline/inst/extdata/sources_attributions.csv`,
     `pipeline/sources.lock.json` (via relock).
   - Tests qui attrapent une erreur : `test-sources-registre.R` (contrat du registre),
     `test-source-basis.R` (chaque id de chaque `MANIFEST_*` résout vers une base valide),
     `test-source-lock.R`, `test-sources-attributions.R` (couverture du registre, attribution non
     vide, URL `https://`).

3. **Table brute (brut).** Un builder `construire_brut_<...>()` reçoit ses chemins résolus et ses
   pins du graphe : les faits `fichier_<id>` / `pin_<id>` que `faits_registre_brut()`
   (`pipeline/R/faits_registre_brut.R`) fige en littéraux et que `arguments_faits_brut()` transmet
   selon ses formels. Il ne lit rien d'autre : ni chemin en dur, ni réseau, ni `sources_registre()`
   dans son corps. Déclarer l'agrégat couche 1 dans `registre_agregats()`
   (`pipeline/R/ressources_registre.R`) : `slug`, `nom`, `brut`, `agregateur`, `vintages`,
   `entrees`, `sources`, `sources_brut`, `extractions_brut`, `brut_builder`, `vintages_builder`.
   - Fichiers à toucher : le fichier de la famille (`pipeline/R/<famille>.R`, ex.
     `pipeline/R/bornes_recharge.R`) et `registre_agregats()`.
   - Tests qui attrapent une erreur : `test-brut-faits-registre.R` (un brut n'atteint que les faits
     passés en arguments), `test-ressources-registre.R` (contrat du registre des agrégats),
     `test-network-provenance.R` (toute lecture réseau est couverte par un digest).

4. **Ressource.** Un builder `ressource_<id>(agregats, jeu_reference, vintages)` rend
   `list(cellules, descripteur)` ; l'écriture passe par le seul écrivain `ecrire_forme_commune()`
   (`pipeline/R/forme_commune.R`), appelé par la cible `forme_<id>` que le graphe génère. Le
   descripteur ne porte que des faits : `descripteur_ressource()`
   (`pipeline/R/ressources_commun.R`) l'assemble ; la provenance vient de `sources_depuis_vintages()`,
   les cellules de `cellules_part()` / `bloc_valeur()` avec `statut_part()` / `statut_valeur()`, la
   dérivation de `derivation_somme_communes()`, `derivation_repool()`, `derivation_source()` sur
   `niveaux_calcules_agregats()`. L'unité doit figurer dans la liste fermée
   `app/src/contenu/unites-v2.json` : l'échelle vit dans le texte de l'unité, jamais dans un champ
   séparé (`%` est stocké en fraction, échelle 100). Ni libellé, ni direction, ni thème.
   - Fichiers à toucher : `pipeline/R/ressources_<famille>.R` (builder) ; un helper seulement s'il
     est réellement partagé, dans `pipeline/R/ressources_commun.R`.
   - Tests qui attrapent une erreur : `test-forme-commune.R` (contrat d'écriture : complétude de la
     dérivation — loi A —, Combinaison, attribution/URL) et le test petite fixture de la famille
     (ex. `test-ressources-ravitaillement-v2.R`).

5. **Câblage.** Une entrée par ressource dans `registre_ressources()`
   (`pipeline/R/ressources_registre.R`) : `id`, `builder` (le symbole `ressource_<id>`), `agregat`,
   `vintages`. Rien n'est ajouté à la main dans `pipeline/_targets.R` au-delà de ce que les registres
   génèrent (`grappe_couche1`, `grappe_formes`, `grappe_verrous` produisent `forme_<id>` et
   `verif_<slug>`). Règle de load-order : le code de premier niveau de `pipeline/R` ne définit que
   des fonctions et des constantes littérales autonomes ; tout objet dérivé d'un autre fichier est
   calculé à l'appel.
   - Fichier à toucher : `pipeline/R/ressources_registre.R`.
   - Tests qui attrapent une erreur : `test-ressources-registre.R` (exact-cover des ids, builders
     existants, une cible `forme_<id>` par entrée), `test-targets-graphe-complet.R`,
     `test-ordre-chargement.R`.

6. **Preuve.** Le test de la ressource sur petite fixture va dans la suite par défaut
   (`pipeline/tests/testthat/test-ressources-<famille>-v2.R`). Le verrou de données réelles
   `verif_<slug>` se déclare dans `registre_verrous()` (`pipeline/R/verrous_registre.R`) avec son
   vérifieur `verifier_*_reel` (`pipeline/R/verification_donnees_reelles.R`) : il recalcule depuis
   les fichiers bruts du cache. Le round trip tier-2 vit dans
   `pipeline/tests/testthat/test-publication-v2-db.R` — opt-in, `LUSK_V2_TEST_DB=1`, base locale
   `lusk_it_v2` sur le PC du propriétaire, jamais la Pi. Commandes depuis `pipeline/` : une itération
   filtrée `Rscript -e "testthat::test_local(filter = '<motif>', stop_on_failure = TRUE)"` ; avant
   de rendre la main, la suite par défaut complète et son budget :
   `Rscript scripts/verify-r-suite-budget.R --csv-prefix=<chemin-hors-dépôt>/r-serial` (en worktree,
   `RENV_PATHS_LIBRARY` comme décrit dans AGENTS.md).
   - Fichiers à toucher : `pipeline/tests/testthat/test-ressources-<famille>-v2.R`,
     `pipeline/R/verrous_registre.R`, `pipeline/R/verification_donnees_reelles.R`,
     `pipeline/tests/testthat/test-publication-v2-db.R`.
   - Tests qui attrapent une erreur : `test-verrous-registre.R` (contrat symétrique du registre des
     verrous), `test-ordre-chargement.R`, `test-publication-v2-db.R` (tier-2 opt-in).

7. **Publier.** D'abord en local, puis en live par le propriétaire : depuis `pipeline/`,
   `Rscript scripts/publication_v2.R publish <resource_id>` (options `--hash=<sha256>`,
   `--dry-run` ; `publish-reference` pour la référence, `install-schema` une fois). `publish` refuse
   **avant toute connexion** une unité absente de la liste fermée ou un libellé manquant
   (`lire_descripteur_forme_v2()`, `pipeline/R/publication_v2.R`). Une transaction sous le verrou
   advisory remplace la ressource : elle corrige la licence et l'attribution d'une édition déjà
   publiée, et refuse bruyamment des dates d'observation/publication différentes (#1523). L'API v2
   (`api/v2_main.py`) sert la ressource sans changement de code sur ses trois `GET` :
   `/api/v2/catalogue`, `/api/v2/targets/{set}`, `/api/v2/values/{resource}` (empreinte `version=`,
   `409 version_perimee` sur une empreinte périmée).
   - Fichiers à toucher : aucun côté code si le descripteur est valide ; côté app, l'entrée de
     libellé (étape 8) est à poser avant `publish`.
   - Tests qui attrapent une erreur : `test-unites-v2.R` et `test-libelles-v2.R` (gardes avant toute
     connexion), `api/tests/test_v2_routes.py` (contrat des routes).

8. **App.** Ce que l'app attend comme contenu : le libellé de la ressource, de ses axes et de ses
   clés dans `app/src/contenu/libelles-v2.json` (lu par `app/src/contenu/libellesV2.ts` ; un agent
   rédige, le propriétaire approuve), et une unité déjà présente dans
   `app/src/contenu/unites-v2.json` (`echelleUnite()` dans `app/src/comparaison/loi.ts` est le seul
   lecteur d'échelle). Tout le reste est gratuit : le catalogue, l'unique acquisition de Cellules
   (`app/src/cellules/acquisition.ts`, `acquireCelluleRefs()`), la couche de données
   (`app/src/donnees/couche.ts` : URL empreintées `version=`, session épinglée à la référence), la
   loi unique (`app/src/comparaison/loi.ts`, `app/src/comparaison/comparaisonCohorte.ts` : Moyenne
   poolée sinon Moyenne des valeurs, rangs ; un niveau officiel lit sa valeur publiée), et l'Atelier,
   la carte et les cahiers qui lisent toute ressource du catalogue. La page Sources est construite
   depuis le catalogue (`app/src/views/SourcesView.vue`, `sourcesDuCatalogue()` dans
   `app/src/contenu/sourcesCatalogue.ts`).
   - Fichiers à toucher : `app/src/contenu/libelles-v2.json`, et `app/src/contenu/unites-v2.json`
     seulement si une unité nouvelle est vraiment nécessaire (décision propriétaire, liste fermée).
   - Tests qui attrapent une erreur : `app/src/__tests__/libelles-v2.spec.ts` (les 46 ressources et
     un libellé non vide pour chacune, chaque axe, chaque clé),
     `app/src/__tests__/loi-v2.spec.ts` (échelle d'unité, Combinaison),
     `app/src/__tests__/cellules-acquisition.spec.ts`,
     `app/src/__tests__/sources-view.spec.ts` ; côté R, `test-libelles-v2.R` et `test-unites-v2.R`.

## Exemple travaillé : `bornes_recharge_1000` (ravitaillement)

Taux composable (bornes IRVE ÷ population RP 2023), unité `bornes / 1 000 hab`, dérivation `repool`
sur le grain `irve_stations` à tous les niveaux, sources `bornes-recharges` + `serie_historique`.
Fichiers réellement touchés (vérifiés sur les commits cités) :

| Rôle | Fichier (PR, commit) |
|---|---|
| Builder `ressource_bornes_recharge_1000()` | `pipeline/R/ressources_ravitaillement.R` (PR #1475, `8057bfd6`) |
| Test petite fixture de la ressource | `pipeline/tests/testthat/test-ressources-ravitaillement-v2.R` (PR #1475) |
| Câblage registre et verrou de la famille | `pipeline/R/ressources_registre.R`, `pipeline/R/verrous_registre.R` (PR #1480, `c5a38841`) ; tests `test-ressources-registre.R`, `test-targets-graphe-complet.R`, `test-verrous-registre.R` (PR #1480) |
| Libellé app (« Bornes de recharge pour 1 000 hab. ») | `app/src/contenu/libelles-v2.json` (PR #1510 / #1502) |
| Unité de l'app (déjà sur la liste fermée) | `app/src/contenu/unites-v2.json` (table de la PR #1511 / #1503) |
| Attribution et page publique | `pipeline/inst/extdata/sources_attributions.csv` (ligne `bornes-recharges`, « Etalab » : entrée de la PR #1518 / #1514, CSV unifié par la PR #1558 / #1555) |

(La PR #1475 a porté les 16 ressources mobilité non-AEDAR du même lot ; la table ne liste que ce
qui concerne `bornes_recharge_1000`.)

## Écarts ouverts (à énoncer, pas à contourner)

- **Déciles AEDAR — lecture et design de figure** (#1484, ouvert) : la Combinaison `moyenne_des_valeurs`
  est déclarée par clé de `statistique` (propriété de la ressource, faite) ; comment une « moyenne
  des déciles membres » se lit, se libelle et se figure est parqué sous #1484.
- **Page Sources — enrichissement** (#1560, ouvert) : quelles informations lecteur reviennent
  au-delà du catalogue (éditeur, définition, méthodologie…).
- **Cartes — portage QGIS 4** (#1563, ouvert) : la production cartographique sur le PC du
  propriétaire n'a que QGIS 4.2.3 ; ne bloque pas une ressource, mais concerne une source qui
  alimente une légende de carte (l'attribution est déjà la table partagée).
