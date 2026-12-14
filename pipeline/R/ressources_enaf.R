# ressources_enaf -----------------------------------------------------------------
# Les définitions de ressources v2 de la consommation d'ENAF (issue #1424
# S7 P5 — ex-ressources_milieux.R scindé par contenu, #1362 PR1,
# ADR-0053/ADR-0054) : `conso_enaf_annuel` (valeur ha par année) et
# `part_surface_consoenaf` (composable %, le scalaire de classement de la
# série annuelle, ADR-0014). Chaque builder lit UN agrégat —
# `agregats_enaf` (agregats_enaf.R) — et SA table des vintages
# (`vintages_table_enaf`) ; l'écriture est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici.
# Contrat d'entrée uniforme (même forme que les autres producteurs) :
# agregats (sortie de construire_agregats_enaf), jeu_reference (le jeu lu
# dans le fichier de référence publié), vintages (la table des vintages du
# bloc). Sortie : list(cellules, descripteur).
# La ressource artificialisation vit dans ressources_artificialisation.R ;
# elle partage l'assembleur de long `cellules_part_artificialisation`
# (une seule implémentation, logée là-bas — précédent bloc_valeur_programmes).

# La conversion m² -> ha de CETTE couche (finding M11) : `surfcom2025`
# voyage en m² depuis le fichier Cerema (jamais convertie au reshape — un
# décor du référentiel), les consommations en ha. Le dénominateur de
# `part_surface_consoenaf` convertit donc ICI, par cette seule constante
# nommée, épinglée par les tests — jamais un 10000 recopié en dur dans
# deux builders. (L'autre conversion, m² -> ha des consommations au
# reshape CONSOENAF, vit dans normaliser_consoenaf et n'a pas à converger
# ici : deux opérations distinctes, deux constantes nommées chacune.)
M2_PAR_HA_ENAF <- 10000

# Les colonnes annuelles de consommation présentes dans les agregats :
# les totaux annuels naf{AA}art{AA+1} (la détection UNIQUE de
# conso_annuelles_fenetre — seuls les totaux dont la fin suit l'année,
# jamais les décompositions art{AA}{dest}{AA+1} ni les totaux de période
# naf{AA}art{BB}), mappés sur leur année, triés. Le mapping se lit dans
# les COLONNES de l'entrée — la liste des années est un fait du
# descripteur, jamais une liste codée en dur (finding M9 : un fichier
# Cerema étendu ajoute une clé, jamais un builder à retoucher ; précédent
# `population` démographie).
colonnes_conso_annuelles_enaf <- function(agregats) {
  annuelles <- conso_annuelles_fenetre(names(agregats), 0L, Inf)
  annees <- 2000L + as.integer(substr(annuelles, 4L, 5L))
  ord <- order(annees)
  stats::setNames(annuelles[ord], as.character(annees[ord]))
}

# Dérivation auditée (ADR-0054, décision #1362) : les deux ressources ENAF
# sont des faits de SOURCE publiés au grain commune par Cerema (la
# conversion m² -> ha est une conversion d'unité, pas une dérivation) —
# `source` en commune, `sum` de communes au-dessus
# (derivation_somme_communes, le helper partagé) : aucune part n'est sommée
# en ratios, la part publiée est un ratio de Composantes dont numérateur
# et dénominateur sont eux-mêmes des sommes de communes. Le `sum` se lit
# « somme des communes couvertes par la source » (décision owner A, #1362 —
# forme-commune.md § dérivation) : une commune absente du fichier Cerema
# (Île-de-Sein, Île-Molène) est exclue des totaux et `not_available` chez
# elle ; les totaux mesurés le sont pour ce qu'ils couvrent.
# Statut de la ressource valeur : mesuré ssi la valeur est finie — le
# mapping partagé statut_valeur (ressources_commun.R), AUCUNE copie locale
# (une consommation nulle est un fait mesuré ; une valeur négative serait
# mesurée telle quelle — la non-négativité est un verrou réel, jamais un
# Statut, Q-M6).

# conso_enaf_annuel : la consommation annuelle d'ENAF en hectares (les
# champs natifs naf{AA}art{AA+1}, déjà convertis m² -> ha au reshape),
# publiée comme valeur seule — un total de surface n'a pas de
# dénominateur à pooler (précédent `population` démographie). Une cellule
# vide au fichier reste NA (not_available) — jamais un 0 inventé. Les
# niveaux sont les sommes de l'intermédiaire : somme des communes
# COUVERTES par la source (décision owner A, #1362 — une commune hors
# couverture est exclue et `not_available` chez elle, un membre COUVERT
# à NA empoisonne toujours son niveau, précédent Q-E3 économie). Les
# builders ne tranchent que l'intermédiaire — la règle vit une seule
# fois, dans construire_agregats_enaf (agregats_enaf.R).
ressource_conso_enaf_annuel <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  mapping <- colonnes_conso_annuelles_enaf(agregats)
  if (!length(mapping)) {
    fail_ressource_v2(
      "« conso_enaf_annuel » : aucune colonne annuelle ",
      "naf{AA}art{AA+1} dans les agregats — l'axe annee se lit dans ",
      "les colonnes présentes (finding M9), jamais codé en dur")
  }
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  blocs <- Map(function(cle, colonne) {
    st <- statut_valeur(lignes[[colonne]])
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
      "conso_enaf_annuel", "ha", FALSE,
      list(list(name = "annee", keys = names(mapping))),
      jeu_reference,
      sources_depuis_vintages("consoenaf", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}

# part_surface_consoenaf : la part de la surface du territoire consommée
# sur 2021-2025 (%), le scalaire de classement de la série annuelle
# (ADR-0014 : jamais les hectares bruts). Numérateur = la colonne
# PUBLIÉE naf21art25 verbatim (ha, déjà convertie au reshape — un fait
# de source, jamais re-sommé des annuels : si l'identité Σ annuels
# 2021-2024 = naf21art25 échoue sur données réelles, l'écart est
# rapporté dans la preuve PR2, pas réparé ici) ; dénominateur =
# surfcom2025 ÷ M2_PAR_HA_ENAF (la seule conversion de cette couche,
# finding M11). Le ratio publié est le même nombre que l'ancien
# scalaire naf21art25 × 10000 / surfcom2025 — lu en Composantes des deux
# côtés, jamais en part pré-calculée.
ressource_part_surface_consoenaf <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, c("naf21art25", "surfcom2025"),
                    "part_surface_consoenaf")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  list(
    cellules = cellules_part_artificialisation(
      jeu_reference,
      statut_part(lignes$naf21art25,
                  as.numeric(lignes$surfcom2025) / M2_PAR_HA_ENAF),
      jeu = rep(1L, length(ordre))),
    descripteur = descripteur_ressource(
      "part_surface_consoenaf", "%", TRUE, list(), jeu_reference,
      sources_depuis_vintages("consoenaf", vintages), list(1L),
      derivation_somme_communes(niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
