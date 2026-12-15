# Brut AEDAR v2 (#1363 PR4) ----------------------------------------------------
# `brut_aedar_agregats` lit les quatre agrégats territoriaux AEDAR épinglés par
# SHA-256 (chemins + pins reçus en arguments, jamais lus dans le registre),
# vérifie les octets via verifier_format_sha256()/verifier_empreinte_fichier(),
# garde les pins sha1 producteur par défaut (verify_hashes = TRUE), puis valide
# le schéma et l'axe TYPEQU 235 dense par validate_aedar_aggregates().

test_that("construire_brut_aedar_agregats lit les quatre fichiers épinglés et valide le brut", {
  fichiers <- aedar_v2_fichiers_brut()
  on.exit(unlink(fichiers$repertoire, recursive = TRUE), add = TRUE)
  brut <- aedar_v2_appel_brut(fichiers, verify_hashes = FALSE)
  expect_identical(names(brut), AEDAR_AGGREGATE_LEVELS)
  attendu <- aedar_v2_brut_valide()
  expect_identical(names(brut), names(attendu))
  for (level in AEDAR_AGGREGATE_LEVELS) {
    expect_equal(nrow(brut[[level]]), nrow(attendu[[level]]), info = level)
    expect_setequal(unique(as.character(brut[[level]]$territory_type)), level)
    expect_identical(names(brut[[level]]), names(attendu[[level]]), info = level)
    expect_equal(as.numeric(brut[[level]]$n_addresses),
                 as.numeric(attendu[[level]]$n_addresses), info = level)
    expect_equal(as.numeric(brut[[level]]$count_5_walk_share),
                 as.numeric(attendu[[level]]$count_5_walk_share), info = level)
  }
  # 235 TYPEQU × chaque territoire admin du squelette de fixture.
  expect_equal(nrow(brut$commune), 5L * 235L)
  expect_equal(nrow(brut$epci), 2L * 235L)
  expect_equal(nrow(brut$departement), 2L * 235L)
  expect_equal(nrow(brut$region), 235L)
  expect_setequal(unique(as.character(brut$commune$territory_id)),
                  aedar_v2_codes()$commune)
  # 29083 sans adresse : toutes les mesures sont NA, couverture déclarée.
  ile <- brut$commune[brut$commune$territory_id == "29083", , drop = FALSE]
  expect_equal(nrow(ile), 235L)
  expect_true(all(ile$coverage_status ==
                    "uncovered_no_bdnb_residential_origins"))
  expect_true(all(is.na(ile$count_5_walk_share)))
  expect_false(any(is.na(brut$region$count_5_walk_share)))
})

test_that("construire_brut_aedar_agregats refuse pin invalide, fichier absent et octets divergents", {
  fichiers <- aedar_v2_fichiers_brut()
  on.exit(unlink(fichiers$repertoire, recursive = TRUE), add = TRUE)
  # Pin mal formé ou absent : refus avant toute lecture.
  mauvais <- fichiers
  mauvais$pins[["commune"]] <- "abc"
  expect_error(aedar_v2_appel_brut(mauvais), "pin SHA-256.*invalide")
  mauvais <- fichiers
  mauvais$pins[["commune"]] <- NA_character_
  expect_error(aedar_v2_appel_brut(mauvais), "pin SHA-256.*absent")
  # Fichier absent : refus bruyant nommant le niveau.
  mauvais <- fichiers
  mauvais$paths[["region"]] <- file.path(fichiers$repertoire, "absent.parquet")
  expect_error(aedar_v2_appel_brut(mauvais), "Agrégat territorial AEDAR absent")
  # Octets divergents sous le bon pin : refus bruyant.
  mauvais <- fichiers
  mauvais$pins[["epci"]] <- paste(rep("0", 64), collapse = "")
  expect_error(aedar_v2_appel_brut(mauvais), "empreinte SHA-256 divergente")
  # Une ligne par niveau est nommée dans le refus.
  mauvais <- fichiers
  mauvais$pins[["departement"]] <- "abc"
  expect_error(aedar_v2_appel_brut(mauvais),
               "pin SHA-256 de la source aedar_aggregate_departement")
})

test_that("construire_brut_aedar_agregats garde les pins sha1 producteur par défaut", {
  fichiers <- aedar_v2_fichiers_brut()
  on.exit(unlink(fichiers$repertoire, recursive = TRUE), add = TRUE)
  # Les fixtures ne sont pas les fichiers réels : sans le seam explicite, le
  # lecteur producteur vérifie le sha1 épinglé et refuse.
  expect_error(aedar_v2_appel_brut(fichiers, verify_hashes = TRUE),
               "Pinned AEDAR checksum mismatch")
  # Le seam refuse une valeur non logique.
  mauvais <- fichiers
  args <- list(cache = dirname(fichiers$paths[[1L]]), verify_hashes = "non")
  for (level in AEDAR_AGGREGATE_LEVELS) {
    args[[paste0("fichier_aedar_aggregate_", level)]] <- fichiers$paths[[level]]
    args[[paste0("pin_aedar_aggregate_", level)]] <- fichiers$pins[[level]]
  }
  expect_error(do.call(construire_brut_aedar_agregats, args),
               "verify_hashes")
})

test_that("construire_brut_aedar_agregats propage les refus du validateur AEDAR", {
  fichiers <- aedar_v2_fichiers_brut()
  on.exit(unlink(fichiers$repertoire, recursive = TRUE), add = TRUE)
  # Un fichier commune amputé d'une ligne TYPEQU : la grille dense est refusée.
  amputee <- aedar_v2_brut_inputs()$commune
  amputee <- amputee[-1, , drop = FALSE]
  nanoparquet::write_parquet(amputee, fichiers$paths[["commune"]])
  fichiers$pins[["commune"]] <- empreinte_fichier(fichiers$paths[["commune"]])
  expect_error(aedar_v2_appel_brut(fichiers),
               "coverage is not dense|dense")
  # Un libellé TYPEQU altéré : le registre 2025 épinglé refuse.
  faux <- aedar_v2_brut_inputs()$commune
  faux$LIB_TYPEQU[1] <- "LIBELLE FALSIFIE"
  nanoparquet::write_parquet(faux, fichiers$paths[["commune"]])
  fichiers$pins[["commune"]] <- empreinte_fichier(fichiers$paths[["commune"]])
  expect_error(aedar_v2_appel_brut(fichiers), "TYPEQU")
})
