# vintage ---------------------------------------------------------------------
# Étape 4 : vintages. Écrit source / version / licence / dates pour chaque jeu
# de données, depuis le manifeste — la table des fraîcheurs et le SEAM du
# watchdog (ADR-0001 : la licence y figure). Deux dates par source (point 5) :
# date_reference (ce que « RP 2023 » veut dire) et date_publication (la mise
# en ligne réelle — ce que le watchdog comparera à data.gouv pour déclencher
# le pipeline). `id` reste dans la table pour un pointage explicite par source.
# Issue #13 : le build des vintages est générique — il se projette depuis le
# sous-ensemble de sources de l'agrégat (depuis #1424 S7 P0, grappe_couche1
# projette directement le registre ; les builders réels conservés — Habitat,
# Mobilité — appellent cette même projection sur leur sous-ensemble).
# Issue #1103 : la table publiée porte la vintage DÉRIVÉE de chaque source.
# Quand les octets du run égalent ceux du lockfile, la valeur est celle du
# lockfile (déterministe, sans horloge) ; sinon elle vient du digest du run,
# jamais d'un littéral figé pour les bases dérivées.

# Erreurs nommées du fail-closed (issue #1114) ----------------------------------
# Une base dérivée SANS attestation (ni lockfile, ni sidecar valide) ne publie
# jamais le littéral du manifeste : elle lève une condition nommée. Même garde
# pour un format de version dérivée qui ne serait pas `YYYY-MM`.
erreur_vintage_non_attestee <- function(id) {
  structure(
    list(
      message = paste0(
        "Vintage non attestée (issue #1114) pour la source « ", as.character(id),
        " » : base dérivée sans enregistrement de lockfile ni sidecar valide. ",
        "Aucun run n'atteste d'acquisition — le littéral du manifeste ne peut ",
        "pas être publié."
      ),
      call = NULL, id = as.character(id)
    ),
    class = c("erreur_vintage_non_attestee", "error", "condition")
  )
}

erreur_format_vintage <- function(id, version) {
  structure(
    list(
      message = paste0(
        "Format de vintage invalide (issue #1114) pour la source « ",
        as.character(id), " » : « ", as.character(version),
        " » — une base dérivée publie une version YYYY-MM."
      ),
      call = NULL, id = as.character(id), version = as.character(version)
    ),
    class = c("erreur_format_vintage", "error", "condition")
  )
}

# attestation_vintage -----------------------------------------------------------
# L'attestation d'une source — le digest du run et/ou le lockfile. Le lock n'est
# utilisable que pour les octets qu'il verrouille ou quand aucun digest n'existe
# (le fichier n'a pas bougé depuis le lock). Partagé par la projection et par la
# garde de fail-closed pour qu'elles ne puissent pas diverger.
attestation_vintage <- function(id, cache, fichier = NULL, lock = NULL) {
  digest <- lire_digest_cache(id, cache, fichier = fichier)
  verrouille <- lire_lock(lock)[[id]]
  lock_utilisable <- !is.null(verrouille) &&
    (is.null(digest) ||
       identical(champ_caractere(verrouille$sha256), champ_caractere(digest$sha256)))
  list(digest = digest, verrouille = verrouille, lock_utilisable = lock_utilisable)
}

# vintages_depuis_manifest ------------------------------------------------------
vintages_depuis_manifest <- function(manifest,
                                      cache = Sys.getenv("LUSK_CACHE", unset = "data/raw"),
                                      lock = NULL, exiger_attestation = FALSE) {
  manifest <- declarer_bases(manifest)
  vintages <- manifest %>%
    dplyr::transmute(
      id = id,
      source = source,
      version = vintage,
      licence = licence,
      date_reference = date_reference,
      date_publication = date_publication
    )

  for (i in seq_len(nrow(manifest))) {
    base <- manifest$vintage_basis[i]
    if (!(base %in% BASIS_VINTAGE_DERIVES)) next
    id <- manifest$id[i]
    attestation <- attestation_vintage(id, cache, fichier = manifest$fichier[i],
                                       lock = lock)
    digest <- attestation$digest
    verrouille <- attestation$verrouille
    lock_utilisable <- attestation$lock_utilisable
    # Issue #1114 : en mode run, une base dérivée sans lock ni sidecar est une
    # erreur nommée — jamais le littéral du manifeste publié.
    if (exiger_attestation && !lock_utilisable && is.null(digest)) {
      stop(erreur_vintage_non_attestee(id))
    }
    if (lock_utilisable) {
      # Locked bytes: deterministic, clock-free vintage from the lockfile.
      vintages$version[i] <- champ_caractere(verrouille$vintage)
      vintages$date_reference[i] <- champ_caractere(verrouille$date_reference)
      vintages$date_publication[i] <- champ_caractere(verrouille$acquired_at)
    } else if (!is.null(digest)) {
      # A real run: the derived value recorded by the resolver (never a stale
      # literal for a `telechargement` source).
      vintages$version[i] <- champ_caractere(digest$vintage)
      vintages$date_reference[i] <- champ_caractere(digest$date_reference)
      vintages$date_publication[i] <- champ_caractere(digest$acquired_at)
    }
    # Sans digest ni verrou, aucun run n'atteste d'acquisition : on garde le
    # vintage déclaré (par exemple un builder de thème appelé hors d'un run).
    #
    # #1118 — un fait publié porte TOUJOURS au moins une horloge de fraîcheur
    # (compute.R::verifier_horloges_vintage, miroir de validate.ts). Quand la
    # source ne déclare PAS de date de publication, deux profils coexistent :
    #   - une horloge de RÉFÉRENCE attestée existe (`date_reference` non NA —
    #     bases `contenu_date`/`contenu_timestamp` comme ORT, dont la fraîcheur
    #     est portée par la date de contenu par ligne) : la publication reste
    #     NA, c'est la référence qui porte l'horloge ;
    #   - aucune référence (base roulante `telechargement` comme DPE, ADR-0009) :
    #     l'acquisition attestée est SA seule horloge. On la GARDE en
    #     `date_publication`. L'effacer — la règle #1117 écrite pour ORT et
    #     étendue à tort au DPE — laissait le fait sans aucune date et faisait
    #     échouer les faits habitat publiés sur une base attestée.
    if (!is.na(manifest$date_publication[i])) next
    if (!is.na(vintages$date_reference[i])) {
      vintages$date_publication[i] <- NA_character_
    }
  }
  vintages
}

# verifier_vintages_attestees --------------------------------------------------
# Garde de fail-closed du GRAPHE (issue #1114) : la table d'un thème est produite
# APRÈS le téléchargement de ses sources (les cibles `sources_<thème>` et
# `fichiers_<thème>` sont des dépendances) ; on exige donc que chaque source à
# base dérivée porte une attestation, et que sa version publiée soit YYYY-MM.
# Les sources `declaree` gardent leur vintage déclaré, sans attestation requise.
verifier_vintages_attestees <- function(vintages, manifest,
                                        cache = Sys.getenv("LUSK_CACHE", unset = "data/raw"),
                                        lock = NULL) {
  manifest <- declarer_bases(manifest)
  for (i in seq_len(nrow(manifest))) {
    base <- manifest$vintage_basis[i]
    if (!(base %in% BASIS_VINTAGE_DERIVES)) next
    id <- manifest$id[i]
    attestation <- attestation_vintage(id, cache, fichier = manifest$fichier[i],
                                       lock = lock)
    if (!attestation$lock_utilisable && is.null(attestation$digest)) {
      stop(erreur_vintage_non_attestee(id))
    }
    ligne <- vintages[vintages$id == id, , drop = FALSE]
    if (nrow(ligne) && !grepl("^\\d{4}-\\d{2}$", as.character(ligne$version[[1L]]))) {
      stop(erreur_format_vintage(id, ligne$version[[1L]]))
    }
  }
  invisible(vintages)
}

# (Issue #1424 S6, revue #1437 S-2 : la fusion dans une table partagée sur
# disque est supprimée — plus aucun consommateur depuis la publication v1
# (#1354), et son paramètre `retires` ne servait que le membre descripteur
# `retire_vintages`, mort avec lui. Les tables de vintages vivent par agrégat
# dans le graphe (`vintages_table_<slug>`).)
