# ressources_voitures_menage -----------------------------------------------------
# La définition de ressource v2 `voitures_menage` (#1363 PR2, ADR-0053/
# ADR-0054) : la couche 2 tranche l'agrégat des comptes voitures par ménage
# (`agregats_voitures_menage`, construire_agregats_voitures_menage) en
# Cellules de Forme commune — ni recalcul, ni seconde copie d'un fait, ni
# comparaison (aucun rang ici, jamais). Contrat d'entrée uniforme aux
# builders : agregats (lignes du squelette canonique, réindexées ici par
# lignes_par_cibles), jeu_reference (l'ordre et les types du jeu vivant),
# vintages (la table des vintages du thème). Sortie : list(cellules,
# descripteur) ; l'écriture est l'écrivain unique ecrire_forme_commune().
#
# Décisions #1363 : trois parts composables (sans_voiture / une_voiture /
# deux_plus), unité %, axe `voitures` ; Composantes = les COMPTES du cube RP
# (numérateur = catégorie, dénominateur = menages_total), l'app poolera le
# ratio. Statut de part partagé statut_part (aucun seuil dans le thème) :
# dénominateur nul ou absent => not_available sans nombres. La somme des trois
# parts à 1 est l'identité des comptes (test builder, M-D14), jamais un statut.
# Dérivation auditée : les comptes sont publiés par la source par commune et
# sommés aux niveaux supérieurs — derivation_somme_communes (source/sum), les
# zonages restent not_available sans déclaration (loi A).

ressource_voitures_menage <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(
    agregats,
    c("menages_total", "menages_sans_voiture", "menages_une_voiture",
      "menages_deux_plus"),
    "voitures_menage")
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  cles <- c("sans_voiture", "une_voiture", "deux_plus")
  colonnes <- c("menages_sans_voiture", "menages_une_voiture",
                "menages_deux_plus")
  blocs <- Map(function(cle, colonne) {
    cellules_part(
      jeu_reference,
      statut_part(lignes[[colonne]], lignes$menages_total),
      axe = "voitures", cle = cle)
  }, cles, colonnes)
  ids <- "logements"
  sources <- sources_depuis_vintages(ids, vintages)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "voitures_menage", "%", TRUE,
      list(list(name = "voitures", keys = cles)), jeu_reference,
      sources, list(index_sources(ids, sources)),
      derivation_somme_communes(
        niveaux_calcules_agregats(agregats, jeu_reference)))
  )
}
