# Exact persisted-row comparison semantics (#1196). These tests pin the CURRENT
# contract before its per-row serialization is replaced by column-wise ordering.

test_that("adoption compares rows as a multiset, including duplicate multiplicity", {
  attendu <- data.frame(key = c("a", "a", "b"), value = c(1, 1, 2),
    stringsAsFactors = FALSE)
  permute <- attendu[c(3L, 1L, 2L), , drop = FALSE]
  rownames(permute) <- c("live-3", "live-1", "live-2")
  expect_true(comparer_valeur_adoption(attendu, permute))

  # One extra duplicate is one extra persisted row, not set equality.
  attendu$value[2L] <- 3
  expect_false(comparer_valeur_adoption(attendu, permute))
  # One missing duplicate is also drift.
  expect_false(comparer_valeur_adoption(permute, attendu[1L, , drop = FALSE]))

  # Independent per-column multisets are insufficient: values stay paired with
  # their keys in the same row.
  a <- data.frame(key = c("a", "b"), value = c(1, 2), stringsAsFactors = FALSE)
  b <- data.frame(key = c("a", "b"), value = c(2, 1), stringsAsFactors = FALSE)
  expect_false(comparer_valeur_adoption(a, b))
})

test_that("adoption keeps SQL NULL distinct from an empty string", {
  attendu <- data.frame(id = 1:2, value = c(NA_character_, ""),
    stringsAsFactors = FALSE)
  expect_false(comparer_valeur_adoption(attendu,
    data.frame(id = 1:2, value = c("", ""), stringsAsFactors = FALSE)))
  expect_false(comparer_valeur_adoption(attendu,
    data.frame(id = 1:2, value = c("", NA_character_), stringsAsFactors = FALSE)))

  # The existing type bridge remains: an all-NA numeric column and an all-NA
  # character column both represent SQL NULL, not different persisted data.
  expect_true(comparer_valeur_adoption(
    data.frame(id = 1:2, value = c(NA_real_, NA_real_)),
    data.frame(id = 1:2, value = c(NA_character_, NA_character_))))
})

test_that("adoption preserves persisted numeric precision and existing type bridges", {
  attendu <- data.frame(id = 1:3,
    value = c(0.1234567890123456, 1, NA_real_), stringsAsFactors = FALSE)
  live <- attendu
  live$value[[1L]] <- live$value[[1L]] + .Machine$double.eps
  expect_false(comparer_valeur_adoption(attendu, live))

  # PostgreSQL double precision and an artefact's integer-valued R column compare
  # by persisted value; dates compare by their persisted ISO value.
  expect_true(comparer_valeur_adoption(
    data.frame(id = 1:2, value = c(1L, NA_integer_)),
    data.frame(id = 1:2, value = c(1, NA_real_))))
  expect_true(comparer_valeur_adoption(
    data.frame(id = 1L, day = as.Date("2026-11-30")),
    data.frame(id = 1L, day = "2026-11-30", stringsAsFactors = FALSE)))
})

test_that("adoption decodes jsonb by value independently of object key order", {
  handler <- list(colonnes_json = list(facts = "payload"))
  attendu <- list(facts = data.frame(id = 1:3, payload = c(
    '{"alpha":1,"beta":[2,3]}', '{"left":"a","right":{"x":1}}', '{"gamma":3}'),
    stringsAsFactors = FALSE))
  live <- attendu
  live$facts$payload <- c('{ "beta" : [2,3], "alpha" : 1 }',
    '{"right":{"x":1},"left":"a"}', '{"gamma":3}')
  expect_true(comparer_lignes_persistees(attendu, live, handler)$identique)

  # A changed scalar value remains drift and names the differing persisted table.
  live$facts$payload[[1L]] <- '{"alpha":2,"beta":[2,3]}'
  resultat <- comparer_lignes_persistees(attendu, live, handler)
  expect_false(resultat$identique)
  expect_identical(resultat$parties, "facts")

  # JSON arrays are ordered values. The old decoder accidentally collapsed every
  # unnamed array to list(), so this is a RED regression for the rewrite (#1196).
  attendu$facts$payload[[1L]] <- "[1,2]"
  live <- attendu
  live$facts$payload[[1L]] <- "[2,1]"
  expect_false(comparer_lignes_persistees(attendu, live, handler)$identique)
  attendu$facts$payload[[1L]] <- "null"
  for (autre in c("{}", "[]")) {
    live <- attendu
    live$facts$payload[[1L]] <- autre
    expect_false(comparer_lignes_persistees(attendu, live, handler)$identique)
  }
})

test_that("jsonb SQL NULL and empty cells retain origin/main's typed decode refusal", {
  handler <- list(colonnes_json = list(facts = "payload"))
  comparer <- function(attendu, live) comparer_lignes_persistees(
    list(facts = data.frame(id = seq_along(attendu), payload = attendu,
                            stringsAsFactors = FALSE)),
    list(facts = data.frame(id = seq_along(live), payload = live,
                            stringsAsFactors = FALSE)), handler)
  # Established by running these cases against origin/main's per-cell decoder:
  # it refuses SQL NULL before comparison, including NULL on both sides, and
  # refuses an empty cell as premature EOF. JSON null ("null") is not SQL NULL.
  expect_error(comparer(c(NA_character_), c(NA_character_)),
               "missing value where TRUE/FALSE needed", fixed = TRUE)
  expect_error(comparer(c(NA_character_), '{"a":1}'),
               "missing value where TRUE/FALSE needed", fixed = TRUE)
  expect_error(comparer(c(NA_character_), "null"),
               "missing value where TRUE/FALSE needed", fixed = TRUE)
  expect_error(comparer("", ""), "parse error: premature EOF", fixed = TRUE)
  expect_error(comparer(c(NA_character_, NA_character_, NA_character_),
                       c(NA_character_, NA_character_, NA_character_)),
               "missing value where TRUE/FALSE needed", fixed = TRUE)
})

test_that("bounded jsonb chunks use bytes, preserve order and isolate oversized cells", {
  petite <- '{"id":1,"text":"abcdefghij"}'
  multioctet <- '{"id":2,"text":"éééééééééééé"}'
  grande <- paste0('{"id":3,"text":"', strrep("x", 2048L), '"}')
  x <- c(petite, multioctet, grande, '{"id":4,"text":[1,2]}')
  limite <- 60L
  tailles <- numeric()
  decoder <- jsonlite::fromJSON
  local_mocked_bindings(fromJSON = function(txt, ...) {
    tailles <<- c(tailles, nchar(txt, type = "bytes"))
    decoder(txt, ...)
  }, .package = "jsonlite")

  reference <- .decoder_json_adoption(x)
  tailles <- numeric()
  expect_identical(.decoder_json_adoption(x, limite_octets = limite), reference)
  expect_identical(vapply(reference, `[[`, integer(1), "id"), seq_along(x))
  # Parser inputs are capped by BYTE size (plus the two array brackets). The one
  # cell larger than the cap is decoded alone; the multibyte cell cannot share a
  # chunk that a character-count implementation would incorrectly admit.
  expect_true(length(tailles) > 1L)
  expect_true(all(tailles <= limite + 2L |
                    tailles == nchar(grande, type = "bytes") + 2L))

  expect_error(.decoder_json_adoption(c("null", NA_character_), limite_octets = 1L),
               "missing value where TRUE/FALSE needed", fixed = TRUE)
  expect_error(.decoder_json_adoption(c("null", ""), limite_octets = 1L),
               "parse error: premature EOF", fixed = TRUE)
})

test_that("jsonb tie-breakers preserve exact decoded types and explicit nulls", {
  handler <- list(colonnes_json = list(facts = "payload"))
  attendu <- list(facts = data.frame(id = c(1L, 1L),
    payload = c('{"a":1}', '{"a":1.0}'), stringsAsFactors = FALSE))
  live <- attendu
  live$facts <- live$facts[2:1, , drop = FALSE]
  # Duplicate ordinary keys force jsonb tie-breaking. JSON integer/double storage
  # is distinct under the existing decoded-value contract.
  expect_true(comparer_lignes_persistees(attendu, live, handler)$identique)
  live$facts$payload[[1L]] <- '{"a":2}'
  expect_false(comparer_lignes_persistees(attendu, live, handler)$identique)

  attendu$facts$payload <- c('{"nested":{"x":null}}', '{"nested":{"x":{}}}')
  live <- attendu
  live$facts <- live$facts[2:1, , drop = FALSE]
  expect_true(comparer_lignes_persistees(attendu, live, handler)$identique)
})

test_that("adoption ignores column order but refuses missing and extra persisted columns", {
  attendu <- data.frame(id = 1:3, value = c(1, 2, 3), stringsAsFactors = FALSE)
  live <- attendu[c(3L, 1L, 2L), c("value", "id"), drop = FALSE]
  expect_true(comparer_valeur_adoption(attendu, live))

  live$extra <- "live-only"
  expect_false(comparer_valeur_adoption(attendu, live))
  expect_false(comparer_valeur_adoption(attendu, attendu[c("id")]))
  # Only explicitly declared storage-only columns may be absent or different.
  expect_true(comparer_valeur_adoption(attendu, live, ignore = "extra"))
})

test_that("one differing cell in a large persisted table is detected and its table named", {
  attendu <- data.frame(id = seq_len(4000L),
    value = as.numeric(seq_len(4000L)) / 7,
    label = paste0("territoire-", seq_len(4000L)), stringsAsFactors = FALSE)
  live <- attendu[rev(seq_len(nrow(attendu))), , drop = FALSE]
  live$value[[2345L]] <- live$value[[2345L]] + 1e-10
  resultat <- comparer_lignes_persistees(list(facts = attendu), list(facts = live),
    list(colonnes_stockage = list()))
  expect_false(resultat$identique)
  expect_identical(resultat$parties, "facts")
})
