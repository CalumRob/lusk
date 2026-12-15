# compute ---------------------------------------------------------------------
# Étape 3 : la machinerie PARTAGÉE des territoires, sans thème. Elle porte le
# squelette des territoires et la référence canonique. #1362 PR3 a retiré la
# branche payload classique ; #1363 PR5 retire le seam Mobilité et ses rangs,
# son aperçu et sa validation (compute_ranks, assemble_apercu, validate_payload).
# Issue #13 : la machinerie ici ne nomme jamais le thème.

# departement_pluralite -------------------------------------------------------
# La règle d'attribution d'un EPCI à cheval sur plusieurs départements
# (décision 2026-08-03, point 6) : l'EPCI est attribué au département qui
# détient la pluralité de sa population — pas au premier de la liste. Ex æquo :
# le plus petit code de département (règle déterministe, documentée).
departement_pluralite <- function(population, departement) {
  tibble::tibble(population, departement) %>%
    dplyr::group_by(departement) %>%
    dplyr::summarise(pop = sum(population), .groups = "drop") %>%
    dplyr::arrange(dplyr::desc(pop), departement) %>%
    dplyr::slice(1) %>%
    dplyr::pull(departement)
}

# nom_departement -------------------------------------------------------------
# Les VRAIS noms INSEE des départements bretons (issue #115) : le `nom` d'un
# département est son nom réel (Ille-et-Vilaine, Morbihan…), jamais l'étiquette
# fonctionnelle « Département XX ». Déclaré dans le squelette PARTAGÉ — chaque
# thème (et chaque consommateur : fiche, fil d'Ariane, sous-titre d'Histoire)
# hérite du même nom. Un code hors carte (défensif) garde l'étiquette
# fonctionnelle — le squelette nomme ce qu'il connaît, ne casse pas ce qu'il
# ne connaît pas.
NOMS_DEPARTEMENTS <- c(
  "22" = "Côtes-d'Armor",
  "29" = "Finistère",
  "35" = "Ille-et-Vilaine",
  "56" = "Morbihan"
)

nom_departement <- function(code) {
  unname(ifelse(is.na(NOMS_DEPARTEMENTS[code]),
                paste0("Département ", code),
                NOMS_DEPARTEMENTS[code]))
}

# squelette_territoires -------------------------------------------------------
# Le squelette PARTAGÉ de la table des territoires (issue #13) : une ligne par
# territoire (communes + agrégats EPCI / département / région), avec les
# colonnes d'identité — codes, vrais noms (LIBGEO/LIBEPCI), hiérarchie (type,
# epci, departement) et la règle de pluralité départementale. Aucune colonne de
# mesure : les colonnes d'agrégation du producteur sont ajoutées par
# l'agrégateur du producteur (agreger_territoires_<theme>). `poids` est la
# colonne qui pèse la pluralité départementale (la population par défaut — un
# thème peut passer la sienne).
squelette_territoires <- function(communes, poids = "population",
                                  noms_epci_geo_api = NULL) {
  base <- communes %>%
    dplyr::mutate(
      type = "commune",
      dplyr::across(c(departement, epci), as.character)
    )

  # Fix « Sans objet » (issue #131, décision 2026-08-06) : une commune sans
  # EPCI (les trois îles bretonnes — la base INSEE les code « ZZZZZZZZZ »,
  # normalisé en NA à la lecture par lire_epci) n'agrège à AUCUN niveau EPCI.
  # GARDE, pas un skip silencieux : une commune qui porte un libellé d'EPCI
  # sans SIREN est une donnée corrompue — le squelette refuse de fabriquer un
  # EPCI fantôme (« Sans objet ») dont tous les membres seraient sans EPCI.
  sans_siren <- base[is.na(base$epci) & !is.na(base$nom_epci), ]
  if (nrow(sans_siren) > 0) {
    stop("squelette_territoires : communes avec un libellé d'EPCI mais sans ",
         "SIREN (une commune sans EPCI doit porter epci = NA ET nom_epci = NA — ",
         "le code « ZZZZZZZZZ » de la base INSEE n'est pas un EPCI) : ",
         paste(unique(sans_siren$code), collapse = ", "), ".", call. = FALSE)
  }

  # Chaque niveau d'agrégat = un group_by des identifiants. Le nom d'un EPCI
  # est son LIBEPCI (porté par ses communes, point 1) ; son département est
  # celui de la pluralité de sa population (point 6). Issue #32 : les lignes
  # EPCI portent epci = NA (la colonne epci ne concerne que les communes —
  # miroir de `departement`, qui ne concerne que communes + EPCIs). Le
  # group_by(epci) garderait la clé comme colonne : on l'écrase en NA
  # explicitement, sinon l'EPCI « s'appartiendrait ». Issue #131 : les
  # communes SANS EPCI sont filtrées EXPLICITEMENT avant le group_by — jamais
  # un EPCI fantôme construit depuis un group NA (la garde ci-dessus rend la
  # donnée corrompue bruyante, le filtre rend le cas légitime déterministe).
  epcis <- base %>%
    dplyr::filter(!is.na(epci)) %>%
    dplyr::group_by(epci) %>%
    dplyr::summarise(
      code = dplyr::first(epci),
      nom = dplyr::first(nom_epci),
      type = "epci",
      departement = departement_pluralite(.data[[poids]], departement),
      epci = NA_character_,
      .groups = "drop"
    )

  deps <- base %>%
    dplyr::group_by(departement) %>%
    dplyr::summarise(
      code = dplyr::first(departement),
      nom = nom_departement(dplyr::first(departement)),
      type = "departement",
      departement = dplyr::first(departement),
      epci = NA_character_,
      .groups = "drop"
    )

  region <- base %>%
    dplyr::summarise(
      code = "53",
      nom = "Bretagne",
      type = "region",
      departement = NA_character_,
      epci = NA_character_,
      .groups = "drop"
    )

  territoires <- dplyr::bind_rows(
    base[c("code", "nom", "type", "departement", "epci")],
    epcis,
    deps,
    region
  )

  if (!is.null(noms_epci_geo_api)) {
    territoires <- appliquer_noms_epci_geo_api(territoires,
                                                noms_epci_geo_api)
  }
  territoires
}

# reference_territoires -------------------------------------------------------
# La table de référence des territoires — les noms publics (LIBGEO/Geo API) et
# l'appartenance départementale, une ligne par territoire. C'est la dimension
# que l'app joint aux tables de faits : elle rend (les noms), elle ne calcule
# pas. Projetée depuis la table des territoires — jamais une seconde source de
# noms. Issue #13 : le squelette étant partagé, UNE SEULE table de référence
# sert tous les thèmes (la région n'appartient à aucun département — NA ; les
# EPCIs portent le département de la pluralité, point 6).
# Issue #32 : la colonne epci — chaque commune porte l'EPCI dont elle est
# membre (le SIREN — le nom vit dans la colonne nom), les EPCIs / départements
# / région portent NA. Miroir de `departement` : c'est l'échelle du contexte
# switcher (commune -> EPCI -> département -> région) qu'ADR-0007 branche sur
# l'onglet Aperçu.
reference_territoires <- function(territoires) {
  reference <- territoires %>%
    dplyr::transmute(
      territoire = code,
      type = type,
      nom = nom,
      departement = departement,
      epci = epci
    )
  champs_densite <- c(
    "classe_densite_code",
    "classe_densite_libelle_insee",
    "classe_densite_libelle_public"
  )
  if (all(champs_densite %in% names(territoires))) {
    reference[champs_densite] <- territoires[champs_densite]
  }
  # #1041 : la classification littorale est une propriété de la dimension des
  # territoires, publiée par le même propriétaire (territory_reference). Une
  # référence de transition qui ne la porte pas garde exactement sa forme.
  champs_littoral <- c("littoral_code", "littoral_classement_source")
  if (all(champs_littoral %in% names(territoires))) {
    reference[champs_littoral] <- territoires[champs_littoral]
  }
  # #1397 : les sept colonnes d'appartenances géographiques sont une propriété
  # de la même dimension ; une référence de transition qui ne les porte pas
  # garde exactement sa forme.
  champs_appartenances <- COLONNES_APPARTENANCES
  if (all(champs_appartenances %in% names(territoires))) {
    reference[champs_appartenances] <- territoires[champs_appartenances]
  }
  reference
}

