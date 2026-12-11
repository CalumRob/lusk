# ressources_demographie -------------------------------------------------------
# Les définitions de ressources v2 du producteur Démographie (#1359 PR1,
# ADR-0053) : la couche 2 du modèle en deux couches (#1356 Q8 révisé), sur
# le modèle de ressources_habitat.R. La couche 1 (sources -> intermédiaire
# territorial) reste dans theme_demographie.R (`build_territoires` = le
# futur target `agregats_demographie`, PR2) ; cette couche compose ces
# intermédiaires en Cellules de Forme commune — ni recalcul, ni seconde
# copie d'un fait : chaque builder tranche l'intermédiaire déjà calculé.
# Une définition par ressource, nommée par son resource_id, appelée par
# symbole depuis le graphe (PR2) ; l'écriture du fichier est l'écrivain
# unique `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée
# ici. Le producteur ne calcule aucune comparaison : ni rang, ni part
# publiée, ni classification — les Composantes (ou la valeur) et le Statut
# de Cellule seuls. Le descripteur ne porte que des faits (unité, axes et
# clés, combinaisons valides, jeux de sources fidèles, vintages) : ni
# libellé, ni direction, ni thème.
#
# Contrat d'entrée, uniforme pour les sept builders (même forme que
# l'habitat) :
#   agregats      : sortie de build_territoires(brut_demographie) — une
#                   ligne par territoire, réindexée ici sur l'ordre du jeu.
#   jeu_reference : list(ordre_cibles, reference_version) — lu dans le
#                   fichier de référence publié par lire_reference_v2_jeu()
#                   (PR2) ; c'est lui, et lui seul, qui fixe l'alignement.
#   vintages      : la table des vintages du thème (target
#                   vintages_table_demographie au graphe) — la provenance
#                   du descripteur s'y projette via le helper partagé
#                   (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE
# de l'écrivain (cible, axes, numerateur+denominateur ou valeur, statut,
# jeu), dense sur tout le jeu : une cible absente des agregats porte des
# Cellules not_available sans nombres, jamais supprimée ni fabriquée à 0.
#
# Décisions owner (#1359, commentaire 2026-12-10 — elles priment sur la
# note de design là où elles diffèrent) : 7 ressources sur
# `tous_territoires` (les 4 indicateurs v1 — `evolution_1968` renommé
# `evolution_population` —, les 2 taux des anciennes Histoires, et
# `population` en valeur par millésime) ; numérateurs différence assumés
# (négatifs permis, Q1) ; fenêtres en coordonnée `periode`, clés et durée
# dérivées des constantes épinglées du pivot de theme_demographie.R (Q2) ;
# dénominateur de `structure_age` = la somme de ses 14 cellules, source
# unique {age_detail} (Q7) ; aucun seuil de suppression dans le thème :
# dénominateur nul ou entrée manquante => not_available, numérateur nul
# => measured (Q6).

# Les sept ressources du thème, dans l'ordre des décisions (#1359) — le
# registre que le graphe (PR2) boucle pour générer les cibles finales
# forme_<resource_id>.
RESSOURCES_DEMOGRAPHIE <- c("densite", "structure_age",
                            "evolution_population", "taille_menages",
                            "taux_solde_naturel", "taux_solde_migratoire",
                            "population")

# --- Statuts ------------------------------------------------------------------
# Démographie n'a AUCUN seuil de suppression : les parts passent toutes
# par le mapping partagé statut_part (ressources_commun.R) — mesuré ssi
# numérateur et dénominateur finis et dénominateur > 0, numérateur nul ou
# négatif compris ; sinon not_available sans nombres (Q6).

# Ressource valeur (`population`) : mesuré ssi la valeur est finie —
# une population nulle est un fait, pas une absence.
statut_valeur_demographie <- function(valeur) {
  valeur <- as.numeric(valeur)
  mesure <- is.finite(valeur)
  list(
    valeur = ifelse(mesure, valeur, NA_real_),
    statut = ifelse(mesure, "measured", "not_available")
  )
}

# Le dénominateur commun des deux taux : durée (fenêtre épinglée du pivot)
# x population moyenne ((POP préc. + POP cour.) / 2, convention INSEE).
# Un seul helper pour les deux builders — ils ne peuvent pas diverger.
denominateur_taux_demographie <- function(population_precedente, population) {
  DUREE_TRAJECTOIRE *
    (as.numeric(population_precedente) + as.numeric(population)) / 2
}

# --- Assemblage du long ---------------------------------------------------------

# Le long d'une ressource composable sans axe ou à un axe à clé unique :
# une ligne par cible dans l'ordre du jeu. Numérateur et dénominateur
# arrivent déjà alignés sur les lignes réindexées du jeu.
cellules_part_demographie <- function(jeu_reference, numerateur, denominateur,
                                      axe = NULL, cle = NULL) {
  st <- statut_part(numerateur, denominateur)
  bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                     type = jeu_reference$types_cibles,
                     stringsAsFactors = FALSE)
  if (!is.null(axe)) bloc[[axe]] <- cle
  bloc$numerateur <- st$numerateur
  bloc$denominateur <- st$denominateur
  bloc$statut <- st$statut
  bloc$jeu <- 1L
  bloc
}

# Les descripteurs démographie s'assemblent par l'assembleur partagé
# descripteur_ressource (ressources_commun.R) : un jeu de sources unique
# (list(1L)) — le jeu fidèle de CHAQUE cellule, mesurée ou vide
# (numérateur et dénominateur puisent dans le même ensemble).
# Dérivation auditée (#1407) : agreger_territoires_demographie somme les
# comptes communaux par niveau (commune = ligne source, EPCI/département/
# région = somme des communes) et chaque builder ne fait que trancher des
# Composantes de ces comptes — les sept ressources déclarent donc
# derivation_somme_communes(), le helper partagé. Aucune part n'est
# sommée en ratios : taux et parts sont des ratios de Composantes dont
# numérateur et dénominateur sont eux-mêmes des sommes de communes.

# --- Les ressources -------------------------------------------------------------

# densite : population du millésime courant / superficie (km²), les deux
# Composantes brutes de l'intermédiaire.
ressource_densite <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("population", "superficie_km2"), "densite")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_demographie(
      jeu_reference, lignes$population, lignes$superficie_km2),
    descripteur = descripteur_ressource(
      "densite", "hab/km²", TRUE, list(), jeu_reference,
      sources_depuis_vintages("serie_historique", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# structure_age : parts des 7 tranches x 2 sexes, chaque cellule sur la
# somme des 14 cellules du territoire (Q7 : la pyramide est interne à la
# source PRINC, un seul jeu de sources {age_detail}). Une cellule NA rend
# le dénominateur NA — la pyramide entière est alors not_available : un
# dénominateur manquant ne se devine pas cellule par cellule.
ressource_structure_age <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, COLS_STRUCTURE_AGE_SEXE, "structure_age")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  cles <- sub("^age_", "", COLS_STRUCTURE_AGE)
  denominateur <- rowSums(lignes[, COLS_STRUCTURE_AGE_SEXE, drop = FALSE])
  blocs <- list()
  b <- 0L
  for (i in seq_along(cles)) {
    for (sexe in SEXES_STRUCTURE_AGE) {
      b <- b + 1L
      st <- statut_part(
        lignes[[paste0(COLS_STRUCTURE_AGE[i], "_", sexe)]], denominateur)
      bloc <- data.frame(cible = ordre,
                         type = jeu_reference$types_cibles,
                         stringsAsFactors = FALSE)
      bloc$tranche <- cles[i]
      bloc$sexe <- sexe
      bloc$numerateur <- st$numerateur
      bloc$denominateur <- st$denominateur
      bloc$statut <- st$statut
      bloc$jeu <- 1L
      blocs[[b]] <- bloc
    }
  }
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "structure_age", "%", TRUE,
      list(list(name = "tranche", keys = cles),
           list(name = "sexe", keys = SEXES_STRUCTURE_AGE)),
      jeu_reference,
      sources_depuis_vintages("age_detail", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# evolution_population : (POP courant - POP du premier millésime épinglé)
# sur POP du premier millésime — la différence est le numérateur, négatif
# pour un territoire en déclin, mesuré comme les autres.
ressource_evolution_population <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("population", COL_POP_DEBUT),
                    "evolution_population")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_demographie(
      jeu_reference,
      as.numeric(lignes$population) - as.numeric(lignes[[COL_POP_DEBUT]]),
      lignes[[COL_POP_DEBUT]],
      axe = "periode", cle = CLE_PERIODE_EVOLUTION_LONGUE),
    descripteur = descripteur_ressource(
      "evolution_population", "%", TRUE,
      list(list(name = "periode", keys = CLE_PERIODE_EVOLUTION_LONGUE)),
      jeu_reference,
      sources_depuis_vintages("serie_historique", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# taille_menages : population des ménages / nombre de ménages (définition
# INSEE — les collectivités sont exclues, comme en v1).
ressource_taille_menages <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("population_menages", "menages"),
                    "taille_menages")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_demographie(
      jeu_reference, lignes$population_menages, lignes$menages),
    descripteur = descripteur_ressource(
      "taille_menages", "pers./ménage", TRUE, list(), jeu_reference,
      sources_depuis_vintages("menages", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# taux_solde_naturel : (naissances - décès cumulés de la fenêtre) sur
# durée x population moyenne — l'ancien fait d'Histoire (ADR-0011),
# sans sa classification par quadrant (lecture d'app).
ressource_taux_solde_naturel <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("population", "population_precedente",
                      "naissances", "deces"),
                    "taux_solde_naturel")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_demographie(
      jeu_reference,
      as.numeric(lignes$naissances) - as.numeric(lignes$deces),
      denominateur_taux_demographie(lignes$population_precedente,
                                    lignes$population),
      axe = "periode", cle = CLE_PERIODE_TRAJECTOIRE),
    descripteur = descripteur_ressource(
      "taux_solde_naturel", "‰/an", TRUE,
      list(list(name = "periode", keys = CLE_PERIODE_TRAJECTOIRE)),
      jeu_reference,
      sources_depuis_vintages("serie_historique", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# taux_solde_migratoire : le résidu — variation totale de population sur
# la fenêtre moins le solde naturel — sur le même dénominateur que le
# taux naturel (helper unique ci-dessus).
ressource_taux_solde_migratoire <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("population", "population_precedente",
                      "naissances", "deces"),
                    "taux_solde_migratoire")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  solde_naturel <- as.numeric(lignes$naissances) - as.numeric(lignes$deces)
  list(
    cellules = cellules_part_demographie(
      jeu_reference,
      (as.numeric(lignes$population) -
         as.numeric(lignes$population_precedente)) - solde_naturel,
      denominateur_taux_demographie(lignes$population_precedente,
                                    lignes$population),
      axe = "periode", cle = CLE_PERIODE_TRAJECTOIRE),
    descripteur = descripteur_ressource(
      "taux_solde_migratoire", "‰/an", TRUE,
      list(list(name = "periode", keys = CLE_PERIODE_TRAJECTOIRE)),
      jeu_reference,
      sources_depuis_vintages("serie_historique", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# --- La ressource population (valeur) -------------------------------------------
# Les colonnes POP des agregats par millésime : les trois épinglées du
# contrat (dont les noms historiques `population` et
# `population_precedente`) + toute colonne population_<année> que le
# pivot générique a conservée du fichier épinglé — la liste réelle des
# millésimes se lit donc dans les colonnes, jamais supposée. Une année
# portée par deux colonnes est un refus bruyant.
colonnes_population_par_annee <- function(agregats) {
  epinglees <- stats::setNames(
    c(COL_POP_DEBUT, "population_precedente", "population"),
    c(as.character(ANNEE_POP_DEBUT), as.character(ANNEE_POP_PRECEDENTE),
      as.character(ANNEE_POP_COURANTE)))
  extras <- setdiff(grep("^population_[0-9]{4}$", names(agregats),
                         value = TRUE),
                    COL_POP_DEBUT)
  annees_extra <- sub("^population_", "", extras)
  doublons <- intersect(annees_extra, names(epinglees))
  if (length(doublons)) {
    fail_ressource_v2("population : année(s) portée(s) par deux colonnes ",
                      "des agregats : ", paste(doublons, collapse = ", "))
  }
  mapping <- c(epinglees, stats::setNames(extras, annees_extra))
  mapping[order(as.integer(names(mapping)))]
}

# population : la population municipale de chaque millésime présent,
# publiée comme valeur seule (un compte n'a pas de dénominateur à pooler ;
# la loi de comparaison lit les niveaux publiés — règle #1366).
ressource_population <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats,
                    c("population", COL_POP_DEBUT,
                      "population_precedente"),
                    "population")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  mapping <- colonnes_population_par_annee(agregats)
  blocs <- Map(function(cle, colonne) {
    st <- statut_valeur_demographie(lignes[[colonne]])
    bloc <- data.frame(cible = ordre,
                       type = jeu_reference$types_cibles,
                       stringsAsFactors = FALSE)
    bloc$annee <- cle
    bloc$valeur <- st$valeur
    bloc$statut <- st$statut
    bloc$jeu <- 1L
    bloc
  }, names(mapping), unname(mapping))
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "population", "hab.", FALSE,
      list(list(name = "annee", keys = names(mapping))),
      jeu_reference,
      sources_depuis_vintages("serie_historique", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
