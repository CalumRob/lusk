# The AEDAR producer's four dense 2026-v1 territorial aggregates. These are
# authoritative precomputed aggregates: never derive them from address rows.
AEDAR_AGGREGATE_LEVELS <- c("commune", "epci", "departement", "region")
AEDAR_RESOURCE_ID <- "aedar"
AEDAR_AGGREGATE_SOURCE_ID <- "aedar_bretagne"
AEDAR_AGGREGATE_VINTAGE <- "2026-v1"

# Producer-owned derived-source declaration (#1189). AEDAR's fingerprints stay
# in this producer (ADR-0048 decision 3). The comparison manifest and its
# input_content_version are retired with the cohort presets (Q-A3, #1363 PR5).
declaration_source_derivee_aedar <- function() {
  resources <- AEDAR_SOURCE_RESOURCES
  ids <- ifelse(resources$kind == "address",
    paste0("aedar_address_", resources$mode),
    ifelse(resources$kind == "aggregate",
      paste0("aedar_aggregate_", resources$level), "aedar_documentation"))
  expected <- stats::setNames(lapply(seq_len(nrow(resources)), function(i)
    list(algorithm = "sha1", digest = resources$sha1[[i]])), ids)
  metadata_ids <- c("aedar_typequ_hierarchy", "aedar_typequ_gamme")
  expected[metadata_ids] <- lapply(seq_len(nrow(AEDAR_TYPEQU_METADATA_RESOURCES)),
    function(i) list(algorithm = "sha256",
      digest = AEDAR_TYPEQU_METADATA_RESOURCES$sha256[[i]]))
  expected[["aedar_typequ_registry"]] <- list(algorithm = "sha256",
    digest = AEDAR_TYPEQU_REGISTRY_SHA256)
  list(source_id = AEDAR_AGGREGATE_SOURCE_ID, kind = "aedar",
    inputs = c(ids, metadata_ids, "aedar_typequ_registry"), expected = expected)
}

# Les trois fichiers du répertoire canonique AEDAR : contrat unique du
# PRODUCTEUR, partagé avec le splitter par thème (ADR-0049, #1135). Écriture,
# lecture et détection de répertoire lisent TOUTES cette même constante.
AEDAR_CANONICAL_FILES <- c(
  facts = "aedar_territorial_aggregate.parquet",
  source = "aedar_territorial_aggregate_source.parquet",
  typequ_metadata = "aedar_typequ_metadata.parquet"
)
# Current product-declared AEDAR comparison contexts. Keep this inventory
# explicit: arbitrary member selections are intentionally resolved at request time.
AEDAR_AGGREGATE_ID_COLUMNS <- c(commune="code_insee", epci="epci_code",
  departement="code_departement", region="code_region")
AEDAR_AGGREGATE_LEVEL_COLUMNS <- list(
  commune=c("code_insee","code_departement","nom_commune","code_region","TYPEQU","epci_code","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  epci=c("epci_code","code_region","TYPEQU","nom_epci","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  departement=c("code_departement","code_region","TYPEQU","nom_departement","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  region=c("code_region","TYPEQU","nom_region","LIB_TYPEQU","n_addresses","n_observed","coverage_status"))
# Vocabulaire CLOS des codes de couverture des quatre agrégats territoriaux
# AEDAR (#1363 PR4 revue delta, mesuré sur les fichiers épinglés) : `covered`
# ou `uncovered_no_bdnb_residential_origins` uniquement. Les codes des
# artefacts poolés v1 (présets en retraite) n'appartiennent pas au vocabulaire
# de ces fichiers et sont refusés nommément. UNE constante, partagée par
# l'agrégat et le verrou `aedar`.
AEDAR_COVERAGE_STATUSES <- c("covered",
  "uncovered_no_bdnb_residential_origins")
# Registered local address-origin spine: the complete residential-address
# universe (address_id, code_insee, lon, lat) that the public sparse address
# resources never carry. It is a separate pinned input, resolved by name in the
# raw cache unless LUSK_AEDAR_ADDRESS_ORIGINS points elsewhere.
AEDAR_ADDRESS_ORIGIN_FILE <- "aedar-address-origins-2026v1.parquet"

# verifier_pin_aedar_octets : l'UNIQUE garde d'octets du spine AEDAR, pour le
# pin SHA-256 DÉJÀ résolu que le graphe fige en littéral dans la commande du
# brut (`faits_registre_brut()`, issues #1462/revue #1467 : le pin voyage en
# argument, aucun lecteur ne va le chercher dans le registre). Elle réutilise
# le vérificateur générique des sources épinglées `verifier_empreinte_fichier()`
# (download.R) et la garde de FORMAT partagée `verifier_format_sha256()` ; un
# pin absent/hors format, un fichier absent ou des octets divergents refusent
# bruyamment — aucun chemin no-op silencieux.
verifier_pin_aedar_octets <- function(chemin, pin) {
  pin <- verifier_format_sha256(pin, champ = "pin SHA-256",
                                contexte = "Spine d'adresses AEDAR")
  if (!file.exists(chemin)) {
    stop("Spine d'adresses AEDAR absent : ", chemin, ".", call. = FALSE)
  }
  if (!verifier_empreinte_fichier(chemin, pin)) {
    observe <- empreinte_fichier(chemin)
    stop("Spine d'adresses AEDAR — empreinte SHA-256 divergente pour ",
         basename(chemin), " (attendu ", pin,
         ", observé ", if (is.null(observe)) "<absent>" else observe, ").",
         call. = FALSE)
  }
  invisible(TRUE)
}

# Single resolution seam shared by the density and littoral pool builders and
# read_aedar_comparison_inputs: an explicit LUSK_AEDAR_ADDRESS_ORIGINS wins,
# otherwise the registered spine is resolved by name in the raw cache. Both
# builders use this helper so the precedence can never drift between them.
aedar_address_origin_path <- function(raw_dir=file.path("data","raw"),
    configured=Sys.getenv("LUSK_AEDAR_ADDRESS_ORIGINS",unset="")) {
  explicit<-length(configured)==1L&&!is.na(configured)&&nzchar(configured)
  path<-if(explicit) configured else file.path(raw_dir,AEDAR_ADDRESS_ORIGIN_FILE)
  if(!file.exists(path))
    stop("Registered AEDAR address-origin spine is missing: ",path,
      " (set LUSK_AEDAR_ADDRESS_ORIGINS to override)",call.=FALSE)
  path
}

AEDAR_TYPEQU_REGISTRY_FILE <- "aedar-typequ-2025.csv"
AEDAR_TYPEQU_REGISTRY_COUNT <- 235L
# Minimal code/label extract of the official INSEE TYPEQU_2025.csv. Upstream
# SHA-256: 5598b5939f6491e266276934c5526e442f773921d9baddb3873077cd2bce360e.
AEDAR_TYPEQU_REGISTRY_SHA256 <- "97e7b10f4cae822d765e594ac74daa54062cd03f52f84c86f5a541d07576a915"
AEDAR_TYPEQU_HIERARCHY_URL <- "https://www.insee.fr/fr/metadonnees/source/fichier/BPE25_liste_hierarchisee_TYPEQU.html"
AEDAR_TYPEQU_GAMME_URL <- "https://www.insee.fr/fr/statistiques/fichier/8217535/BPE_gammes_equipements_2025.xlsx"
AEDAR_TYPEQU_GAMME_SHEET <- "Gammes 2025 1 ligne 1 Typequ"
# SHA-256 pins for the owner-identified raw copies. Both matched their official
# INSEE URLs byte-for-byte on 2026-10-14 before being pinned here.
AEDAR_TYPEQU_METADATA_RESOURCES <- data.frame(
  url=c(AEDAR_TYPEQU_HIERARCHY_URL,AEDAR_TYPEQU_GAMME_URL),
  filename=c("BPE25_liste_hierarchisee_TYPEQU.html","BPE_gammes_equipements_2025.xlsx"),
  sha256=c("63c3f4708f2098b647ed54f8394ec4924515a5dc10ecb97d92d66fb0402f31c9",
    "c804a56f7aa43984da80809ad4a028a70f87fe996495b1abeec327dd8c87980e"),
  stringsAsFactors=FALSE)

verify_aedar_typequ_metadata_hash <- function(path, expected, source_name=basename(path)) {
  if (!file.exists(path) || is.na(file.info(path)$size) || file.info(path)$size<1L)
    stop(paste("AEDAR metadata source is missing or empty:",source_name),call.=FALSE)
  bytes <- readBin(path,"raw",n=file.info(path)$size)
  actual <- paste(as.character(openssl::sha256(bytes)),collapse="")
  if (!identical(tolower(actual),tolower(expected)))
    stop(paste("Pinned AEDAR metadata SHA-256 mismatch:",source_name),call.=FALSE)
  invisible(TRUE)
}

normalize_aedar_typequ_label_for_validation <- function(value) {
  value <- trimws(as.character(value))
  gsub("'","’",value,fixed=TRUE)
}

compare_aedar_typequ_labels_for_validation <- function(value, expected, typequ) {
  value <- normalize_aedar_typequ_label_for_validation(value)
  expected <- normalize_aedar_typequ_label_for_validation(expected)
  c401 <- !is.na(typequ) & typequ=="C401"
  value[c401] <- gsub("\r\n|\r|\n"," ",value[c401],perl=TRUE)
  expected[c401] <- gsub("\r\n|\r|\n"," ",expected[c401],perl=TRUE)
  value==expected
}

# Validate the two official metadata extracts against the pinned 2025 code/label
# registry. Keeping these as separate source-shaped inputs makes it impossible
# to accidentally join the regroupement code instead of individual TYPEQU.
validate_aedar_typequ_metadata <- function(registry, hierarchy, gamme) {
  if (!is.data.frame(hierarchy) || !all(c("TYPEQU","label","domain_code","domain_label",
      "subdomain_code","subdomain_label","source_order") %in% names(hierarchy)) ||
      !is.data.frame(gamme) || !all(c("TYPEQU","LIBELLE_TYPEQU","GAMME") %in% names(gamme)))
    stop("AEDAR TYPEQU metadata inputs are missing required fields",call.=FALSE)
  if (nrow(hierarchy)!=AEDAR_TYPEQU_REGISTRY_COUNT || anyDuplicated(hierarchy$TYPEQU) ||
      !setequal(hierarchy$TYPEQU,registry$TYPEQU))
    stop("AEDAR hierarchy must contain exactly one row for every TYPEQU",call.=FALSE)
  if (nrow(gamme)!=AEDAR_TYPEQU_REGISTRY_COUNT || anyDuplicated(gamme$TYPEQU) ||
      !setequal(gamme$TYPEQU,registry$TYPEQU))
    stop("AEDAR gamme must contain exactly one row for every TYPEQU",call.=FALSE)
  if (length(unique(hierarchy$domain_code))!=7L ||
      length(unique(paste(hierarchy$domain_code,hierarchy$subdomain_code,sep="\r")))!=27L)
    stop("AEDAR hierarchy must contain exactly 7 domains and 27 subdomains",call.=FALSE)
  expected <- registry$LIB_TYPEQU[match(hierarchy$TYPEQU,registry$TYPEQU)]
  if (anyNA(hierarchy$label) || any(!compare_aedar_typequ_labels_for_validation(hierarchy$label,
      expected,hierarchy$TYPEQU)))
    stop("AEDAR hierarchy TYPEQU label does not agree with the canonical registry",call.=FALSE)
  expected_gamme <- registry$LIB_TYPEQU[match(gamme$TYPEQU,registry$TYPEQU)]
  if (anyNA(gamme$LIBELLE_TYPEQU) || any(normalize_aedar_typequ_label_for_validation(gamme$LIBELLE_TYPEQU)!=
      normalize_aedar_typequ_label_for_validation(expected_gamme)))
    stop("AEDAR gamme TYPEQU label does not agree with the canonical registry",call.=FALSE)
  if (anyNA(hierarchy[c("domain_code","domain_label","subdomain_code","subdomain_label","source_order")]) ||
      anyDuplicated(hierarchy$source_order) || any(!is.finite(hierarchy$source_order)) ||
      !identical(sort(as.integer(hierarchy$source_order)),seq_len(AEDAR_TYPEQU_REGISTRY_COUNT)))
    stop("AEDAR hierarchy ordering and parent labels must be complete",call.=FALSE)
  domains <- unique(hierarchy[c("domain_code","domain_label")])
  subdomains <- unique(hierarchy[c("domain_code","domain_label","subdomain_code","subdomain_label")])
  if (anyDuplicated(domains$domain_code) || anyDuplicated(subdomains[c("domain_code","subdomain_code")]) ||
      nrow(domains)!=7L || nrow(subdomains)!=27L)
    stop("AEDAR hierarchy codes must map consistently to 7 domains and 27 subdomains",call.=FALSE)
  hierarchy <- hierarchy[order(hierarchy$source_order),,drop=FALSE]
  joined <- merge(hierarchy,gamme[,c("TYPEQU","GAMME"),drop=FALSE],by="TYPEQU",sort=FALSE)
  joined <- joined[match(hierarchy$TYPEQU,joined$TYPEQU),,drop=FALSE]
  joined$gamme_status <- ifelse(is.na(joined$GAMME),"absent",
    ifelse(trimws(joined$GAMME)=="Hors Gamme","hors_gamme","classified"))
  names(joined)[names(joined)=="label"] <- "LIB_TYPEQU"
  joined <- joined[,c("TYPEQU","LIB_TYPEQU","description","domain_code","domain_label","subdomain_code",
    "subdomain_label","GAMME","gamme_status","source_order"),drop=FALSE]
  rownames(joined) <- NULL
  joined
}

read_aedar_typequ_metadata_sources <- function(hierarchy_path, gamme_path) {
  if (!file.exists(hierarchy_path) || !file.exists(gamme_path))
    stop("Official AEDAR TYPEQU metadata sources are missing",call.=FALSE)
  html <- paste(readLines(hierarchy_path,warn=FALSE,encoding="UTF-8"),collapse="\n")
  tr <- gregexpr("(?s)<tr\\b[^>]*>.*?</tr>",html,perl=TRUE,ignore.case=TRUE)
  rows <- regmatches(html,tr)[[1L]]
  text_cell <- function(x) {
    x <- gsub("<[^>]*>","",x,perl=TRUE)
    x <- gsub("&nbsp;","\u00a0",x,fixed=TRUE)
    x <- gsub("&amp;","&",x,fixed=TRUE)
    x <- gsub("&quot;","\"",x,fixed=TRUE)
    x <- gsub("&#39;|&apos;","'",x,perl=TRUE)
    x <- gsub("&lt;","<",x,fixed=TRUE)
    x <- gsub("&gt;",">",x,fixed=TRUE)
    numeric <- gregexpr("&#(x[[:xdigit:]]+|[0-9]+);",x,perl=TRUE)
    tokens <- regmatches(x,numeric)[[1L]]
    for (token in tokens) {
      codepoint <- sub("^&#(x[[:xdigit:]]+|[0-9]+);$","\\1",token,perl=TRUE)
      value <- if(startsWith(codepoint,"x")) strtoi(sub("^x","",codepoint),16L) else as.integer(codepoint)
      if(!is.na(value)) x <- sub(token,intToUtf8(value),x,fixed=TRUE)
    }
    x
  }
  current_domain_code <- current_domain_label <- current_subdomain_code <- current_subdomain_label <- NA_character_
  records <- vector("list",length(rows)); n <- 0L
  for (row in rows) {
    cell_matches <- gregexpr("(?s)<td[^>]*>.*?</td>",row,perl=TRUE,ignore.case=TRUE)
    cells <- regmatches(row,cell_matches)[[1L]]
    if(length(cells)<3L) next
    attributes <- sub("(?s)^<td([^>]*)>.*$","\\1",cells[[1L]],perl=TRUE,ignore.case=TRUE)
    level <- as.integer(sub(".*indentlevel=['\"]?([0-9]+)['\"]?.*","\\1",attributes,perl=TRUE))
    if(is.na(level)) next
    cell_value <- function(cell) text_cell(sub("(?s)^<td[^>]*>(.*)</td>$","\\1",cell,perl=TRUE,ignore.case=TRUE))
    code <- trimws(cell_value(cells[[1L]])); label <- cell_value(cells[[2L]])
    description <- cell_value(cells[[3L]])
    if (level==1L) { current_domain_code <- code; current_domain_label <- label }
    if (level==2L) { current_subdomain_code <- code; current_subdomain_label <- label }
    if (level==3L) {
      n <- n+1L
      records[[n]] <- data.frame(TYPEQU=code,label=label,description=description,
        domain_code=current_domain_code,domain_label=current_domain_label,
        subdomain_code=current_subdomain_code,subdomain_label=current_subdomain_label,
        source_order=n,stringsAsFactors=FALSE)
    }
  }
  hierarchy <- if(n) do.call(rbind,records[seq_len(n)]) else data.frame()
  gamme <- readxl::read_excel(gamme_path,sheet=AEDAR_TYPEQU_GAMME_SHEET,
    col_types="text",skip=4,.name_repair="minimal")
  required <- c("TYPEQU_REGROUPEMENT","TYPEQU","LIBELLE_TYPEQU","GAMME","SDOM",
    "LIBELLE_SDOM","DOM","LIBELLE_DOM")
  if (!all(required %in% names(gamme))) stop("Official AEDAR gamme sheet has an unexpected header",call.=FALSE)
  if (nrow(gamme)!=AEDAR_TYPEQU_REGISTRY_COUNT || anyNA(gamme$TYPEQU) ||
      any(!nzchar(gamme$TYPEQU)) || anyDuplicated(gamme$TYPEQU))
    stop("Official AEDAR gamme sheet must contain exactly 235 unique individual TYPEQU rows",call.=FALSE)
  # Deliberately retain individual TYPEQU and its label; the regroupement field
  # is validated as present but is never used for the metadata join.
  gamme <- as.data.frame(gamme[,required,drop=FALSE],stringsAsFactors=FALSE)
  if (anyDuplicated(gamme$TYPEQU)) stop("Official AEDAR gamme sheet duplicates individual TYPEQU",call.=FALSE)
  list(hierarchy=hierarchy,gamme=gamme)
}

validate_aedar_published_typequ_metadata <- function(metadata) {
  required <- c("TYPEQU","LIB_TYPEQU","domain_code","domain_label","subdomain_code",
    "subdomain_label","description","GAMME","gamme_status","source_order")
  if (!is.data.frame(metadata) || !all(required %in% names(metadata)) || nrow(metadata)!=AEDAR_TYPEQU_REGISTRY_COUNT ||
      anyDuplicated(metadata$TYPEQU) || anyDuplicated(metadata$source_order) ||
      !setequal(metadata$TYPEQU,read_aedar_typequ_registry()$TYPEQU) ||
      !identical(sort(as.integer(metadata$source_order)),seq_len(AEDAR_TYPEQU_REGISTRY_COUNT)))
    stop("AEDAR publication TYPEQU metadata is incomplete or duplicated",call.=FALSE)
  registry <- read_aedar_typequ_registry()
  expected <- registry$LIB_TYPEQU[match(metadata$TYPEQU,registry$TYPEQU)]
  if (anyNA(metadata$LIB_TYPEQU) || any(!compare_aedar_typequ_labels_for_validation(metadata$LIB_TYPEQU,
      expected,metadata$TYPEQU)))
    stop("AEDAR publication TYPEQU label differs from the canonical registry",call.=FALSE)
  required_text <- c("LIB_TYPEQU","description","domain_code","domain_label","subdomain_code","subdomain_label","gamme_status")
  empty_text <- vapply(metadata[required_text],function(column)
    is.na(column) | !nzchar(trimws(as.character(column))),logical(nrow(metadata)))
  if (any(empty_text) ||
      any(!metadata$gamme_status %in% c("classified","hors_gamme","absent")) ||
      any((metadata$gamme_status=="absent") != is.na(metadata$GAMME)) ||
      any((metadata$gamme_status=="hors_gamme") != (!is.na(metadata$GAMME) & trimws(metadata$GAMME)=="Hors Gamme")))
    stop("AEDAR publication TYPEQU gamme state is inconsistent with its source value",call.=FALSE)
  if (length(unique(metadata$domain_code))!=7L ||
      length(unique(paste(metadata$domain_code,metadata$subdomain_code,sep="\r")))!=27L)
    stop("AEDAR publication TYPEQU hierarchy must contain 7 domains and 27 subdomains",call.=FALSE)
  domains <- unique(metadata[c("domain_code","domain_label")])
  subdomains <- unique(metadata[c("domain_code","domain_label","subdomain_code","subdomain_label")])
  if (anyDuplicated(domains$domain_code) || anyDuplicated(subdomains[c("domain_code","subdomain_code")]))
    stop("AEDAR publication TYPEQU parent codes have conflicting labels",call.=FALSE)
  metadata
}

download_aedar_typequ_metadata <- function(raw_dir=file.path("data","raw"),download=utils::download.file,
                                           resources=AEDAR_TYPEQU_METADATA_RESOURCES) {
  dir.create(raw_dir,recursive=TRUE,showWarnings=FALSE)
  required <- c("url","filename","sha256")
  if (!is.data.frame(resources) || !all(required %in% names(resources)) || anyNA(resources[required]) ||
      any(!grepl("^[0-9a-fA-F]{64}$",resources$sha256)) || anyDuplicated(resources$filename))
    stop("AEDAR metadata source registry is malformed",call.=FALSE)
  paths <- file.path(raw_dir,resources$filename)
  for(i in seq_along(paths)) {
    if(file.exists(paths[[i]])) {
      verify_aedar_typequ_metadata_hash(paths[[i]],resources$sha256[[i]],resources$filename[[i]])
      next
    }
    # #1381 : téléchargement + vérification dans le temporaire de staging
    # (hors raw, même volume) via l'écrivain atomique unique — plus de .part.
    ecrire_atomique(function(temporaire) {
      download(resources$url[[i]],temporaire,mode="wb",quiet=TRUE)
      verify_aedar_typequ_metadata_hash(temporaire,resources$sha256[[i]],resources$filename[[i]])
    },paths[[i]],staging=dossier_staging_cache(raw_dir),refuser_si_existe=TRUE)
  }
  stats::setNames(paths,resources$filename)
}

project_aedar_typequ_metadata <- function(hierarchy_path,gamme_path,registry=read_aedar_typequ_registry()) {
  sources <- read_aedar_typequ_metadata_sources(hierarchy_path,gamme_path)
  validate_aedar_typequ_metadata(registry,sources$hierarchy,sources$gamme)
}
AEDAR_AGGREGATE_MEASURES <- as.vector(unlist(lapply(c(5,10,15,20), function(m)
  unlist(lapply(c("walk","transit","transit_gain","bike_lts2","bike_lts4","car"), function(mode)
    paste0("count_",m,"_",mode,"_",c("share","min","max",paste0("decile",1:9),"mean")))))))

# Producer bindings for the registry-wide readings. This mirrors
# api/aedar_models.py's AEDAR_AGGREGATE_READINGS identities directly from the
# source coordinates; transit_gain is deliberately not an aggregate reading.
aedar_aggregate_reading_bindings <- function() {
  modes <- c("walk","transit","bike_lts2","bike_lts4","car")
  coordinates <- expand.grid(mode=modes,horizon=c(5L,10L,15L,20L),
    kind=c("diversity","volume"),stringsAsFactors=FALSE)
  coordinates$measure <- ifelse(coordinates$mode=="car"&coordinates$horizon==15L,
    ifelse(coordinates$kind=="diversity","meanDiversity","meanVolume"),
    paste0(coordinates$mode,coordinates$horizon,ifelse(coordinates$kind=="diversity","Diversity","Volume")))
  coordinates$underlying <- paste0("count_",coordinates$horizon,"_",coordinates$mode,"_",
    ifelse(coordinates$kind=="diversity","share","mean"))
  coordinates[c("measure","underlying")]
}

# Pure territory-grain projection over validated TYPEQU facts. It deliberately
# returns no fabricated indicator/TYPEQU coordinate: measure is the producer's
# existing registry-wide reading identity.
project_aedar_territory_summary <- function(facts,source,
    bindings=aedar_aggregate_reading_bindings(),registry_size=AEDAR_TYPEQU_REGISTRY_COUNT) {
  required <- c("territory_type","territory_id","TYPEQU","n_addresses","n_observed",
    "coverage_status",unique(bindings$underlying))
  if(!is.data.frame(facts)||!all(required%in%names(facts))||
     !is.data.frame(bindings)||!setequal(names(bindings),c("measure","underlying"))||
     anyDuplicated(bindings$measure)||anyDuplicated(bindings$underlying)||nrow(bindings)!=40L||
     !is.list(source)||!all(c("source_id","vintage","url","licence","attribution",
       "reference_date","publication_date")%in%names(source)))
    stop("AEDAR territory summary requires validated facts and the complete 40-reading binding",call.=FALSE)
  keys <- unique(facts[c("territory_type","territory_id")])
  if(!nrow(keys)) return(data.frame())
  # Index the fact rows once. The legacy projector filtered the complete fact
  # table once per territory (298k × 1268 scans); direct row indices keep the
  # same first-seen territory order without materializing a territory data.frame.
  row_key <- cle_territoire(facts$territory_type,facts$territory_id)
  key_order <- cle_territoire(keys$territory_type,keys$territory_id)
  groupes <- split(seq_len(nrow(facts)),match(row_key,key_order))
  underlying_columns <- unique(bindings$underlying)
  n_bindings <- nrow(bindings)
  n_out <- nrow(keys)*n_bindings
  values_out <- rep(NA_real_,n_out)
  status_out <- rep("unavailable",n_out)
  typequ_out <- rep(NA_integer_,n_out)
  address_support <- vector("list",nrow(keys))
  observed_support <- vector("list",nrow(keys))
  coverage_support <- vector("list",nrow(keys))
  for(k in seq_len(nrow(keys))) {
    indices <- groupes[[as.character(k)]]
    n_rows <- length(indices)
    addresses <- facts$n_addresses[indices]
    observed <- facts$n_observed[indices]
    coverage <- facts$coverage_status[indices]
    complete <- n_rows==registry_size && !anyDuplicated(facts$TYPEQU[indices])
    address_support[[k]] <- if(n_rows && !anyNA(addresses) &&
        length(unique(addresses))==1L) addresses[[1L]] else NA_real_
    observed_support[[k]] <- if(any(!is.na(observed))) sum(observed,na.rm=TRUE) else NA_real_
    coverage_support[[k]] <- if(n_rows && !anyNA(coverage) &&
        length(unique(coverage))==1L) coverage[[1L]] else NA_character_
    common_supported <- complete && all(coverage=="covered") &&
      length(unique(addresses))==1L && addresses[[1L]]>0 &&
      all(is.finite(observed)) && all(observed>=0 & observed<=addresses)
    values <- vapply(underlying_columns,function(column)
      as.numeric(facts[[column]][indices]),numeric(n_rows))
    if(n_rows==1L) values <- matrix(values,nrow=1L,
      dimnames=list(NULL,underlying_columns))
    for(i in seq_len(n_bindings)) {
      underlying <- bindings$underlying[[i]]
      reading <- values[,match(underlying,underlying_columns)]
      supported <- common_supported && all(is.finite(reading)) &&
        all(reading>=0) && (!endsWith(underlying,"_share") || all(reading<=1))
      position <- (k-1L)*n_bindings+i
      if(supported) {
        values_out[[position]] <- sum(reading)
        status_out[[position]] <- "available"
        typequ_out[[position]] <- n_rows
      }
    }
  }
  data.frame(territory_type=rep(keys$territory_type,each=n_bindings),
    territory_id=rep(keys$territory_id,each=n_bindings),
    measure=rep(bindings$measure,times=nrow(keys)),value=values_out,status=status_out,
    n_typequ=typequ_out,
    # unlist preserves the legacy rbind coercion (integer support stays integer;
    # an NA_real_ support value coerces the complete column to numeric).
    n_addresses=unlist(lapply(address_support,function(x) rep(x,n_bindings)),use.names=FALSE),
    # Preserve the established API support law: n_observed sums observed
    # territory × TYPEQU coordinates and can exceed the address denominator.
    n_observed=unlist(lapply(observed_support,function(x) rep(x,n_bindings)),use.names=FALSE),
    coverage_status=unlist(lapply(coverage_support,function(x) rep(x,n_bindings)),use.names=FALSE),
    source_id=source$source_id,vintage=source$vintage,source_url=source$url,
    licence=source$licence,attribution=source$attribution,
    reference_date=source$reference_date,publication_date=source$publication_date,
    stringsAsFactors=FALSE)
}

AEDAR_SOURCE_RESOURCES <- data.frame(
  kind=c(rep("address",6),rep("aggregate",4),"documentation"),
  mode=c("walk","transit_gain","transit","car","bike_lts4","bike_lts2",rep(NA_character_,5)),
  level=c(rep(NA_character_,6),AEDAR_AGGREGATE_LEVELS,NA_character_),
  url=c(
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152047/address-walk-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-151951/address-transit-gain-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-151815/address-transit-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-145712/address-car-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-145246/address-bike-lts4-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-145136/address-bike-lts2-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152133/aggregates-commune-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152216/aggregates-epci-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152158/aggregates-departement-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152247/aggregates-region-53-2026v1.parquet",
    "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-145023/aedar-doc-2026v1.pdf"),
  filename=c("address-walk-53-2026v1.parquet","address-transit-gain-53-2026v1.parquet",
    "address-transit-53-2026v1.parquet","address-car-53-2026v1.parquet",
    "address-bike-lts4-53-2026v1.parquet","address-bike-lts2-53-2026v1.parquet",
    paste0("aggregates-",AEDAR_AGGREGATE_LEVELS,"-53-2026v1.parquet"),"aedar-doc-2026v1.pdf"),
  sha1=c("34577f08beee9a11f38ea12a04430ed8702be175","f722d510f2c6565d5622def99d4f6fb843e376aa",
    "a44261ca5b75c29a06d9e833e5a9d9ceccfb21b8","0797dd3272450c69a5a8b6660e079b333843c826",
    "8a09890d0ab2b0c8efcd945a42df73daa81be83a","b0e987acc0ceebec6755452c7941fd198080bcee",
    "d1ab2520d0a259a97033f18133d4b953cce936f3","b5ef57a9de77cd471447597552d09ad9531a9d74",
    "d8a525355eee9719f0253e4cdb22cc523114f45a","c0e080c110de68a0dcddaad0e20a4a001c46965f",
    "e42a0618416db83280344b57bbbf22e2f4551f7e"),
  published_on=rep("2026-09-30",11), stringsAsFactors=FALSE)

AEDAR_ADDRESS_SOURCE_MODES <- AEDAR_SOURCE_RESOURCES$mode[AEDAR_SOURCE_RESOURCES$kind=="address"]
AEDAR_ADDRESS_SOURCE_COLUMNS <- stats::setNames(lapply(AEDAR_ADDRESS_SOURCE_MODES,function(mode) {
  suffix<-if(mode%in%c("transit","transit_gain")) paste0(mode,"_p1") else mode
  paste0("count_",c(5,10,15,20),"_",suffix)
}),AEDAR_ADDRESS_SOURCE_MODES)

# Vectorised per-(group, TYPEQU) statistics for one histogram batch. The
# arithmetic mirrors the former per-key loop (integer address counts) but runs
# as one grouped computation per batch: no loop over keys and no row-by-row
# data-frame writes.
.aedar_preset_histogram_statistics <- function(hist,group_column,measure_stem,
    denominators,suffixes,transit_gain) {
  if(!nrow(hist)) return(NULL)
  stat_columns<-paste0(measure_stem,"_",suffixes)
  key_all<-paste(hist[[group_column]],hist$TYPEQU,sep="\r")
  key_names<-unique(key_all)
  key_index<-match(key_all,key_names)
  n<-as.numeric(denominators[key_names])
  valid<-!is.na(n)&n>0
  empty_stats<-matrix(NA_real_,nrow=length(key_names),ncol=length(stat_columns),
    dimnames=list(NULL,stat_columns))
  # Uncovered groups (n == 0) are excluded from the shared cumulative curve:
  # their implicit zero weight would be negative and shift every later key's
  # quantile ranks. They receive NA statistics, exactly like the former
  # per-key loop. Only valid keys enter the weighted order statistic below.
  active<-valid[key_index]
  if(!any(active)) return(list(key=key_names,stats=empty_stats))
  value<-as.numeric(hist$value)[active]; weight<-as.numeric(hist$n)[active]
  key_active<-key_all[active]
  ord<-order(key_active,value)
  key_active<-key_active[ord]; value<-value[ord]; weight<-weight[ord]
  blocks<-rle(key_active)
  ends<-cumsum(blocks$lengths); starts<-ends-blocks$lengths+1L
  active_keys<-blocks$values
  n_active<-as.numeric(denominators[active_keys])
  cumulative_weight<-cumsum(weight)
  previous_end<-c(0,cumulative_weight[ends[-length(ends)]])
  observed<-cumulative_weight[ends]-previous_end
  zeros<-n_active-observed
  cumulative_value_weight<-cumsum(value*weight)
  value_weight_sum<-cumulative_value_weight[ends]-
    c(0,cumulative_value_weight[ends[-length(ends)]])
  cumulative_positive<-cumsum(weight*(value>0))
  positive_sum<-cumulative_positive[ends]-
    c(0,cumulative_positive[ends[-length(ends)]])
  cumulative_nonzero<-cumsum(weight*(value!=0))
  nonzero_sum<-cumulative_nonzero[ends]-
    c(0,cumulative_nonzero[ends[-length(ends)]])
  min_value<-value[starts]; max_value<-value[ends]
  # Rebuild the weighted order statistic including the implicit zeros, then
  # read every type-7 quantile from one global cumulative curve.
  all_key<-c(key_active,active_keys); all_value<-c(value,rep(0,length(active_keys)))
  all_weight<-c(weight,zeros)
  ord2<-order(all_key,all_value)
  all_key<-all_key[ord2]; all_value<-all_value[ord2]; all_weight<-all_weight[ord2]
  blocks2<-rle(all_key); ends2<-cumsum(blocks2$lengths)
  cumulative_all<-cumsum(all_weight)
  offset<-c(0,cumulative_all[ends2[-length(ends2)]])
  probs<-seq(.1,.9,.1)
  h<-1+outer(n_active-1,probs)
  lo<-floor(h); fraction<-h-lo
  hi<-lo+ifelse(fraction>0&lo<n_active,1,0)
  rank_lo<-offset+lo; rank_hi<-offset+hi
  at_lo<-matrix(all_value[findInterval(as.vector(rank_lo)-0.5,cumulative_all)+1L],
    nrow=length(active_keys),ncol=length(probs))
  at_hi<-matrix(all_value[findInterval(as.vector(rank_hi)-0.5,cumulative_all)+1L],
    nrow=length(active_keys),ncol=length(probs))
  quantiles<-at_lo+fraction*(at_hi-at_lo)
  colnames(quantiles)<-paste0("decile",1:9)
  stats<-cbind(
    share=if(transit_gain) nonzero_sum/n_active else positive_sum/n_active,
    min=ifelse(zeros>0,0,min_value),
    max=ifelse(zeros>0,pmax(0,max_value),max_value),
    quantiles,
    mean=value_weight_sum/n_active)
  colnames(stats)<-stat_columns
  empty_stats[match(active_keys,key_names),]<-stats
  list(key=key_names,stats=empty_stats)
}

# Build one AEDAR preset pooled aggregate directly from the address-grain
# sources, grouped by the commune -> group crosswalk for `preset`. Density-class
# and littoral differ only in their crosswalk and preset name: every heavy pass
# (value histograms, duplicate check, observed addresses) is bounded by TYPEQU
# batches, so peak memory depends on the batch size, not the source file size.
# reference_prefix names the provenance columns (<prefix>_reference_*); it
# defaults to the preset name and is "density" for the density_class preset.
build_aedar_preset_aggregate <- function(mode_paths,origins_path,crosswalk,preset,
    reference_identity,reference_sha256,reference_vintage,output_path,
    typequ_batch_size=10L,reference_prefix=preset,verify_hashes=TRUE) {
  if(!is.character(mode_paths)||is.null(names(mode_paths))||
     !setequal(names(mode_paths),AEDAR_ADDRESS_SOURCE_MODES)||anyDuplicated(names(mode_paths)))
    stop("All six registered AEDAR address-mode resources are required",call.=FALSE)
  mode_paths<-mode_paths[AEDAR_ADDRESS_SOURCE_MODES]
  if(!is.character(preset)||length(preset)!=1L||is.na(preset)||
     !grepl("^[a-z][a-z0-9_]*$",preset))
    stop("AEDAR preset aggregate requires a preset name",call.=FALSE)
  if(!is.numeric(typequ_batch_size)||length(typequ_batch_size)!=1L||is.na(typequ_batch_size)||
     typequ_batch_size<1L)
    stop("AEDAR preset aggregate requires a positive TYPEQU batch size",call.=FALSE)
  typequ_batch_size<-as.integer(typequ_batch_size)
  if(length(reference_identity)!=1L||is.na(reference_identity)||!nzchar(reference_identity)||
     length(reference_sha256)!=1L||is.na(reference_sha256)||!grepl("^[0-9a-fA-F]{64}$",reference_sha256)||
     length(reference_vintage)!=1L||is.na(reference_vintage)||!nzchar(reference_vintage))
    stop("AEDAR preset aggregate requires the pinned local reference identity",call.=FALSE)
  code_column<-paste0(preset,"_code")
  label_column<-paste0(preset,"_label")
  reference_column<-paste0(reference_prefix,"_reference")
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE))%in%
     tolower(normalizePath(c(unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR preset output must not overwrite an address input",call.=FALSE)
  required_crosswalk<-c("code_insee",code_column,label_column)
  if(!is.data.frame(crosswalk)||!all(required_crosswalk%in%names(crosswalk)))
    stop("Invalid commune-to-preset reference crosswalk",call.=FALSE)
  crosswalk<-as.data.frame(crosswalk[required_crosswalk],stringsAsFactors=FALSE)
  for(column in required_crosswalk) crosswalk[[column]]<-as.character(crosswalk[[column]])
  if(!nrow(crosswalk)||anyNA(crosswalk)||any(!nzchar(as.matrix(crosswalk)))||
     anyDuplicated(crosswalk$code_insee))
    stop("Commune-to-preset crosswalk must be complete and unique",call.=FALSE)
  labels_by_group<-split(crosswalk[[label_column]],crosswalk[[code_column]])
  if(any(vapply(labels_by_group,function(x) length(unique(x))!=1L,logical(1))))
    stop("Preset group codes must each have one authoritative label",call.=FALSE)
  resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE)) %in%
      tolower(normalizePath(c(file.path(dirname(output_path),AEDAR_AGGREGATE_RESOURCES$filename),unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR preset output cannot overwrite a registered input aggregate or address source",call.=FALSE)
  for(i in seq_along(mode_paths)) {
    if(!file.exists(mode_paths[[i]])) stop(paste("Registered AEDAR address source is missing:",names(mode_paths)[[i]]),call.=FALSE)
    if(verify_hashes) verify_aedar_source_hash(mode_paths[[i]],resources$sha1[match(names(mode_paths)[[i]],resources$mode)])
  }
  if(!file.exists(origins_path)) stop("Configured AEDAR address-origin spine is missing",call.=FALSE)
  if(!requireNamespace("arrow",quietly=TRUE)) stop("arrow is required for AEDAR preset aggregation",call.=FALSE)
  spine<-as.data.frame(arrow::read_parquet(origins_path, col_select=c("address_id","code_insee")),stringsAsFactors=FALSE)
  spine$address_id<-as.character(spine$address_id); spine$code_insee<-as.character(spine$code_insee)
  if(!nrow(spine)||anyNA(spine)||any(!nzchar(spine$address_id))||any(!nzchar(spine$code_insee))||anyDuplicated(spine[c("code_insee","address_id")]))
    stop("AEDAR address-origin spine violates its complete unique identity contract",call.=FALSE)
  if(any(!spine$code_insee%in%crosswalk$code_insee)) stop("Address-origin commune is absent from preset crosswalk",call.=FALSE)
  group_join<-data.frame(code_insee=crosswalk$code_insee,
    .group_code=crosswalk[[code_column]],.group_label=crosswalk[[label_column]],
    stringsAsFactors=FALSE)
  denoms<-as.data.frame(dplyr::count(dplyr::inner_join(spine,group_join,by="code_insee"),
    .group_code,.group_label,name="n_addresses"))
  axis<-read_aedar_typequ_registry()[c("TYPEQU","LIB_TYPEQU")]
  groups<-unique(crosswalk[c(code_column,label_column)])
  out<-merge(groups,axis,by=NULL,sort=FALSE)
  denoms_merge<-denoms
  names(denoms_merge)[names(denoms_merge)==".group_code"]<-code_column
  names(denoms_merge)[names(denoms_merge)==".group_label"]<-label_column
  out<-merge(out,denoms_merge,by=c(code_column,label_column),all.x=TRUE,sort=FALSE)
  out$n_addresses[is.na(out$n_addresses)]<-0L
  out$territory_type<-preset; out$territory_id<-out[[code_column]]
  out$n_observed<-0L; out$coverage_status<-ifelse(out$n_addresses>0,"covered","uncovered_no_address_origins")
  suffixes<-c("share","min","max",paste0("decile",1:9),"mean")
  for(measure in AEDAR_AGGREGATE_MEASURES) out[[measure]]<-NA_real_
  input_hashes<-c(stats::setNames(vapply(mode_paths,sha256_aedar_file,character(1)),paste0("mode:",names(mode_paths))),
    address_origins=sha256_aedar_file(origins_path),
    stats::setNames(tolower(reference_sha256),reference_column))
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  input_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  out_key<-paste(out[[code_column]],out$TYPEQU,sep="\r")
  denominators<-stats::setNames(as.numeric(out$n_addresses),out_key)
  typequ_batches<-split(axis$TYPEQU,ceiling(seq_along(axis$TYPEQU)/typequ_batch_size))
  # The registry guard is bounded (235 distinct values), never a row-level scan.
  mode_datasets<-stats::setNames(lapply(AEDAR_ADDRESS_SOURCE_MODES,function(mode)
    arrow::open_dataset(mode_paths[[mode]],format="parquet")),AEDAR_ADDRESS_SOURCE_MODES)
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    types<-mode_datasets[[mode]] |> dplyr::select(TYPEQU) |> dplyr::distinct() |> dplyr::collect()
    if(anyNA(types$TYPEQU)||any(!as.character(types$TYPEQU)%in%axis$TYPEQU))
      stop(paste("AEDAR source mode has TYPEQU outside the pinned registry:",mode),call.=FALSE)
  }
  source_modes<-setdiff(AEDAR_ADDRESS_SOURCE_MODES,"transit_gain")
  observed_dataset<-arrow::open_dataset(unname(mode_paths[source_modes]),format="parquet")
  spine_arrow<-arrow::arrow_table(data.frame(code_insee=spine$code_insee,
    cle_interop_adr=spine$address_id,.__origin=TRUE,stringsAsFactors=FALSE))
  for(batch_index in seq_along(typequ_batches)) {
    typequ_batch<-typequ_batches[[batch_index]]
    for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
      columns<-AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]]
      # ONE bounded scan per (mode, batch): every count-column histogram and
      # the duplicate check are computed from the same collected batch, so the
      # number of source scans no longer multiplies by the count columns.
      batch_data<-mode_datasets[[mode]] |>
        dplyr::filter(.data$TYPEQU%in%typequ_batch) |>
        dplyr::select(code_insee,cle_interop_adr,TYPEQU,dplyr::all_of(columns)) |>
        dplyr::collect()
      batch_data<-as.data.frame(batch_data,stringsAsFactors=FALSE)
      if(nrow(batch_data)) {
        if(anyNA(batch_data[c("code_insee","cle_interop_adr","TYPEQU")])||
           anyDuplicated(batch_data[c("code_insee","cle_interop_adr","TYPEQU")]))
          stop(paste("AEDAR source mode has duplicate address/TYPEQU keys:",mode),call.=FALSE)
        group_index<-match(batch_data$code_insee,group_join$code_insee)
        if(anyNA(group_index)||any(!as.character(batch_data$TYPEQU)%in%axis$TYPEQU))
          stop("Address mode contains unknown preset or TYPEQU keys",call.=FALSE)
        batch_data$.group_code<-group_join$.group_code[group_index]
      } else {
        batch_data$.group_code<-character()
      }
      for(source_column in columns) {
        stem<-sub("_p1$","",source_column)
        metric<-sub(paste0("_",mode,"$"),"",stem)
        measure_stem<-paste0(metric,"_",mode)
        values<-batch_data[[source_column]]
        keep<-!is.na(values)
        if(any(keep)) {
          value_hist<-as.data.frame(dplyr::count(data.frame(
            .group_code=batch_data$.group_code[keep],
            TYPEQU=batch_data$TYPEQU[keep],
            value=values[keep],stringsAsFactors=FALSE),
            .group_code,TYPEQU,value,name="n"))
        } else {
          value_hist<-data.frame(.group_code=character(),TYPEQU=character(),
            value=numeric(),n=integer(),stringsAsFactors=FALSE)
        }
        statistics<-.aedar_preset_histogram_statistics(value_hist,".group_code",
          measure_stem,denominators,suffixes,transit_gain=mode=="transit_gain")
        if(!is.null(statistics)) {
          rows<-match(statistics$key,out_key)
          out[rows,colnames(statistics$stats)]<-statistics$stats
        }
      }
    }
    observed<-observed_dataset |>
      dplyr::select(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::filter(.data$TYPEQU%in%typequ_batch) |>
      dplyr::distinct(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::left_join(spine_arrow,by=c("code_insee","cle_interop_adr")) |>
      dplyr::left_join(dplyr::select(group_join,code_insee,.group_code),by="code_insee") |>
      dplyr::group_by(.group_code,TYPEQU) |>
      dplyr::summarise(n_observed=dplyr::n(),n_invalid=sum(is.na(.data$.__origin)),.groups="drop") |>
      dplyr::collect()
    if(any(observed$n_invalid>0L)||anyNA(observed$.group_code))
      stop("AEDAR observed address/TYPEQU union contains keys outside the address-origin spine or preset crosswalk",call.=FALSE)
    observed_key<-paste(observed$.group_code,observed$TYPEQU,sep="\r")
    rows<-match(observed_key,out_key)
    out$n_observed[rows]<-observed$n_observed
    cat("[aedar-",preset,"] observed TYPEQU batch ",batch_index,"/",length(typequ_batches)," complete\n",sep="")
  }
  for(m in AEDAR_AGGREGATE_MEASURES) {
    if(!m%in%names(out)) out[[m]]<-NA_real_
    covered_missing<-out$coverage_status=="covered" & is.na(out[[m]])
    out[[m]][covered_missing]<-0
  }
  out$source_snapshot_id<-AEDAR_AGGREGATE_VINTAGE
  out[[paste0(reference_prefix,"_reference_identity")]]<-reference_identity
  out[[paste0(reference_prefix,"_reference_sha256")]]<-tolower(reference_sha256)
  out[[paste0(reference_prefix,"_reference_vintage")]]<-reference_vintage
  out$input_content_version<-input_version; out$input_identity<-input_identity
  out<-out[c("territory_type","territory_id",code_column,label_column,"TYPEQU","LIB_TYPEQU",
    "n_addresses","n_observed","coverage_status",AEDAR_AGGREGATE_MEASURES,"source_snapshot_id",
    paste0(reference_prefix,"_reference_identity"),paste0(reference_prefix,"_reference_sha256"),
    paste0(reference_prefix,"_reference_vintage"),"input_content_version","input_identity")]
  out$content_version<-paste(as.character(openssl::sha256(serialize(out,NULL))),collapse="")
  dir.create(dirname(output_path),recursive=TRUE,showWarnings=FALSE)
  # #1381 : l'écrivain atomique unique remplace le .part local (écriture +
  # relecture de validation dans le temporaire, installation par rename).
  ecrire_atomique(function(temporaire) {
    arrow::write_parquet(out,temporaire); check<-as.data.frame(arrow::read_parquet(temporaire),stringsAsFactors=FALSE)
    if(nrow(check)!=nrow(groups)*nrow(axis)||!all(AEDAR_AGGREGATE_MEASURES%in%names(check))||
       anyDuplicated(check[c(code_column,"TYPEQU")])||
       any(vapply(split(check$TYPEQU,check[[code_column]]),function(x)!setequal(x,axis$TYPEQU),logical(1))))
      stop(paste("Generated AEDAR",preset,"artifact failed complete-schema validation"),call.=FALSE)
  },output_path)
  out
}

sha256_aedar_file <- function(path) {
  # One implementation of sha256-of-file: sha256_fichier (ecriture_fichiers.R).
  sha256_fichier(path)
}

read_aedar_density_reference <- function(path=file.path("data","raw",MANIFEST_CLASSES_DENSITE[["fichier"]][[1L]])) {
  manifest<-MANIFEST_CLASSES_DENSITE
  expected_hash<-manifest[["sha256"]][[1L]]
  actual_hash<-sha256_aedar_file(path)
  if(!identical(tolower(actual_hash),tolower(expected_hash)))
    stop("Pinned local commune-density source checksum mismatch",call.=FALSE)
  classes<-lire_classes_densite(path)
  registry<-registre_classes_densite()
  class_index<-match(as.character(classes[["DENS7"]]),registry[["classe_densite_code"]])
  if(anyNA(class_index)||anyNA(classes[["CODGEO"]])||anyNA(classes[["LIBDENS7"]])||
     any(as.character(classes[["LIBDENS7"]])!=registry[["classe_densite_libelle_insee"]][class_index])||
     anyDuplicated(classes[["CODGEO"]]))
    stop("Local commune-density source disagrees with the authoritative class registry",call.=FALSE)
  crosswalk<-data.frame(code_insee=as.character(classes[["CODGEO"]]),
    density_class_code=as.character(classes[["DENS7"]]),
    density_class_label=as.character(registry[["classe_densite_libelle_public"]][class_index]),
    stringsAsFactors=FALSE)
  labels<-split(crosswalk$density_class_label,crosswalk$density_class_code)
  if(!setequal(unique(crosswalk$density_class_code),registry[["classe_densite_code"]])||
     any(vapply(labels,function(x)length(unique(x))!=1L,logical(1))))
    stop("Local commune-density source does not cover the registered classes consistently",call.=FALSE)
  list(crosswalk=crosswalk,identity=manifest[["id"]][[1L]],sha256=tolower(actual_hash),
    vintage=manifest[["vintage"]][[1L]],path=normalizePath(path,winslash="/",mustWork=TRUE))
}

read_aedar_littoral_reference <- function(path=file.path("data","raw",MANIFEST_CLASSES_LITTORAL[["fichier"]][[1L]]),
    communes=NULL) {
  manifest<-MANIFEST_CLASSES_LITTORAL
  expected_hash<-manifest[["sha256"]][[1L]]
  actual_hash<-sha256_aedar_file(path)
  if(!identical(tolower(actual_hash),tolower(expected_hash)))
    stop("Pinned DREAL littoral source checksum mismatch",call.=FALSE)
  source<-lire_classes_littoral(path)
  if(is.null(communes)) {
    universe<-system.file("extdata","population_communes_2023.csv",package="lusk")
    if(!nzchar(universe)||!file.exists(universe)) universe<-file.path("inst","extdata","population_communes_2023.csv")
    if(!file.exists(universe)) stop("Canonical commune universe is required for the littoral complement",call.=FALSE)
    population<-readr::read_csv(universe,col_types=readr::cols(.default=readr::col_character()),
      show_col_types=FALSE,progress=FALSE)
    communes<-as.character(population[[if("code_insee"%in%names(population)) "code_insee" else names(population)[[1L]]]])
  }
  crosswalk<-construire_crosswalk_littoral(source,communes)
  # Bind to the builder's declared output contract (#1150), never to a second
  # hardcoded list: a rename at the builder seam fails here. The served C/NC
  # contract (code_insee / littoral_code / littoral_label) is derived from the
  # builder's columns; the label is presentation, not a source classification.
  if(!is.data.frame(crosswalk)||!all(CROSSWALK_LITTORAL_COLUMNS%in%names(crosswalk)))
    stop("Commune-to-littoral builder returned an unexpected crosswalk contract",call.=FALSE)
  codes<-as.character(crosswalk[[CROSSWALK_LITTORAL_COLUMNS[[1L]]]])
  statuts<-as.character(crosswalk[[CROSSWALK_LITTORAL_COLUMNS[[2L]]]])
  if(anyNA(codes)||anyNA(statuts)||anyDuplicated(codes)||
     any(!statuts%in%CLASSES_LITTORAL_DOMAINE))
    stop("Commune-to-littoral crosswalk has an invalid C/NC classification",call.=FALSE)
  served<-data.frame(code_insee=codes,littoral_code=statuts,
    littoral_label=ifelse(statuts=="C","Littoral","Non littoral"),stringsAsFactors=FALSE)
  list(crosswalk=served,
    identity=manifest[["id"]][[1L]],sha256=tolower(actual_hash),
    vintage=manifest[["vintage"]][[1L]],path=normalizePath(path,winslash="/",mustWork=TRUE))
}

# ONE setup for every AEDAR preset caller. It ties the preset to its pinned
# reference and to the output provenance prefix (density_class -> "density"),
# so the build scripts and the acceptance script cannot drift apart.
aedar_preset_inputs <- function(preset,raw_dir=file.path("data","raw")) {
  if(!is.character(preset)||length(preset)!=1L||is.na(preset)||!nzchar(preset))
    stop("AEDAR preset inputs require a preset name",call.=FALSE)
  resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
  mode_paths<-stats::setNames(file.path(raw_dir,resources$filename),resources$mode)
  origins_path<-aedar_address_origin_path(raw_dir)
  if(identical(preset,"density_class")) {
    reference<-read_aedar_density_reference(file.path(raw_dir,MANIFEST_CLASSES_DENSITE[["fichier"]][[1L]]))
    reference_prefix<-"density"
  } else if(identical(preset,"littoral")) {
    reference<-read_aedar_littoral_reference(file.path(raw_dir,MANIFEST_CLASSES_LITTORAL[["fichier"]][[1L]]))
    reference_prefix<-"littoral"
  } else {
    stop("Unknown AEDAR preset: ",preset,call.=FALSE)
  }
  list(mode_paths=mode_paths,origins_path=origins_path,crosswalk=reference$crosswalk,
    reference_identity=reference$identity,reference_sha256=reference$sha256,
    reference_vintage=reference$vintage,reference_path=reference$path,
    reference_prefix=reference_prefix)
}

# Load both pooled publication presets from their processed artifacts. Missing
# files fail loudly before any reference work, naming the artifact.
compare_aedar_littoral_comparison <- function(rebuilt,comparison) {
  groups<-comparison$groups
  required<-c("comparison_context","group_id","measure","value","n_addresses",
    "n_observed","coverage_status")
  if(!is.data.frame(groups)||!all(required%in%names(groups)))
    stop("Live artefact groups are missing required comparison columns",call.=FALSE)
  typequ_column<-if("typequ"%in%names(groups)) "typequ" else
    if("TYPEQU"%in%names(groups)) "TYPEQU" else
      stop("Live artefact groups have no typequ column",call.=FALSE)
  live<-groups[as.character(groups$comparison_context)=="littoral",,drop=FALSE]
  measures<-AEDAR_AGGREGATE_MEASURES
  rebuilt_long<-do.call(rbind,lapply(measures,function(measure) data.frame(
    group_id=as.character(rebuilt$littoral_code),
    typequ=as.character(rebuilt$TYPEQU),
    measure=measure,
    value=as.numeric(rebuilt[[measure]]),
    n_addresses=as.numeric(rebuilt$n_addresses),
    n_observed=as.numeric(rebuilt$n_observed),
    coverage_status=as.character(rebuilt$coverage_status),
    stringsAsFactors=FALSE)))
  live_key<-paste(live$group_id,live[[typequ_column]],live$measure,sep="\r")
  rebuilt_key<-paste(rebuilt_long$group_id,rebuilt_long$typequ,
    rebuilt_long$measure,sep="\r")
  if(anyDuplicated(live_key)||anyDuplicated(rebuilt_key))
    stop("Littoral live comparison has duplicate cells",call.=FALSE)
  if(nrow(live)!=nrow(rebuilt_long)||!setequal(live_key,rebuilt_key))
    return(list(matched=sum(live_key%in%rebuilt_key),total=nrow(live),
      max_value=NA_real_,max_addresses=NA_real_,max_observed=NA_real_,
      identical=FALSE,keys_match=FALSE))
  rebuilt_cells<-rebuilt_long[match(live_key,rebuilt_key),,drop=FALSE]
  same_numeric<-function(left,right) (is.na(left)&is.na(right))|
    (!is.na(left)&!is.na(right)&as.numeric(left)==as.numeric(right))
  identical_cells<-same_numeric(live$value,rebuilt_cells$value)&
    same_numeric(live$n_addresses,rebuilt_cells$n_addresses)&
    same_numeric(live$n_observed,rebuilt_cells$n_observed)&
    as.character(live$coverage_status)==rebuilt_cells$coverage_status
  maximum_difference<-function(left,right) {
    difference<-abs(as.numeric(left)-as.numeric(right))
    difference[is.na(difference)]<-0
    if(length(difference)) max(difference) else 0
  }
  list(matched=sum(identical_cells),total=nrow(live),
    max_value=maximum_difference(live$value,rebuilt_cells$value),
    max_addresses=maximum_difference(live$n_addresses,rebuilt_cells$n_addresses),
    max_observed=maximum_difference(live$n_observed,rebuilt_cells$n_observed),
    identical=all(identical_cells),keys_match=TRUE)
}

AEDAR_AGGREGATE_RESOURCES <- AEDAR_SOURCE_RESOURCES[
  AEDAR_SOURCE_RESOURCES$kind=="aggregate",c("level","url","filename","sha1","published_on")]

verify_aedar_source_hash <- function(path, expected) {
  bytes <- readBin(path,"raw",n=file.info(path)$size)
  actual <- paste(as.character(openssl::sha1(bytes)),collapse="")
  if (!identical(tolower(actual),tolower(expected))) stop(paste("Pinned AEDAR checksum mismatch:",basename(path)),call.=FALSE)
  invisible(TRUE)
}

verify_aedar_resource_hash <- function(path, level) {
  i <- match(level,AEDAR_AGGREGATE_RESOURCES$level)
  if (is.na(i)) stop("Unknown AEDAR aggregate level",call.=FALSE)
  verify_aedar_source_hash(path,AEDAR_AGGREGATE_RESOURCES$sha1[[i]])
}

read_aedar_typequ_registry <- function() {
  path <- system.file("extdata",AEDAR_TYPEQU_REGISTRY_FILE,package="lusk")
  if (!nzchar(path)) path <- file.path("inst","extdata",AEDAR_TYPEQU_REGISTRY_FILE)
  if (!file.exists(path)) stop("Pinned 2025 BPE TYPEQU registry is missing",call.=FALSE)
  bytes <- readBin(path,"raw",n=file.info(path)$size)
  # Git's Windows checkout may translate this text CSV to CRLF. The pin is for
  # its canonical LF representation, so normalize only CRLF pairs before hashing.
  if (length(bytes)>1L) {
    crlf <- which(bytes[-length(bytes)]==as.raw(13) & bytes[-1L]==as.raw(10))
    if (length(crlf)) bytes <- bytes[-crlf]
  }
  actual <- paste(as.character(openssl::sha256(bytes)),collapse="")
  if (!identical(tolower(actual),AEDAR_TYPEQU_REGISTRY_SHA256))
    stop("Pinned 2025 BPE TYPEQU registry checksum mismatch",call.=FALSE)
  registry <- readr::read_csv(path,col_types=readr::cols(.default=readr::col_character()),
    trim_ws=FALSE,show_col_types=FALSE,progress=FALSE)
  if (!identical(names(registry),c("TYPEQU","LIB_TYPEQU")) ||
      nrow(registry)!=AEDAR_TYPEQU_REGISTRY_COUNT || anyNA(registry$TYPEQU) ||
      any(!grepl("^[A-Z][0-9]{3}$",registry$TYPEQU)) || anyDuplicated(registry$TYPEQU) ||
      anyNA(registry$LIB_TYPEQU) || any(!nzchar(trimws(registry$LIB_TYPEQU))))
    stop("Pinned 2025 BPE TYPEQU registry has an invalid code/label contract",call.=FALSE)
  registry
}

download_aedar_sources <- function(raw_dir=file.path("data","raw"), resources=AEDAR_SOURCE_RESOURCES,
                                   download=utils::download.file) {
  dir.create(raw_dir,recursive=TRUE,showWarnings=FALSE)
  required <- c("url","filename","sha1")
  if (!is.data.frame(resources) || !all(required %in% names(resources)) ||
      anyNA(resources[required]) || anyDuplicated(resources$filename))
    stop("AEDAR source resource selection is malformed",call.=FALSE)
  paths <- file.path(raw_dir,resources$filename)
  for (i in seq_along(paths)) {
    if (file.exists(paths[[i]])) {
      verify_aedar_source_hash(paths[[i]],resources$sha1[[i]])
      next
    }
    # #1381 : idem — staging hors raw via ecrire_atomique, vérification incluse.
    ecrire_atomique(function(temporaire) {
      download(resources$url[[i]],temporaire,mode="wb",quiet=TRUE)
      if (!file.exists(temporaire) || file.info(temporaire)$size < 1) stop("Downloaded AEDAR source file is empty",call.=FALSE)
      verify_aedar_source_hash(temporaire,resources$sha1[[i]])
    },paths[[i]],staging=dossier_staging_cache(raw_dir),refuser_si_existe=TRUE)
  }
  stats::setNames(paths,resources$filename)
}

download_aedar_aggregates <- function(raw_dir=file.path("data","raw")) {
  resources <- AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="aggregate",,drop=FALSE]
  paths <- download_aedar_sources(raw_dir,resources)
  paths <- paths[AEDAR_AGGREGATE_RESOURCES$filename]
  stats::setNames(unname(paths),AEDAR_AGGREGATE_LEVELS)
}

# Chemins des quatre agrégats AEDAR validés (présence + noms de niveaux).
chemins_aedar_agregats <- function(paths) {
  paths <- unlist(paths,use.names=TRUE)
  if (is.null(names(paths)) || !setequal(names(paths),AEDAR_AGGREGATE_LEVELS) || any(!file.exists(paths)))
    stop("All four pinned AEDAR aggregate Parquets are required",call.=FALSE)
  paths
}

# Le parsing PARTAGÉ du graphe et du script : les quatre Parquet lus dans
# l'ordre des niveaux, SANS vérification d'empreinte.
lire_aedar_agregats_parquets <- function(paths) {
  lapply(chemins_aedar_agregats(paths),nanoparquet::read_parquet)
}

# Chemin script-side (téléchargeur `download_aedar_aggregates` jusqu'à PR5) :
# vérifie les pins sha1 producteur de `AEDAR_SOURCE_RESOURCES`, puis parse par
# le lecteur partagé. Le chemin graphe (`brut_aedar_agregats`) n'appelle QUE
# `lire_aedar_agregats_parquets()` : son unique pin est le SHA-256 du registre.
read_aedar_aggregate_inputs <- function(paths) {
  paths <- chemins_aedar_agregats(paths)
  for (level in AEDAR_AGGREGATE_LEVELS) verify_aedar_resource_hash(paths[[level]],level)
  lire_aedar_agregats_parquets(paths)
}

validate_aedar_aggregates <- function(inputs, measure_columns=AEDAR_AGGREGATE_MEASURES) {
  if (!is.list(inputs) || !setequal(names(inputs),AEDAR_AGGREGATE_LEVELS)) stop("AEDAR requires exactly four territory-level Parquets",call.=FALSE)
  if (!setequal(measure_columns,AEDAR_AGGREGATE_MEASURES) || length(measure_columns)!=312L) stop("AEDAR producer schema must contain its exact 312 measures",call.=FALSE)
  out <- lapply(AEDAR_AGGREGATE_LEVELS,function(level) {
    x <- as.data.frame(inputs[[level]],stringsAsFactors=FALSE)
    idcol <- unname(AEDAR_AGGREGATE_ID_COLUMNS[[level]])
    required <- c(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]],measure_columns)
    if (!all(required %in% names(x)) || ncol(x)!=length(required)) stop(paste("Unexpected or incomplete AEDAR source schema:",level),call.=FALSE)
    if (!nrow(x) || anyNA(x[c(idcol,"TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status")]) ||
        anyDuplicated(x[c(idcol,"TYPEQU")]) || any(x$n_addresses<0 | x$n_observed<0 | x$n_observed>x$n_addresses) ||
        any(!is.finite(x$n_addresses)) || any(!is.finite(x$n_observed))) stop(paste("Invalid AEDAR keys/denominators:",level),call.=FALSE)
    x$territory_id <- as.character(x[[idcol]])
    x$territory_type <- level
    x
  }) |> stats::setNames(AEDAR_AGGREGATE_LEVELS)
  axis <- read_aedar_typequ_registry()
  axis_key <- paste(axis$TYPEQU,axis$LIB_TYPEQU,sep="\r")
  for (level in AEDAR_AGGREGATE_LEVELS) {
    x <- out[[level]]
    pairs <- unique(data.frame(TYPEQU=as.character(x$TYPEQU),LIB_TYPEQU=as.character(x$LIB_TYPEQU),
      stringsAsFactors=FALSE))
    labels_key <- paste(pairs$TYPEQU,pairs$LIB_TYPEQU,sep="\r")
    if (!setequal(pairs$TYPEQU,axis$TYPEQU) || nrow(pairs)!=nrow(axis) || !setequal(axis_key,labels_key))
      stop(paste("AEDAR dense TYPEQU axis/labels differ from the pinned 2025 BPE TYPEQU registry at",level),call.=FALSE)
    groups <- split(x$TYPEQU,x[[unname(AEDAR_AGGREGATE_ID_COLUMNS[[level]])]])
    if (any(vapply(groups,function(g) !setequal(g,axis$TYPEQU),logical(1))))
      stop(paste("AEDAR territory × TYPEQU coverage is not dense at",level),call.=FALSE)
  }
  out
}

# The AEDAR producer descriptor. Its grammar identities come from the pinned
# semantic-resource contract itself, never from a second hand-written list.
# `valider_identite_ressource` and `declarations_semantiques_publication` moved
# here (from the deleted v1 publication modules, #1354): the descriptor is
# their only remaining consumer.
valider_identite_ressource <- function(ressource) {
  if (!is.character(ressource) || length(ressource) != 1L || is.na(ressource) ||
      !grepl("^[a-z][a-z0-9_]{0,95}$", ressource))
    stop("Ressource identity is invalid: expected a stable semantic resource id", call. = FALSE)
  invisible(ressource)
}

declarations_semantiques_publication <- function(publication_resource_id,
                                                 metadata_directory = NULL) {
  valider_identite_ressource(publication_resource_id)
  chemin <- if (is.null(metadata_directory))
    system.file("extdata", "semantic-resource-contracts.json", package = "lusk") else
    file.path(metadata_directory, "semantic-resource-contracts.json")
  if (!nzchar(chemin) || !file.exists(chemin)) return(list())
  contrat <- jsonlite::fromJSON(chemin, simplifyVector = FALSE)
  # `%||%` du paquet n'est pas sûr pour une liste de longueur > 1 : la garde
  # explicite garde la même intention (NULL ou vide -> liste vide).
  ressources <- contrat$resources
  if (is.null(ressources) || length(ressources) == 0L) ressources <- list()
  noms <- vapply(ressources, `[[`, character(1), "resource_id")
  garder <- vapply(ressources, function(declaration)
    identical(declaration$publication_resource_id %||% declaration$resource_id,
              publication_resource_id), logical(1))
  declarations <- ressources[garder]
  stats::setNames(lapply(declarations, function(declaration)
    list(kind = declaration$kind, declaration = declaration)), noms[garder])
}

descripteur_aedar <- function(source, metadata_directory=NULL) {
  declarations <- declarations_semantiques_publication(AEDAR_RESOURCE_ID, metadata_directory)
  semantic_resources <- names(declarations)
  if (!length(semantic_resources))
    stop("AEDAR producer has no declared semantic grammar identities",call.=FALSE)
  declared_sources <- unique(vapply(declarations,function(declaration)
    as.character(declaration$declaration$source_id),character(1)))
  if (!identical(declared_sources,as.character(source$source_id)))
    stop("AEDAR descriptor source identity differs from its semantic grammar",call.=FALSE)
  list(indicator_id=AEDAR_RESOURCE_ID,semantic_resources=semantic_resources,
    source_id=as.character(source$source_id),vintage=as.character(source$vintage))
}

project_aedar_aggregates <- function(inputs, typequ_metadata=NULL, metadata_directory=NULL) {
  facts <- dplyr::bind_rows(validate_aedar_aggregates(inputs)); rownames(facts)<-NULL
  if (!is.null(typequ_metadata)) typequ_metadata <- validate_aedar_published_typequ_metadata(typequ_metadata)
  if (!is.null(typequ_metadata)) {
    label_check <- typequ_metadata$LIB_TYPEQU[match(facts$TYPEQU,typequ_metadata$TYPEQU)]
    if (anyNA(label_check) || any(!compare_aedar_typequ_labels_for_validation(facts$LIB_TYPEQU,
        label_check,facts$TYPEQU)))
      stop("AEDAR aggregate labels disagree with published TYPEQU metadata",call.=FALSE)
  }
  source <- list(
    source_id=AEDAR_AGGREGATE_SOURCE_ID,name="Accès aux équipements depuis les adresses résidentielles — Bretagne",
    vintage=AEDAR_AGGREGATE_VINTAGE,url="https://www.data.gouv.fr/datasets/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne",
    licence="ODbL",attribution="© OpenStreetMap contributors; données AEDAR — licence ODbL",
    reference_date=NA_character_,publication_date=AEDAR_AGGREGATE_RESOURCES$published_on[[1L]])
  list(facts=facts,typequ_metadata=typequ_metadata,measures=AEDAR_AGGREGATE_MEASURES,
    source=source,descriptor=descripteur_aedar(source,metadata_directory))
}

write_aedar_canonical <- function(projection, directory=file.path("data","processed","aedar")) {
  if (!is.data.frame(projection$typequ_metadata) || nrow(projection$typequ_metadata)!=AEDAR_TYPEQU_REGISTRY_COUNT)
    stop("Canonical AEDAR publication requires TYPEQU metadata",call.=FALSE)
  dir.create(directory,recursive=TRUE,showWarnings=FALSE)
  ecrire_parquet_si_modifie(projection$facts,file.path(directory,AEDAR_CANONICAL_FILES[["facts"]]))
  source <- as.data.frame(projection$source,stringsAsFactors=FALSE)
  ecrire_parquet_si_modifie(source,file.path(directory,AEDAR_CANONICAL_FILES[["source"]]))
  ecrire_parquet_si_modifie(projection$typequ_metadata,file.path(directory,AEDAR_CANONICAL_FILES[["typequ_metadata"]]))
  invisible(directory)
}

read_aedar_canonical <- function(directory=file.path("data","processed","aedar"),
                                  metadata_directory=NULL) {
  facts_path <- file.path(directory,AEDAR_CANONICAL_FILES[["facts"]])
  source_path <- file.path(directory,AEDAR_CANONICAL_FILES[["source"]])
  metadata_path <- file.path(directory,AEDAR_CANONICAL_FILES[["typequ_metadata"]])
  if (!file.exists(facts_path) || !file.exists(source_path) || !file.exists(metadata_path)) stop("Canonical AEDAR Parquet facts/provenance/TYPEQU metadata are missing",call.=FALSE)
  facts <- nanoparquet::read_parquet(facts_path); src <- nanoparquet::read_parquet(source_path)
  typequ_metadata <- as.data.frame(nanoparquet::read_parquet(metadata_path),stringsAsFactors=FALSE)
  if (nrow(src)!=1L || src$source_id[[1L]]!=AEDAR_AGGREGATE_SOURCE_ID || src$vintage[[1L]]!=AEDAR_AGGREGATE_VINTAGE)
    stop("Canonical AEDAR source identity is not the registered 2026-v1 vintage",call.=FALSE)
  inputs <- lapply(AEDAR_AGGREGATE_LEVELS,function(level) {
    x <- facts[facts$territory_type==level,,drop=FALSE]
    x[,c(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]],AEDAR_AGGREGATE_MEASURES),drop=FALSE]
  }); names(inputs)<-AEDAR_AGGREGATE_LEVELS
  projection <- project_aedar_aggregates(inputs,typequ_metadata,metadata_directory)
  # Extract scalar values from the one-row Parquet table. as.list(data.frame)
  # retains each column as a vector; downstream provenance projection expects
  # ordinary scalar source fields (not one-element/list columns).
  projection$source <- lapply(src[1,,drop=FALSE],function(column) column[[1L]])
  projection
}

validate_aedar_territory_reference <- function(facts, reference_pairs) {
  required <- c("territory_type","territory_id")
  if (!all(required %in% names(facts)) || !all(required %in% names(reference_pairs)))
    stop("AEDAR territory reference validation requires typed identity pairs",call.=FALSE)
  projected <- unique(facts[required])
  published <- unique(reference_pairs[required])
  published <- published[published$territory_type %in% AEDAR_AGGREGATE_LEVELS,,drop=FALSE]
  key <- function(x) cle_territoire(x$territory_type,x$territory_id)
  if (any(!key(projected) %in% key(published)))
    stop("AEDAR territory type/id pairs do not exist in published territory_reference",call.=FALSE)
  # The producer reads all four canonical level resources and validates every
  # territory's dense TYPEQU axis. Match that complete source universe to the
  # independently published reference so omitting a whole territory cannot
  # masquerade as a valid smaller snapshot.
  if (any(!key(published) %in% key(projected)))
    stop("AEDAR territory snapshot is incomplete relative to published territory_reference",call.=FALSE)
  invisible(TRUE)
}

aedar_aggregate_content_version <- function(projection) {
  projection$address_resource_paths<-NULL
  paste(as.character(openssl::sha256(serialize(projection,NULL))),collapse="")
}

# Source-address inputs retain one sparse address × TYPEQU table per mode.
# Build the density-class result from address facts, never from territorial
# aggregate rows. `address_facts` is sparse and wide: one row per address/TYPEQU
# with count_* source columns; absent pairs are implicit zeros.
serialize_aedar_json_rows <- function(x) {
  if (!nrow(x)) return(character())
  # `stream_out` wrote one row at a time into a growing textConnection, making
  # the write quadratic in the row count. jsonlite's bulk row serializer returns
  # the same preallocated character vector (same bytes, including digits=17)
  # without an intermediate connection or a second JSON writer.
  as.character(jsonlite::toJSON(x, dataframe = "rows", auto_unbox = TRUE,
    na = "null", digits = 17, collapse = FALSE))
}

.lignes_aedar_agregat <- function(projection, summary = TRUE) {
  facts <- projection$facts
  source <- projection$source
  published_columns <- c("territory_type","territory_id","typequ","typequ_label",
    "typequ_hierarchy_label","typequ_description","typequ_domain_code","typequ_domain_label",
    "typequ_subdomain_code","typequ_subdomain_label","typequ_gamme","typequ_gamme_status",
    "typequ_source_order","identity","n_addresses","n_observed","coverage_status","measures",
    "source_id","vintage_id","source_url","licence","attribution","reference_date",
    "publication_date")
  payload <- list()
  for (level in AEDAR_AGGREGATE_LEVELS) {
    indices <- which(facts$territory_type == level)
    if (!length(indices)) next
    x <- facts[indices, , drop = FALSE]
    metadata <- projection$typequ_metadata[match(x$TYPEQU, projection$typequ_metadata$TYPEQU),
                                           , drop = FALSE]
    identity_columns <- setdiff(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]],
      c("TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status"))
    payload[[length(payload) + 1L]] <- data.frame(
      territory_type=x$territory_type,territory_id=x$territory_id,typequ=x$TYPEQU,
      typequ_label=x$LIB_TYPEQU,typequ_hierarchy_label=metadata$LIB_TYPEQU,
      typequ_description=metadata$description,typequ_domain_code=metadata$domain_code,
      typequ_domain_label=metadata$domain_label,typequ_subdomain_code=metadata$subdomain_code,
      typequ_subdomain_label=metadata$subdomain_label,typequ_gamme=metadata$GAMME,
      typequ_gamme_status=metadata$gamme_status,typequ_source_order=as.integer(metadata$source_order),
      identity=serialize_aedar_json_rows(as.data.frame(x[identity_columns],stringsAsFactors=FALSE)),
      n_addresses=as.numeric(x$n_addresses),n_observed=as.numeric(x$n_observed),
      coverage_status=x$coverage_status,
      measures=serialize_aedar_json_rows(as.data.frame(x[AEDAR_AGGREGATE_MEASURES],stringsAsFactors=FALSE)),
      source_id=projection$source$source_id,vintage_id=projection$source$vintage,
      source_url=projection$source$url,licence=projection$source$licence,
      attribution=projection$source$attribution,
      reference_date=as.Date(projection$source$reference_date),
      publication_date=as.Date(projection$source$publication_date),stringsAsFactors=FALSE)
  }
  aggregate <- do.call(rbind, payload)
  aggregate <- aggregate[published_columns]
  summary_rows <- if (isTRUE(summary)) project_aedar_territory_summary(facts, source) else NULL
  if (!is.null(summary_rows)) names(summary_rows)[names(summary_rows) == "vintage"] <- "vintage_id"
  list(aedar_territorial_aggregate = aggregate, aedar_territory_summary = summary_rows)
}

# UNE empreinte canonique du résumé (#1294 B). `serialize()` dépend de la
# session R, du locale et des marques d'encodage de chaînes : le jeton n'était pas
# reproductible entre deux sessions. `empreinte_resume_canonique` produit une
# forme canonique INDÉPENDANTE de la session : lignes triées par clé
# (territory_type,territory_id,measure), colonnes dans un ordre DÉCLARÉ, chaînes
# UTF-8, NA/NULL écrit explicitement, nombres au format exactement réversible
# (jsonlite `digits = 17`, la même précision que l'écrivain), puis sha256. Une
# seule fonction, utilisée par le chemin historique (`publish_aedar_aggregates`,
# `summary_version`) ET le magasin de Cellules (`convertir_aedar_cellules`,
# `resume_version`) : les deux produisent le même jeton par construction. Les
# autres jetons `openssl::sha256(serialize(...))` (aedar_aggregates.R lignes
# ~582, ~686, ~866, ~936, ~1271) sont INCHANGÉS ici (suivi ultérieur).
SUMMARY_TOKEN_COLUMNS <- c(
  "territory_type", "territory_id", "measure", "value", "status", "n_typequ",
  "n_addresses", "n_observed", "coverage_status", "source_id", "vintage",
  "source_url", "licence", "attribution", "reference_date", "publication_date")

empreinte_resume_canonique <- function(summary_facts) {
  df <- as.data.frame(summary_facts, stringsAsFactors = FALSE)
  manquantes <- setdiff(SUMMARY_TOKEN_COLUMNS, names(df))
  if (length(manquantes))
    stop("AEDAR summary token is missing declared columns: ",
         paste(manquantes, collapse = ","), call. = FALSE)
  df <- df[SUMMARY_TOKEN_COLUMNS]
  for (colonne in names(df)) {
    if (is.character(df[[colonne]])) df[[colonne]] <- enc2utf8(df[[colonne]])
    if (inherits(df[[colonne]], "Date")) df[[colonne]] <- format(df[[colonne]], "%Y-%m-%d")
  }
  # Les clés de tri sont coerccées en caractères : un facteur ne doit pas faire
  # dépendre le jeton de l'ordre de ses niveaux.
  cle_territoire_type <- as.character(df$territory_type)
  cle_territory_id <- as.character(df$territory_id)
  cle_measure <- as.character(df$measure)
  df$territory_type <- cle_territoire_type
  df$territory_id <- cle_territory_id
  df$measure <- cle_measure
  ordre <- order(cle_territoire_type, cle_territory_id, cle_measure,
                 method = "radix")
  df <- df[ordre, , drop = FALSE]
  rownames(df) <- NULL
  json <- jsonlite::toJSON(df, dataframe = "rows", na = "null", null = "null",
                           auto_unbox = TRUE, digits = 17, pretty = FALSE)
  paste(as.character(openssl::sha256(enc2utf8(as.character(json)))), collapse = "")
}

