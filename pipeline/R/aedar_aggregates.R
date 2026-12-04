# The AEDAR producer's four dense 2026-v1 territorial aggregates. These are
# authoritative precomputed aggregates: never derive them from address rows.
AEDAR_AGGREGATE_LEVELS <- c("commune", "epci", "departement", "region")
AEDAR_RESOURCE_ID <- "aedar"
AEDAR_AGGREGATE_SOURCE_ID <- "aedar_bretagne"
AEDAR_AGGREGATE_VINTAGE <- "2026-v1"

# Producer-owned derived-source declaration (#1189). AEDAR's fingerprints stay
# in this producer (ADR-0048 decision 3); the canonical comparison manifest binds
# the address/pooled inputs through its input_content_version.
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
    inputs = c(ids, metadata_ids, "aedar_typequ_registry",
      "aedar_comparison_input_content_version"), expected = expected)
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
AEDAR_FIXED_COMPARISON_SCOPES <- list(
  commune=c("densite", "littoral", "epci", "bretagne"),
  epci="epci",
  departement="departement")
AEDAR_AGGREGATE_ID_COLUMNS <- c(commune="code_insee", epci="epci_code",
  departement="code_departement", region="code_region")
AEDAR_AGGREGATE_LEVEL_COLUMNS <- list(
  commune=c("code_insee","code_departement","nom_commune","code_region","TYPEQU","epci_code","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  epci=c("epci_code","code_region","TYPEQU","nom_epci","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  departement=c("code_departement","code_region","TYPEQU","nom_departement","LIB_TYPEQU","n_addresses","n_observed","coverage_status"),
  region=c("code_region","TYPEQU","nom_region","LIB_TYPEQU","n_addresses","n_observed","coverage_status"))
# Registered local address-origin spine: the complete residential-address
# universe (address_id, code_insee, lon, lat) that the public sparse address
# resources never carry. It is a separate pinned input, resolved by name in the
# raw cache unless LUSK_AEDAR_ADDRESS_ORIGINS points elsewhere.
AEDAR_ADDRESS_ORIGIN_FILE <- "aedar-address-origins-2026v1.parquet"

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
    temp <- paste0(paths[[i]],".part")
    on.exit(unlink(temp),add=TRUE)
    download(resources$url[[i]],temp,mode="wb",quiet=TRUE)
    verify_aedar_typequ_metadata_hash(temp,resources$sha256[[i]],resources$filename[[i]])
    if(!file.rename(temp,paths[[i]])) stop("Could not atomically install AEDAR metadata source",call.=FALSE)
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
  row_key <- paste(facts$territory_type,facts$territory_id,sep="\r")
  key_order <- paste(keys$territory_type,keys$territory_id,sep="\r")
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

AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS <- c("group_id","measure","value","status","n_typequ",
  "n_addresses","n_observed","coverage_status","source_id","vintage","source_url","licence",
  "attribution","reference_date","publication_date")
# The littoral summary is a SIBLING of the density summary: same typed shape,
# distinct publication/key, with group_id 'C'/'NC'. It never enters the
# density-only PK/count contract and reuses no density descriptor.
AEDAR_LITTORAL_SUMMARY_COLUMNS <- AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS

# Apply the shared 40-reading availability/support law to the already-pooled
# density artifact. This is a projection only: address pooling remains upstream
# and no commune-level summaries are averaged here.
project_aedar_density_class_summary <- function(facts,source,
    bindings=aedar_aggregate_reading_bindings(),registry_size=AEDAR_TYPEQU_REGISTRY_COUNT) {
  required <- c("territory_type","territory_id","density_class_code","TYPEQU","n_addresses",
    "n_observed","coverage_status",unique(bindings$underlying))
  if(!is.data.frame(facts)||!all(required%in%names(facts))||
     any(facts$territory_type!="density_class")||
     any(as.character(facts$territory_id)!=as.character(facts$density_class_code)))
    stop("AEDAR density summary requires already-pooled density-class facts",call.=FALSE)
  out <- project_aedar_territory_summary(facts,source,bindings,registry_size)
  names(out)[names(out)=="territory_id"] <- "group_id"
  out <- out[AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS]
  rownames(out) <- NULL
  out
}

# Same projection law over the already-pooled littoral artifact (C/NC groups).
# Address pooling stays upstream; commune summaries are never averaged here.
project_aedar_littoral_summary <- function(facts,source,
    bindings=aedar_aggregate_reading_bindings(),registry_size=AEDAR_TYPEQU_REGISTRY_COUNT) {
  required <- c("territory_type","territory_id","littoral_code","TYPEQU","n_addresses",
    "n_observed","coverage_status",unique(bindings$underlying))
  if(!is.data.frame(facts)||!all(required%in%names(facts))||
     any(facts$territory_type!="littoral")||
     any(!as.character(facts$littoral_code)%in%CLASSES_LITTORAL_DOMAINE)||
     any(as.character(facts$territory_id)!=as.character(facts$littoral_code)))
    stop("AEDAR littoral summary requires already-pooled littoral facts",call.=FALSE)
  out <- project_aedar_territory_summary(facts,source,bindings,registry_size)
  names(out)[names(out)=="territory_id"] <- "group_id"
  out <- out[AEDAR_LITTORAL_SUMMARY_COLUMNS]
  rownames(out) <- NULL
  out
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
  tmp<-paste0(output_path,".part"); on.exit(unlink(tmp),add=TRUE)
  arrow::write_parquet(out,tmp); check<-as.data.frame(arrow::read_parquet(tmp),stringsAsFactors=FALSE)
  if(nrow(check)!=nrow(groups)*nrow(axis)||!all(AEDAR_AGGREGATE_MEASURES%in%names(check))||
     anyDuplicated(check[c(code_column,"TYPEQU")])||
     any(vapply(split(check$TYPEQU,check[[code_column]]),function(x)!setequal(x,axis$TYPEQU),logical(1))))
    stop(paste("Generated AEDAR",preset,"artifact failed complete-schema validation"),call.=FALSE)
  if(!file.rename(tmp,output_path)) stop("Could not atomically install AEDAR preset artifact",call.=FALSE)
  out
}

sha256_aedar_file <- function(path) {
  if(!file.exists(path)||is.na(file.info(path)$size)||file.info(path)$size<1L)
    stop(paste("AEDAR input file is missing or empty:",basename(path)),call.=FALSE)
  paste(as.character(openssl::sha256(readBin(path,"raw",n=file.info(path)$size))),collapse="")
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

validate_aedar_density_aggregate <- function(facts,density_reference) {
  measures<-AEDAR_AGGREGATE_MEASURES
  required<-c("territory_type","territory_id","density_class_code","density_class_label",
    "TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",measures,
    "source_snapshot_id","density_reference_identity","density_reference_sha256",
    "density_reference_vintage","input_content_version","input_identity","content_version")
  if(!is.data.frame(facts)||!setequal(names(facts),required)||ncol(facts)!=length(required))
    stop("AEDAR density aggregate has an unexpected or incomplete schema",call.=FALSE)
  content_columns<-c("territory_type","territory_id","density_class_code","density_class_label",
    "TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",measures,
    "source_snapshot_id","density_reference_identity","density_reference_sha256",
    "density_reference_vintage","input_content_version","input_identity")
  ref_fields<-c("crosswalk","identity","sha256","vintage")
  if(!is.list(density_reference)||!all(ref_fields%in%names(density_reference))||
     !is.data.frame(density_reference$crosswalk))
    stop("AEDAR density aggregate requires its authoritative local reference",call.=FALSE)
  cw<-density_reference$crosswalk
  if(!all(c("code_insee","density_class_code","density_class_label")%in%names(cw))||
     anyDuplicated(cw$code_insee)||anyNA(cw[c("code_insee","density_class_code","density_class_label")]))
    stop("Authoritative local density crosswalk is incomplete or ambiguous",call.=FALSE)
  if(!nrow(facts)||anyNA(facts[c("territory_type","territory_id","density_class_code","density_class_label",
      "TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status","source_snapshot_id",
      "density_reference_identity","density_reference_sha256","density_reference_vintage",
      "input_content_version","input_identity","content_version")]))
    stop("AEDAR density aggregate has missing key/provenance fields",call.=FALSE)
  if(any(facts$territory_type!="density_class")||any(facts$source_snapshot_id!=AEDAR_AGGREGATE_VINTAGE)||
     any(facts$density_reference_identity!=density_reference$identity)||
     any(tolower(facts$density_reference_sha256)!=tolower(density_reference$sha256))||
     any(facts$density_reference_vintage!=density_reference$vintage))
    stop("AEDAR density aggregate source/reference provenance is incompatible",call.=FALSE)
  axis<-read_aedar_typequ_registry()
  if(anyDuplicated(axis$TYPEQU)||nrow(axis)!=AEDAR_TYPEQU_REGISTRY_COUNT||
     any(!facts$TYPEQU%in%axis$TYPEQU)||anyNA(axis$LIB_TYPEQU))
    stop("AEDAR density aggregate TYPEQU axis differs from the pinned registry",call.=FALSE)
  labels<-axis$LIB_TYPEQU[match(facts$TYPEQU,axis$TYPEQU)]
  if(any(!compare_aedar_typequ_labels_for_validation(facts$LIB_TYPEQU,labels,facts$TYPEQU)))
    stop("AEDAR density aggregate TYPEQU labels differ from the pinned registry",call.=FALSE)
  expected_classes<-unique(cw[c("density_class_code","density_class_label")])
  actual_classes<-unique(facts[c("density_class_code","density_class_label")])
  if(!setequal(expected_classes$density_class_code,actual_classes$density_class_code)||
     anyDuplicated(actual_classes$density_class_code)||anyDuplicated(facts[c("density_class_code","TYPEQU")])||
     !setequal(paste(expected_classes$density_class_code,expected_classes$density_class_label,sep="\r"),
       paste(actual_classes$density_class_code,actual_classes$density_class_label,sep="\r"))||
     any(as.character(facts$territory_id)!=as.character(facts$density_class_code)))
    stop("AEDAR density aggregate class axis is incomplete, duplicated, or mislabeled",call.=FALSE)
  groups<-split(facts$TYPEQU,facts$density_class_code)
  if(any(vapply(groups,function(x)length(x)!=AEDAR_TYPEQU_REGISTRY_COUNT||!setequal(x,axis$TYPEQU),logical(1))))
    stop("AEDAR density aggregate omits a density class × TYPEQU coordinate",call.=FALSE)
  denominator_groups<-split(facts$n_addresses,facts$density_class_code)
  if(any(vapply(denominator_groups,function(x)length(unique(x))!=1L,logical(1))))
    stop("AEDAR density aggregate has inconsistent class address denominators",call.=FALSE)
  if(any(!is.finite(facts$n_addresses))||any(!is.finite(facts$n_observed))||
     any(facts$n_addresses<0|facts$n_observed<0|facts$n_observed>facts$n_addresses)||
     any(!facts$coverage_status%in%c("covered","uncovered_no_address_origins"))||
     any((facts$n_addresses>0)!=(facts$coverage_status=="covered")))
    stop("AEDAR density aggregate denominators/coverage are invalid",call.=FALSE)
  values<-as.matrix(facts[,measures,drop=FALSE]); storage.mode(values)<-"double"
  covered<-facts$coverage_status=="covered"
  if(any(!is.finite(values[covered,,drop=FALSE]))||any(!is.na(values[!covered,,drop=FALSE])))
    stop("AEDAR density aggregate covered/uncovered measure states are invalid",call.=FALSE)
  content_version<-unique(as.character(facts$content_version))
  computed_content_version<-paste(as.character(openssl::sha256(serialize(facts[content_columns],NULL))),collapse="")
  if(length(content_version)!=1L||!grepl("^[0-9a-fA-F]{64}$",content_version)||
     !identical(tolower(content_version),tolower(computed_content_version)))
    stop("AEDAR density aggregate content identity is missing or does not match its facts",call.=FALSE)
  input_identity<-unique(as.character(facts$input_identity))
  input_version<-unique(as.character(facts$input_content_version))
  if(length(input_identity)!=1L||length(input_version)!=1L||!grepl("^[0-9a-fA-F]{64}$",input_version)||
     !identical(paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse=""),input_version))
    stop("AEDAR density aggregate input provenance hash is invalid",call.=FALSE)
  identity<-tryCatch(jsonlite::fromJSON(input_identity,simplifyVector=TRUE),error=function(e) NULL)
  identity_values<-if(is.list(identity)) unlist(identity,use.names=TRUE) else identity
  expected_names<-c(paste0("mode:",AEDAR_ADDRESS_SOURCE_MODES),"address_origins","density_reference")
  if(is.null(identity_values)||!is.atomic(identity_values)||is.null(names(identity_values))||!setequal(names(identity_values),expected_names)||
     any(!grepl("^[0-9a-fA-F]{64}$",as.character(identity_values)))||
     !identical(tolower(as.character(identity_values[["density_reference"]])),tolower(density_reference$sha256)))
    stop("AEDAR density aggregate source input identity is incomplete or incompatible",call.=FALSE)
  invisible(list(input_hashes=identity_values,input_content_version=input_version[[1L]],
    content_version=content_version[[1L]],input_identity=input_identity[[1L]]))
}

read_aedar_density_aggregate <- function(path=file.path("data","processed","aedar","aedar_density_aggregate.parquet"),
    density_reference=read_aedar_density_reference(),expected_sha256=NULL) {
  artifact_sha256<-sha256_aedar_file(path)
  if(!is.null(expected_sha256)&&!identical(tolower(artifact_sha256),tolower(expected_sha256)))
    stop("AEDAR density aggregate artifact checksum mismatch",call.=FALSE)
  facts<-as.data.frame(nanoparquet::read_parquet(path),stringsAsFactors=FALSE)
  provenance<-validate_aedar_density_aggregate(facts,density_reference)
  list(facts=facts,crosswalk=density_reference$crosswalk,
    density_reference=density_reference,input_hashes=provenance$input_hashes,
    input_content_version=provenance$input_content_version,input_identity=provenance$input_identity,
    content_version=provenance$content_version,artifact_sha256=tolower(artifact_sha256),
    source_snapshot_id=AEDAR_AGGREGATE_VINTAGE)
}

validate_aedar_density_membership <- function(density_source,territory_reference) {
  required<-c("territory_type","territory_id","density_class_code")
  if(!is.list(density_source)||!is.data.frame(density_source$crosswalk)||!all(required%in%names(territory_reference)))
    stop("AEDAR density/reference membership inputs are incomplete",call.=FALSE)
  communes<-territory_reference[territory_reference$territory_type=="commune",,drop=FALSE]
  cw<-density_source$crosswalk
  idx<-match(as.character(communes$territory_id),as.character(cw$code_insee))
  if(anyNA(idx)||anyNA(communes$density_class_code)||
     any(as.character(communes$density_class_code)!=as.character(cw$density_class_code[idx])))
    stop("Published commune density membership disagrees with the pinned local INSEE source",call.=FALSE)
  if("density_class_label"%in%names(communes)&&any(!is.na(communes$density_class_label)&
      as.character(communes$density_class_label)!=as.character(cw$density_class_label[idx])))
    stop("Published commune density labels disagree with the pinned local INSEE source",call.=FALSE)
  invisible(TRUE)
}

# ---- Littoral pooled artifact (C/NC) ---------------------------------------
# Membership comes from the pinned DREAL crosswalk; a commune absent from it
# never silently becomes NC. The pooled artifact itself is built by the generic
# build_aedar_preset_aggregate() with the "littoral" preset.
validate_aedar_littoral_aggregate <- function(facts,littoral_reference) {
  measures<-AEDAR_AGGREGATE_MEASURES
  required<-c("territory_type","territory_id","littoral_code","littoral_label",
    "TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",measures,
    "source_snapshot_id","littoral_reference_identity","littoral_reference_sha256",
    "littoral_reference_vintage","input_content_version","input_identity","content_version")
  if(!is.data.frame(facts)||!setequal(names(facts),required)||ncol(facts)!=length(required))
    stop("AEDAR littoral aggregate has an unexpected or incomplete schema",call.=FALSE)
  content_columns<-setdiff(required,"content_version")
  ref_fields<-c("crosswalk","identity","sha256","vintage")
  if(!is.list(littoral_reference)||!all(ref_fields%in%names(littoral_reference))||
     !is.data.frame(littoral_reference$crosswalk))
    stop("AEDAR littoral aggregate requires its authoritative classification",call.=FALSE)
  cw<-littoral_reference$crosswalk
  if(!all(c("code_insee","littoral_code","littoral_label")%in%names(cw))||
     anyDuplicated(cw$code_insee)||anyNA(cw[c("code_insee","littoral_code","littoral_label")]))
    stop("Authoritative littoral crosswalk is incomplete or ambiguous",call.=FALSE)
  if(!nrow(facts)||anyNA(facts[c("territory_type","territory_id","littoral_code","littoral_label",
      "TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status","source_snapshot_id",
      "littoral_reference_identity","littoral_reference_sha256","littoral_reference_vintage",
      "input_content_version","input_identity","content_version")]))
    stop("AEDAR littoral aggregate has missing key/provenance fields",call.=FALSE)
  if(any(facts$territory_type!="littoral")||any(facts$source_snapshot_id!=AEDAR_AGGREGATE_VINTAGE)||
     any(facts$littoral_reference_identity!=littoral_reference$identity)||
     any(tolower(facts$littoral_reference_sha256)!=tolower(littoral_reference$sha256))||
     any(facts$littoral_reference_vintage!=littoral_reference$vintage))
    stop("AEDAR littoral aggregate source/reference provenance is incompatible",call.=FALSE)
  axis<-read_aedar_typequ_registry()
  if(anyDuplicated(axis$TYPEQU)||nrow(axis)!=AEDAR_TYPEQU_REGISTRY_COUNT||
     any(!facts$TYPEQU%in%axis$TYPEQU)||anyNA(axis$LIB_TYPEQU))
    stop("AEDAR littoral aggregate TYPEQU axis differs from the pinned registry",call.=FALSE)
  labels<-axis$LIB_TYPEQU[match(facts$TYPEQU,axis$TYPEQU)]
  if(any(!compare_aedar_typequ_labels_for_validation(facts$LIB_TYPEQU,labels,facts$TYPEQU)))
    stop("AEDAR littoral aggregate TYPEQU labels differ from the pinned registry",call.=FALSE)
  expected_groups<-unique(cw[c("littoral_code","littoral_label")])
  actual_groups<-unique(facts[c("littoral_code","littoral_label")])
  if(!setequal(expected_groups$littoral_code,actual_groups$littoral_code)||
     anyDuplicated(actual_groups$littoral_code)||anyDuplicated(facts[c("littoral_code","TYPEQU")])||
     !setequal(paste(expected_groups$littoral_code,expected_groups$littoral_label,sep="\r"),
       paste(actual_groups$littoral_code,actual_groups$littoral_label,sep="\r"))||
     any(as.character(facts$territory_id)!=as.character(facts$littoral_code)))
    stop("AEDAR littoral aggregate status axis is incomplete, duplicated, or mislabeled",call.=FALSE)
  groups<-split(facts$TYPEQU,facts$littoral_code)
  if(any(vapply(groups,function(x)length(x)!=AEDAR_TYPEQU_REGISTRY_COUNT||!setequal(x,axis$TYPEQU),logical(1))))
    stop("AEDAR littoral aggregate omits a status × TYPEQU coordinate",call.=FALSE)
  denominator_groups<-split(facts$n_addresses,facts$littoral_code)
  if(any(vapply(denominator_groups,function(x)length(unique(x))!=1L,logical(1))))
    stop("AEDAR littoral aggregate has inconsistent status address denominators",call.=FALSE)
  if(any(!is.finite(facts$n_addresses))||any(!is.finite(facts$n_observed))||
     any(facts$n_addresses<0|facts$n_observed<0|facts$n_observed>facts$n_addresses)||
     any(!facts$coverage_status%in%c("covered","uncovered_no_address_origins"))||
     any((facts$n_addresses>0)!=(facts$coverage_status=="covered")))
    stop("AEDAR littoral aggregate denominators/coverage are invalid",call.=FALSE)
  values<-as.matrix(facts[,measures,drop=FALSE]); storage.mode(values)<-"double"
  covered<-facts$coverage_status=="covered"
  if(any(!is.finite(values[covered,,drop=FALSE]))||any(!is.na(values[!covered,,drop=FALSE])))
    stop("AEDAR littoral aggregate covered/uncovered measure states are invalid",call.=FALSE)
  content_version<-unique(as.character(facts$content_version))
  computed_content_version<-paste(as.character(openssl::sha256(serialize(facts[content_columns],NULL))),collapse="")
  if(length(content_version)!=1L||!grepl("^[0-9a-fA-F]{64}$",content_version)||
     !identical(tolower(content_version),tolower(computed_content_version)))
    stop("AEDAR littoral aggregate content identity is missing or does not match its facts",call.=FALSE)
  input_identity<-unique(as.character(facts$input_identity))
  input_version<-unique(as.character(facts$input_content_version))
  if(length(input_identity)!=1L||length(input_version)!=1L||!grepl("^[0-9a-fA-F]{64}$",input_version)||
     !identical(paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse=""),input_version))
    stop("AEDAR littoral aggregate input provenance hash is invalid",call.=FALSE)
  identity<-tryCatch(jsonlite::fromJSON(input_identity,simplifyVector=TRUE),error=function(e) NULL)
  identity_values<-if(is.list(identity)) unlist(identity,use.names=TRUE) else identity
  expected_names<-c(paste0("mode:",AEDAR_ADDRESS_SOURCE_MODES),"address_origins","littoral_reference")
  if(is.null(identity_values)||!is.atomic(identity_values)||is.null(names(identity_values))||!setequal(names(identity_values),expected_names)||
     any(!grepl("^[0-9a-fA-F]{64}$",as.character(identity_values)))||
     !identical(tolower(as.character(identity_values[["littoral_reference"]])),tolower(littoral_reference$sha256)))
    stop("AEDAR littoral aggregate source input identity is incomplete or incompatible",call.=FALSE)
  invisible(list(input_hashes=identity_values,input_content_version=input_version[[1L]],
    content_version=content_version[[1L]],input_identity=input_identity[[1L]]))
}

read_aedar_littoral_aggregate <- function(path=file.path("data","processed","aedar","aedar_littoral_aggregate.parquet"),
    littoral_reference=read_aedar_littoral_reference(),expected_sha256=NULL) {
  artifact_sha256<-sha256_aedar_file(path)
  if(!is.null(expected_sha256)&&!identical(tolower(artifact_sha256),tolower(expected_sha256)))
    stop("AEDAR littoral aggregate artifact checksum mismatch",call.=FALSE)
  facts<-as.data.frame(nanoparquet::read_parquet(path),stringsAsFactors=FALSE)
  provenance<-validate_aedar_littoral_aggregate(facts,littoral_reference)
  list(facts=facts,crosswalk=littoral_reference$crosswalk,
    littoral_reference=littoral_reference,input_hashes=provenance$input_hashes,
    input_content_version=provenance$input_content_version,input_identity=provenance$input_identity,
    content_version=provenance$content_version,artifact_sha256=tolower(artifact_sha256),
    source_snapshot_id=AEDAR_AGGREGATE_VINTAGE)
}

# The pinned DREAL classification reference. The complete C/NC crosswalk is
# built once from the admitted source and the canonical commune universe; a
# missing/unpinned source fails closed (no commune is implicitly NC).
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
read_aedar_publication_presets <- function(density_path,littoral_path,
    density_reference,littoral_reference) {
  missing<-c(density_path,littoral_path)[!file.exists(c(density_path,littoral_path))]
  if(length(missing))
    stop("AEDAR preset artifact is missing: ",paste(missing,collapse=", "),call.=FALSE)
  list(density_source=read_aedar_density_aggregate(density_path,density_reference),
    littoral_source=read_aedar_littoral_aggregate(littoral_path,littoral_reference))
}

# Cell-by-cell comparison between a rebuilt littoral preset and a live
# artefact comparison list. Returns the matched cell count and the maximum
# numeric differences; the caller decides how to report and exit.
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

validate_aedar_littoral_membership <- function(littoral_source,territory_reference) {
  required<-c("territory_type","territory_id","littoral_code")
  if(!is.list(littoral_source)||!is.data.frame(littoral_source$crosswalk)||!all(required%in%names(territory_reference)))
    stop("AEDAR littoral/reference membership inputs are incomplete",call.=FALSE)
  communes<-territory_reference[territory_reference$territory_type=="commune",,drop=FALSE]
  cw<-littoral_source$crosswalk
  idx<-match(as.character(communes$territory_id),as.character(cw$code_insee))
  if(anyNA(idx)||anyNA(communes$littoral_code)||
     any(as.character(communes$littoral_code)!=as.character(cw$littoral_code[idx])))
    stop("Published commune littoral membership disagrees with the pinned DREAL source",call.=FALSE)
  invisible(TRUE)
}

aedar_address_identity <- function(code_insee,address_key) paste(as.character(code_insee),as.character(address_key),sep="\r")

read_aedar_comparison_inputs <- function(mode_paths=NULL,origins_path=Sys.getenv("LUSK_AEDAR_ADDRESS_ORIGINS"),
    raw_dir=file.path("data","raw"),verify_hashes=TRUE) {
  configured <- length(origins_path)==1L && !is.na(origins_path) && nzchar(origins_path)
  if(!configured) origins_path <- file.path(raw_dir,AEDAR_ADDRESS_ORIGIN_FILE)
  if(configured && !file.exists(origins_path))
    stop("Set LUSK_AEDAR_ADDRESS_ORIGINS to the complete address-origin Parquet",call.=FALSE)
  if(!file.exists(origins_path))
    stop(paste0("Complete address-origin Parquet is missing: ",origins_path,
      ". Place the registered ",AEDAR_ADDRESS_ORIGIN_FILE,
      " in the raw cache or set LUSK_AEDAR_ADDRESS_ORIGINS."),call.=FALSE)
  resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
  if(is.null(mode_paths)) {
    paths<-download_aedar_sources(raw_dir,resources)
    mode_paths<-stats::setNames(unname(paths[resources$filename]),resources$mode)
  }
  if(!is.character(mode_paths)||is.null(names(mode_paths))||!setequal(names(mode_paths),AEDAR_ADDRESS_SOURCE_MODES)||anyDuplicated(names(mode_paths)))
    stop("All six registered AEDAR address-mode resources are required",call.=FALSE)
  mode_paths<-mode_paths[AEDAR_ADDRESS_SOURCE_MODES]
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    resource<-resources[resources$mode==mode,,drop=FALSE]
    if(verify_hashes) verify_aedar_source_hash(mode_paths[[mode]],resource$sha1[[1L]])
  }
  spine_hash<-sha256_aedar_file(origins_path)
  spine<-as.data.frame(nanoparquet::read_parquet(origins_path),stringsAsFactors=FALSE)
  if(!all(c("address_id","code_insee","lon","lat")%in%names(spine))||anyNA(spine[c("address_id","code_insee","lon","lat")])||
     any(!is.finite(as.numeric(spine$lon)))||any(!is.finite(as.numeric(spine$lat)))||
     anyDuplicated(spine[c("code_insee","address_id")]))
    stop("Configured AEDAR address-origin spine violates complete unique identity contract",call.=FALSE)
  spine$commune<-as.character(spine$code_insee)
  spine$address_id<-aedar_address_identity(spine$code_insee,spine$address_id)
  facts_by_mode<-stats::setNames(lapply(AEDAR_ADDRESS_SOURCE_MODES,function(mode) {
    x<-as.data.frame(nanoparquet::read_parquet(mode_paths[[mode]]),stringsAsFactors=FALSE)
    required<-c("code_insee","cle_interop_adr","TYPEQU",AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]])
    if(!all(required%in%names(x))||anyNA(x[c("code_insee","cle_interop_adr","TYPEQU")])||
       anyDuplicated(x[c("code_insee","cle_interop_adr","TYPEQU")]))
      stop(paste("Registered AEDAR address resource violates sparse source schema:",mode),call.=FALSE)
    x[c("code_insee","cle_interop_adr","TYPEQU",AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]])]
  }),AEDAR_ADDRESS_SOURCE_MODES)
  observed<-aedar_observed_address_type_keys(facts_by_mode)
  facts<-combine_aedar_address_mode_facts(facts_by_mode)
  expected_ids<-unique(spine$address_id)
  if(any(!facts$address_id%in%expected_ids)||any(!observed$address_id%in%expected_ids))
    stop("AEDAR address-mode facts contain keys outside configured origin spine",call.=FALSE)
  input_hashes<-c(stats::setNames(vapply(mode_paths,sha256_aedar_file,character(1)),paste0("mode:",names(mode_paths))),
    address_origins=spine_hash)
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  input_content_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  list(address_origins=spine[c("address_id","commune")],address_facts=facts,observed_keys=observed,
    source_snapshot_id=AEDAR_AGGREGATE_VINTAGE,input_hashes=input_hashes,input_content_version=input_content_version)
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
    tmp <- paste0(paths[[i]],".part")
    on.exit(unlink(tmp),add=TRUE)
    download(resources$url[[i]],tmp,mode="wb",quiet=TRUE)
    if (!file.exists(tmp) || file.info(tmp)$size < 1) stop("Downloaded AEDAR source file is empty",call.=FALSE)
    verify_aedar_source_hash(tmp,resources$sha1[[i]])
    if (!file.rename(tmp,paths[[i]])) stop("Could not atomically install AEDAR source file",call.=FALSE)
  }
  stats::setNames(paths,resources$filename)
}

download_aedar_aggregates <- function(raw_dir=file.path("data","raw")) {
  resources <- AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="aggregate",,drop=FALSE]
  paths <- download_aedar_sources(raw_dir,resources)
  paths <- paths[AEDAR_AGGREGATE_RESOURCES$filename]
  stats::setNames(unname(paths),AEDAR_AGGREGATE_LEVELS)
}

read_aedar_aggregate_inputs <- function(paths) {
  paths <- unlist(paths,use.names=TRUE)
  if (is.null(names(paths)) || !setequal(names(paths),AEDAR_AGGREGATE_LEVELS) || any(!file.exists(paths)))
    stop("All four pinned AEDAR aggregate Parquets are required",call.=FALSE)
  for (level in AEDAR_AGGREGATE_LEVELS) verify_aedar_resource_hash(paths[[level]],level)
  lapply(paths,nanoparquet::read_parquet)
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

# The AEDAR Artefact de ressource descriptor is produced by the same projector as
# the facts consumed by the shape adapter and adoption. Its grammar identities
# come from the discovery contract itself, never from a second hand-written list.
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
  key <- function(x) paste(x$territory_type,x$territory_id,sep="\r")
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
aedar_observed_address_type_keys <- function(mode_keys) {
  if(!is.list(mode_keys)||is.null(names(mode_keys))||!length(mode_keys))
    stop("AEDAR observed-key inputs must be a named source-mode list",call.=FALSE)
  source_modes<-setdiff(names(mode_keys),"transit_gain")
  keys<-lapply(source_modes,function(mode) {
    x<-mode_keys[[mode]]
    if(all(c("code_insee","cle_interop_adr","TYPEQU")%in%names(x))) {
      out<-data.frame(address_id=aedar_address_identity(x$code_insee,x$cle_interop_adr),TYPEQU=x$TYPEQU)
    } else if(all(c("address_id","TYPEQU")%in%names(x))) out<-x[c("address_id","TYPEQU")]
    else stop("AEDAR mode keys require territorial and address identity plus TYPEQU",call.=FALSE)
    out
  })
  result<-unique(as.data.frame(dplyr::bind_rows(keys))); rownames(result)<-NULL; result
}

combine_aedar_address_mode_facts <- function(mode_facts) {
  if(!is.list(mode_facts)||!setequal(names(mode_facts),AEDAR_ADDRESS_SOURCE_MODES))
    stop("All six AEDAR address source modes are required",call.=FALSE)
  normalized<-lapply(AEDAR_ADDRESS_SOURCE_MODES,function(mode) {
    x<-as.data.frame(mode_facts[[mode]],stringsAsFactors=FALSE)
    needed<-AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]]
    if(all(c("code_insee","cle_interop_adr","TYPEQU",needed)%in%names(x))) {
      x$address_id<-aedar_address_identity(x$code_insee,x$cle_interop_adr)
    } else if(!all(c("address_id","TYPEQU",needed)%in%names(x)))
      stop(paste("Incomplete AEDAR address source mode",mode),call.=FALSE)
    x<-x[c("address_id","TYPEQU",needed)]
    if(anyNA(x[c("address_id","TYPEQU")])||anyDuplicated(x[c("address_id","TYPEQU")]))
      stop(paste("Invalid address/TYPEQU keys in AEDAR source mode",mode),call.=FALSE)
    x
  }); names(normalized)<-AEDAR_ADDRESS_SOURCE_MODES
  Reduce(function(left,right) merge(left,right,by=c("address_id","TYPEQU"),all=TRUE,sort=FALSE),normalized)
}

project_aedar_density_comparisons <- function(address_origins, address_facts,
    membership, typequ_axis, measures=AEDAR_AGGREGATE_MEASURES, observed_keys=NULL) {
  measure_stems<-unique(sub("_(share|min|max|decile[1-9]|mean)$","",measures))
  source_columns<-vapply(measure_stems,function(stem) {
    if(grepl("_transit_gain$|_transit$",stem)) paste0(stem,"_p1") else stem
  },character(1))
  required_spine <- c("address_id", "commune")
  required_membership <- c("territory_id", "member_commune", "territory_type", "context")
  required_facts <- c("address_id", "TYPEQU", source_columns)
  if (!all(required_spine %in% names(address_origins)) ||
      !all(required_membership %in% names(membership)) ||
      !all(required_facts %in% names(address_facts)))
    stop("Invalid AEDAR density comparison inputs", call.=FALSE)
  if (anyDuplicated(address_origins$address_id) || anyNA(address_origins[c("address_id","commune")]))
    stop("AEDAR address origins must have unique, complete address identities", call.=FALSE)
  if (anyDuplicated(address_facts[c("address_id","TYPEQU")]) ||
      anyNA(address_facts[c("address_id","TYPEQU")]))
    stop("AEDAR address facts contain duplicate or incomplete address/TYPEQU keys", call.=FALSE)
  if(is.null(observed_keys)) observed_keys<-unique(address_facts[c("address_id","TYPEQU")])
  if(!all(c("address_id","TYPEQU")%in%names(observed_keys)) || anyDuplicated(observed_keys[c("address_id","TYPEQU")]) ||
     any(!observed_keys$address_id%in%address_origins$address_id))
    stop("AEDAR observed address/TYPEQU keys are invalid",call.=FALSE)
  if (any(!address_facts$address_id %in% address_origins$address_id))
    stop("AEDAR address facts contain addresses absent from the origin spine", call.=FALSE)
  if (!all(c("TYPEQU","LIB_TYPEQU") %in% names(typequ_axis)) ||
      anyDuplicated(typequ_axis$TYPEQU)) stop("Invalid AEDAR TYPEQU axis",call.=FALSE)
  pinned_axis<-read_aedar_typequ_registry()
  if(nrow(typequ_axis)!=nrow(pinned_axis)||!setequal(typequ_axis$TYPEQU,pinned_axis$TYPEQU)||
     !setequal(paste(typequ_axis$TYPEQU,typequ_axis$LIB_TYPEQU,sep="\r"),paste(pinned_axis$TYPEQU,pinned_axis$LIB_TYPEQU,sep="\r")))
    stop("AEDAR density comparison axis differs from pinned 235-code TYPEQU registry",call.=FALSE)
  if(any(!observed_keys$TYPEQU%in%typequ_axis$TYPEQU))
    stop("AEDAR observed keys contain TYPEQU outside the canonical axis",call.=FALSE)
  if(any(vapply(source_columns,function(column) !is.numeric(address_facts[[column]])||any(!is.finite(address_facts[[column]])),logical(1))))
    stop("AEDAR address counts must be finite numeric facts",call.=FALSE)
  density <- membership[membership$territory_type=="commune" & membership$context=="densite",,drop=FALSE]
  if (anyDuplicated(density[c("territory_id","member_commune")]))
    stop("Duplicate AEDAR density membership",call.=FALSE)
  origins <- merge(address_origins, density, by.x="commune", by.y="member_commune", all=FALSE)
  groups <- unique(density[c("territory_id","context")])
  members_by_group<-split(origins$address_id,origins$territory_id)
  membership_keys<-origins[c("address_id","territory_id")]
  joined<-merge(address_facts,membership_keys,by="address_id",all=FALSE,sort=FALSE)
  joined_key<-paste(joined$territory_id,joined$TYPEQU,sep="\r")
  facts_by_group_typequ<-split(seq_len(nrow(joined)),joined_key)
  probs <- seq(.1,.9,.1)
  metric_suffixes <- c("share","min","max",paste0("decile",1:9),"mean")
  output <- vector("list", nrow(groups)*nrow(typequ_axis)); k <- 0L
  for (g in seq_len(nrow(groups))) {
    addresses <- unique(members_by_group[[groups$territory_id[[g]]]])
    n <- length(addresses)
    for (t in seq_len(nrow(typequ_axis))) {
      k <- k+1L; code <- typequ_axis$TYPEQU[[t]]
      indices<-facts_by_group_typequ[[paste(groups$territory_id[[g]],code,sep="\r")]]
      group_facts<-if(length(indices)) joined[indices,,drop=FALSE] else joined[FALSE,,drop=FALSE]
      row <- data.frame(territory_type="commune", territory_id=groups$territory_id[[g]],
        context=groups$context[[g]], TYPEQU=code, LIB_TYPEQU=typequ_axis$LIB_TYPEQU[[t]],
        n_addresses=n, n_observed=length(unique(observed_keys$address_id[
          observed_keys$TYPEQU==code & observed_keys$address_id %in% addresses])),
        coverage_status=if(n) "covered" else "uncovered_no_address_origins", stringsAsFactors=FALSE)
      for (i in seq_along(measure_stems)) {
        measure<-measure_stems[[i]]; source_column<-source_columns[[i]]
        values <- group_facts[[source_column]]
        if (n==0L) stats <- rep(NA_real_,13L) else {
          hist <- as.data.frame(table(values),stringsAsFactors=FALSE)
          if(length(values)) {
            vals <- as.numeric(as.character(hist$values)); weights <- as.numeric(hist$Freq)
            ord <- order(vals); vals<-vals[ord]; weights<-weights[ord]
            zeros <- n-sum(weights); allv<-c(0,vals); allw<-c(zeros,weights)
            ord<-order(allv); allv<-allv[ord]; cumulative<-cumsum(allw[ord])
            at <- function(rank) allv[which(cumulative>=rank)[[1L]]]
            quant <- vapply(probs,function(p) {h<-1+(n-1)*p; lo<-floor(h); f<-h-lo; a<-at(lo); if(!f||lo==n)a else a+f*(at(lo+1)-a)},numeric(1))
            numerator <- if (grepl("_transit_gain$", measure)) sum(weights[vals!=0]) else sum(weights[vals>0])
            stats<-c(numerator/n, if(zeros>0) 0 else min(vals), if(zeros>0) max(c(0,vals)) else max(vals), quant, sum(vals*weights)/n)
          } else stats<-c(0,0,0,rep(0,9),0)
        }
        names(stats)<-paste0(measure,"_",metric_suffixes)
        row[names(stats)]<-as.list(stats)
      }
      output[[k]]<-row
    }
  }
  if (!length(output)) return(data.frame())
  dplyr::bind_rows(output)
}

# Project only published AEDAR reference summaries. Source-direct EPCI and
# Bretagne values remain in aedar_territorial_aggregate; density uses the
# producer-owned pooled address artifact; same-level presets remain medians.
aedar_comparison_content_version <- function(groups,territories) {
  groups<-as.data.frame(groups,stringsAsFactors=FALSE); territories<-as.data.frame(territories,stringsAsFactors=FALSE)
  group_numeric<-c("value","n_addresses","n_observed")
  group_integer<-character()
  for(column in group_numeric) groups[[column]]<-as.numeric(groups[[column]])
  for(column in group_integer) groups[[column]]<-as.integer(groups[[column]])
  for(column in intersect(c("value","n_addresses","n_observed"),names(territories))) territories[[column]]<-as.numeric(territories[[column]])
  rownames(groups)<-NULL; rownames(territories)<-NULL
  canonical<-function(frame) lapply(frame,function(column) unname(column))
  payload<-list(groups=canonical(groups),territories=canonical(territories))
  bytes<-charToRaw(as.character(jsonlite::toJSON(payload,auto_unbox=FALSE,null="null",
    dataframe="rows",digits=NA,pretty=FALSE)))
  paste(as.character(openssl::sha256(bytes)),collapse="")
}

project_aedar_fixed_comparisons <- function(aggregate_facts, territory_reference,
    aedar_content_version, reference_content_version, density_group_facts,
    input_content_version=NULL,input_hashes=c(synthetic="fixture"),
    typequ_codes=NULL,calculate_content_version=TRUE,littoral_group_facts=NULL) {
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  expected_input_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  if(is.null(input_content_version)) input_content_version<-expected_input_version
  if(!identical(input_content_version,expected_input_version)) stop("AEDAR comparison input identity hash is inconsistent",call.=FALSE)
  required_ref <- c("territory_type","territory_id","epci_id","density_class_code")
  if (!all(c("territory_type","territory_id","TYPEQU") %in% names(aggregate_facts)) ||
      !all(required_ref %in% names(territory_reference)))
    stop("Invalid AEDAR fixed comparison inputs",call.=FALSE)
  measures <- intersect(AEDAR_AGGREGATE_MEASURES,names(aggregate_facts))
  if (!length(measures)) stop("AEDAR comparisons require registered published measures",call.=FALSE)
  typequ_axis<-read_aedar_typequ_registry()$TYPEQU
  if(!is.null(typequ_codes)) {
    if(!length(typequ_codes)||anyNA(typequ_codes)||anyDuplicated(typequ_codes)||any(!typequ_codes%in%typequ_axis))
      stop("AEDAR comparison partition TYPEQU selection is invalid",call.=FALSE)
    typequ_axis<-typequ_axis[typequ_axis%in%typequ_codes]
  }
  refs <- territory_reference
  refs$territory_id <- as.character(refs$territory_id)
  comm <- refs[refs$territory_type=="commune",,drop=FALSE]
  region <- refs$territory_id[refs$territory_type=="region"]
  if(length(region)!=1L) stop("AEDAR comparison reference requires one region",call.=FALSE)
  groups <- list(); ng <- 0L
  project_scope <- function(context, group_id, type, ids, statistic_source=NULL) {
    ids<-as.character(ids)
    if(!length(ids)) return(invisible(NULL))
    rows <- aggregate_facts[aggregate_facts$territory_type==type & aggregate_facts$territory_id %in% ids &
      aggregate_facts$TYPEQU%in%typequ_axis,,drop=FALSE]
    expected_pairs<-expand.grid(territory_id=ids,TYPEQU=typequ_axis,stringsAsFactors=FALSE)
    expected_keys<-paste(expected_pairs$territory_id,expected_pairs$TYPEQU,sep="\r")
    actual_keys<-paste(as.character(rows$territory_id),as.character(rows$TYPEQU),sep="\r")
    if(anyDuplicated(rows[c("territory_id","TYPEQU")])||length(actual_keys)!=length(expected_keys)||!setequal(actual_keys,expected_keys))
      stop("AEDAR fixed comparison membership is incompatible with territorial facts",call.=FALSE)
    rows<-rows[match(expected_keys,actual_keys),,drop=FALSE]
    for (typequ in typequ_axis) {
      axis_rows <- rows[rows$TYPEQU==typequ,,drop=FALSE]
      group_value<-rep(NA_real_,length(measures))
      denominator<-observed<-rep(NA_real_,length(measures)); coverage<-rep(NA_character_,length(measures))
      statistic<-if(context%in%c("density_class","littoral")) "pooled" else "median"
      if(!is.null(statistic_source)) {
        picked<-statistic_source[statistic_source$TYPEQU==typequ,,drop=FALSE]
        if(nrow(picked)!=1L) stop("AEDAR pooled comparison is missing or duplicates a group/TYPEQU statistic",call.=FALSE)
        group_value<-as.numeric(picked[1L,measures,drop=TRUE])
        denominator[]<-as.numeric(picked$n_addresses[[1L]])
        observed[]<-as.numeric(picked$n_observed[[1L]])
        coverage[]<-as.character(picked$coverage_status[[1L]])
      } else {
        values<-as.matrix(axis_rows[,measures,drop=FALSE]); storage.mode(values)<-"double"
        eligible<-is.finite(values)&!is.na(axis_rows$coverage_status)&axis_rows$coverage_status=="covered"
        values[!eligible]<-NA_real_
        eligible_count<-colSums(eligible)
        for(j in seq_along(measures)) if(eligible_count[[j]]) group_value[[j]]<-stats::median(values[eligible[,j],j])
      }
      ng<<-ng+1L
      groups[[ng]]<<-data.frame(comparison_context=context,group_id=group_id,territory_type=type,
        TYPEQU=typequ,measure=measures,statistic=statistic,value=group_value,n_addresses=denominator,
        n_observed=observed,coverage_status=coverage,stringsAsFactors=FALSE)
    }
  }
  for(id in sort(unique(comm$density_class_code[!is.na(comm$density_class_code)&nzchar(comm$density_class_code)]))) {
    members<-sort(comm$territory_id[comm$density_class_code==id])
    cohort<-density_group_facts[density_group_facts$territory_id==id,,drop=FALSE]
    project_scope("density_class",id,"commune",members,cohort)
  }
  if(!is.null(littoral_group_facts)&&"littoral_code"%in%names(comm)) {
    for(id in sort(intersect(CLASSES_LITTORAL_DOMAINE,unique(as.character(comm$littoral_code))))) {
      members<-sort(comm$territory_id[as.character(comm$littoral_code)==id])
      cohort<-littoral_group_facts[littoral_group_facts$territory_id==id,,drop=FALSE]
      project_scope("littoral",id,"commune",members,cohort)
    }
  }
  for(type in c("epci","departement"))
    project_scope("same_level",region,type,sort(refs$territory_id[refs$territory_type==type]))
  group_rows<-dplyr::bind_rows(groups)
  result_rows<-data.frame()
  group_rows<-as.data.frame(group_rows); result_rows<-as.data.frame(result_rows)
  rownames(group_rows)<-NULL; rownames(result_rows)<-NULL
  group_rows$aedar_content_version<-aedar_content_version
  group_rows$reference_content_version<-reference_content_version
  group_rows$input_content_version<-input_content_version
  group_rows$input_identity<-input_identity
  content_version<-if(isTRUE(calculate_content_version)) aedar_comparison_content_version(group_rows,result_rows) else NULL
  if(!is.null(content_version)) group_rows$content_version<-content_version
  list(groups=group_rows,territories=result_rows,aedar_content_version=aedar_content_version,
    reference_content_version=reference_content_version,input_content_version=input_content_version,
    input_identity=input_identity,content_version=content_version)
}

# #1154: the littoral classification version is a version token carried by the
# canonical territory reference (a 32-hex published content version), NOT a
# file digest. The producer writes this helper's value into the input identity
# and the manifest validator checks the field back against the manifest's own
# reference_content_version through the same helper, so the two cannot drift.
aedar_littoral_classification_content_version <- function(reference_content_version) {
  reference_content_version
}

project_aedar_comparison_publication_fixture <- function(aggregate_projection,density_source,
    territory_reference,aedar_content_version=aedar_aggregate_content_version(aggregate_projection),
    reference_content_version,littoral_source=NULL) {
  if(!is.list(aggregate_projection)||!is.data.frame(aggregate_projection$facts))
    stop("AEDAR comparison requires the canonical territorial aggregate projection",call.=FALSE)
  if(is.null(aggregate_projection$source$vintage)||aggregate_projection$source$vintage!=AEDAR_AGGREGATE_VINTAGE||
     !nzchar(aedar_content_version)||!nzchar(reference_content_version))
    stop("AEDAR comparison source/reference version contract is invalid",call.=FALSE)
  if(!identical(aedar_content_version,aedar_aggregate_content_version(aggregate_projection)))
    stop("AEDAR comparison source version does not match canonical aggregate content",call.=FALSE)
  if(!all(c("territory_type","territory_id","epci_id","density_class_code")%in%names(territory_reference)))
    stop("AEDAR comparison requires versioned territory-reference membership",call.=FALSE)
  if(!is.list(density_source)||!is.data.frame(density_source$facts)||
     !is.list(density_source$density_reference)||length(density_source$artifact_sha256)!=1L||
     !grepl("^[0-9a-fA-F]{64}$",density_source$artifact_sha256))
    stop("AEDAR comparison requires a validated materialized density aggregate",call.=FALSE)
  validated_density<-validate_aedar_density_aggregate(density_source$facts,density_source$density_reference)
  if(!identical(validated_density$content_version,density_source$content_version)||
     !identical(validated_density$input_content_version,density_source$input_content_version)||
     !setequal(names(validated_density$input_hashes),names(density_source$input_hashes))||
     any(validated_density$input_hashes[names(density_source$input_hashes)]!=density_source$input_hashes)||
     !identical(density_source$source_snapshot_id,AEDAR_AGGREGATE_VINTAGE))
    stop("AEDAR materialized density source identity is inconsistent",call.=FALSE)
  validate_aedar_density_membership(density_source,territory_reference)
  communes<-territory_reference[territory_reference$territory_type=="commune",,drop=FALSE]
  density<-density_source$facts
  if(!all(c("density_class_code","TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",AEDAR_AGGREGATE_MEASURES)%in%names(density)))
    stop("Materialized AEDAR density aggregate is incomplete",call.=FALSE)
  input_hashes<-c(density_source$input_hashes,
    density_artifact=density_source$artifact_sha256,
    density_aggregate_content_version=density_source$content_version,
    density_reference_identity=density_source$density_reference$identity,
    density_reference_sha256=density_source$density_reference$sha256,
    density_reference_vintage=density_source$density_reference$vintage)
  littoral_facts<-NULL
  if(!is.null(littoral_source)) {
    validated_littoral<-validate_aedar_littoral_aggregate(littoral_source$facts,littoral_source$littoral_reference)
    validate_aedar_littoral_membership(littoral_source,territory_reference)
    input_hashes<-c(input_hashes,
      littoral_artifact=littoral_source$artifact_sha256,
      littoral_aggregate_content_version=littoral_source$content_version,
      littoral_reference_identity=littoral_source$littoral_reference$identity,
      littoral_reference_sha256=littoral_source$littoral_reference$sha256,
      littoral_reference_vintage=littoral_source$littoral_reference$vintage,
      littoral_classification_content_version=aedar_littoral_classification_content_version(reference_content_version))
    littoral_facts<-littoral_source$facts
  }
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  expected_input_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  input_content_version<-expected_input_version
  project_aedar_fixed_comparisons(aggregate_projection$facts,territory_reference,
    aedar_content_version,reference_content_version,density,input_content_version,input_hashes,
    littoral_group_facts=littoral_facts)
}

project_aedar_comparison_publication <- function(aggregate_projection,density_source,
    territory_reference,reference_content_version,directory=file.path("data","processed","aedar"),
    aedar_content_version=aedar_aggregate_content_version(aggregate_projection),littoral_source=NULL) {
  if(!is.list(aggregate_projection)||!is.data.frame(aggregate_projection$facts)||
     is.null(aggregate_projection$source$vintage)||aggregate_projection$source$vintage!=AEDAR_AGGREGATE_VINTAGE||
     !identical(aedar_content_version,aedar_aggregate_content_version(aggregate_projection))||
     length(reference_content_version)!=1L||is.na(reference_content_version)||!nzchar(reference_content_version))
    stop("AEDAR comparison source/reference version contract is invalid",call.=FALSE)
  required_ref<-c("territory_type","territory_id","epci_id","density_class_code")
  if(!all(required_ref%in%names(territory_reference))) stop("AEDAR comparison requires versioned territory-reference membership",call.=FALSE)
  if(!is.list(density_source)||!is.data.frame(density_source$facts)||
     !is.list(density_source$density_reference)||length(density_source$artifact_sha256)!=1L||
     !grepl("^[0-9a-fA-F]{64}$",density_source$artifact_sha256))
    stop("AEDAR comparison requires a validated materialized density aggregate",call.=FALSE)
  validated_density<-validate_aedar_density_aggregate(density_source$facts,density_source$density_reference)
  if(!identical(validated_density$content_version,density_source$content_version)||
     !identical(validated_density$input_content_version,density_source$input_content_version)||
     !setequal(names(validated_density$input_hashes),names(density_source$input_hashes))||
     any(validated_density$input_hashes[names(density_source$input_hashes)]!=density_source$input_hashes)||
     !identical(density_source$source_snapshot_id,AEDAR_AGGREGATE_VINTAGE))
    stop("AEDAR materialized density source identity is inconsistent",call.=FALSE)
  validate_aedar_density_membership(density_source,territory_reference)
  membership<-aedar_comparison_membership_rows(territory_reference)
  comparison_classes<-unique(membership$group_id[membership$comparison_context=="density_class"])
  comparison_density_facts<-density_source$facts[
    density_source$facts$density_class_code%in%comparison_classes,,drop=FALSE]
  density_class_summaries<-project_aedar_density_class_summary(comparison_density_facts,
    aggregate_projection$source)
  # A third fixed context is published only when the classified artifact and a
  # complete served C/NC membership are both present. Otherwise this is a valid
  # pre-extension generation: zero littoral groups, zero sibling rows.
  comparison_statuses<-unique(membership$group_id[membership$comparison_context=="littoral"])
  littoral_facts<-NULL; littoral_class_summaries<-NULL
  input_hashes<-c(density_source$input_hashes,density_artifact=density_source$artifact_sha256,
    density_aggregate_content_version=density_source$content_version,
    density_reference_identity=density_source$density_reference$identity,
    density_reference_sha256=density_source$density_reference$sha256,
    density_reference_vintage=density_source$density_reference$vintage)
  if(!is.null(littoral_source)&&length(comparison_statuses)) {
    validated_littoral<-validate_aedar_littoral_aggregate(littoral_source$facts,littoral_source$littoral_reference)
    validate_aedar_littoral_membership(littoral_source,territory_reference)
    input_hashes<-c(input_hashes,
      littoral_artifact=littoral_source$artifact_sha256,
      littoral_aggregate_content_version=littoral_source$content_version,
      littoral_reference_identity=littoral_source$littoral_reference$identity,
      littoral_reference_sha256=littoral_source$littoral_reference$sha256,
      littoral_reference_vintage=littoral_source$littoral_reference$vintage,
      littoral_classification_content_version=aedar_littoral_classification_content_version(reference_content_version))
    littoral_facts<-littoral_source$facts[
      littoral_source$facts$littoral_code%in%comparison_statuses,,drop=FALSE]
    littoral_class_summaries<-project_aedar_littoral_summary(littoral_facts,
      aggregate_projection$source)
  }
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  input_content_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  axis<-read_aedar_typequ_registry()
  writer<-function(typequ) {
    facts<-aggregate_projection$facts[aggregate_projection$facts$TYPEQU==typequ,,drop=FALSE]
    density_facts<-density_source$facts[density_source$facts$TYPEQU==typequ,,drop=FALSE]
    littoral_part<-if(is.null(littoral_facts)) NULL else littoral_facts[littoral_facts$TYPEQU==typequ,,drop=FALSE]
    chunk<-project_aedar_fixed_comparisons(facts,territory_reference,
      aedar_content_version,reference_content_version,density_facts,input_content_version,
      input_hashes,typequ_codes=typequ,calculate_content_version=FALSE,
      littoral_group_facts=littoral_part)
    chunk
  }
  write_aedar_comparison_canonical(writer,directory,list(
    source_snapshot_id=AEDAR_AGGREGATE_VINTAGE,aedar_content_version=aedar_content_version,
    reference_content_version=reference_content_version,input_content_version=input_content_version,
    input_identity=input_identity,membership=membership,typequ_axis=axis$TYPEQU,
    typequ_axis_sha256=AEDAR_TYPEQU_REGISTRY_SHA256,
    density_class_summaries=density_class_summaries,
    littoral_summaries=littoral_class_summaries))
}

validate_aedar_comparison_projection <- function(x) {
  group_cols<-c(AEDAR_COMPARISON_GROUP_COLUMNS,"aedar_content_version","reference_content_version","input_content_version","input_identity","content_version")
  if(!is.list(x)||!all(c("groups","territories","content_version","aedar_content_version","reference_content_version","input_content_version","input_identity")%in%names(x))||
     !setequal(names(x$groups),group_cols)||nrow(x$territories)!=0L||ncol(x$territories)!=0L)
    stop("Invalid AEDAR comparison projection shape",call.=FALSE)
  if(any(!x$groups$comparison_context%in%c("density_class","littoral","same_level"))||
      any(x$groups$comparison_context%in%c("density_class","littoral")&x$groups$territory_type!="commune")||
      any(x$groups$comparison_context=="littoral"&!x$groups$group_id%in%CLASSES_LITTORAL_DOMAINE)||
      any(x$groups$comparison_context=="same_level"&!x$groups$territory_type%in%c("epci","departement"))||
     any(!x$groups$measure%in%AEDAR_AGGREGATE_MEASURES)||
     anyDuplicated(x$groups[c("comparison_context","group_id","territory_type","TYPEQU","measure")])||
     any(x$groups$statistic!=ifelse(x$groups$comparison_context%in%c("density_class","littoral"),"pooled","median"))||
     any(x$groups$statistic=="median"&(!is.na(x$groups$n_addresses)|!is.na(x$groups$n_observed)|!is.na(x$groups$coverage_status))))
    stop("Invalid AEDAR reference comparison keys or source counts",call.=FALSE)
  if(!all(c("density_class","same_level")%in%unique(x$groups$comparison_context)))
    stop("AEDAR reference comparison projection omits a declared context",call.=FALSE)
  typequ_axis<-read_aedar_typequ_registry()$TYPEQU
  if(any(!x$groups$TYPEQU%in%typequ_axis)||any(!x$groups$measure%in%AEDAR_AGGREGATE_MEASURES))
    stop("AEDAR comparison is missing the full TYPEQU × measure domain",call.=FALSE)
  scope_columns<-c("comparison_context","group_id","territory_type")
  scope_key<-function(frame) do.call(paste,c(frame[scope_columns],sep="\r"))
  expected_cross_product<-length(typequ_axis)*length(AEDAR_AGGREGATE_MEASURES)
  for(scope in unique(scope_key(x$groups))) if(sum(scope_key(x$groups)==scope)!=expected_cross_product)
    stop("AEDAR reference group is missing the full TYPEQU × measure domain",call.=FALSE)
  for(field in c("content_version","aedar_content_version","reference_content_version","input_content_version","input_identity")) {
    if(any(as.character(x$groups[[field]])!=x[[field]]))
      stop("AEDAR comparison rows disagree with publication versions",call.=FALSE)
  }
  unhashed_groups<-x$groups[setdiff(group_cols,"content_version")]
  unhashed_territories<-x$territories[setdiff(AEDAR_COMPARISON_TERRITORY_COLUMNS,"content_version")]
  calculated<-aedar_comparison_content_version(unhashed_groups,unhashed_territories)
  if(!identical(calculated,x$content_version)) stop("AEDAR comparison content version does not match projection",call.=FALSE)
  if(!identical(paste(as.character(openssl::sha256(charToRaw(x$input_identity))),collapse=""),x$input_content_version))
    stop("AEDAR comparison input provenance hash does not match its identity",call.=FALSE)
  invisible(x)
}

validate_aedar_comparison_membership <- function(x,territory_reference) {
  required<-c("territory_type","territory_id","epci_id","density_class_code")
  if(!all(required%in%names(territory_reference))) stop("AEDAR comparison membership reference is incomplete",call.=FALSE)
  expected<-aedar_comparison_membership_rows(territory_reference)
  keycols<-c("comparison_context","group_id","territory_type")
  actual<-unique(x$groups[keycols])
  expected_keys<-unique(expected[keycols])
  key<-function(z) do.call(paste,c(z[keycols],sep="\r"))
  if(!setequal(key(actual),key(expected_keys))) stop("AEDAR comparison contexts/groups differ from published membership",call.=FALSE)
  invisible(TRUE)
}

AEDAR_COMPARISON_GROUP_COLUMNS<-c("comparison_context","group_id","territory_type","TYPEQU","measure","statistic","value",
  "n_addresses","n_observed","coverage_status")
AEDAR_COMPARISON_TERRITORY_COLUMNS<-character()

aedar_comparison_membership_rows <- function(territory_reference) {
  refs<-territory_reference; refs$territory_id<-as.character(refs$territory_id)
  region<-refs$territory_id[refs$territory_type=="region"]
  if(length(region)!=1L) stop("AEDAR comparison membership requires one region",call.=FALSE)
  communes<-refs[refs$territory_type=="commune",,drop=FALSE]
  rows<-list(); add<-function(context,id,type,members) {
    if(length(members)) rows[[length(rows)+1L]]<<-data.frame(comparison_context=context,
      group_id=as.character(id),territory_type=type,stringsAsFactors=FALSE)
  }
  for(id in sort(unique(communes$density_class_code[!is.na(communes$density_class_code)&nzchar(communes$density_class_code)])))
    add("density_class",id,"commune",communes$territory_id[communes$density_class_code==id])
  # The littoral fixed context uses the served C/NC classification as the exact
  # same-status peer set. A commune without a classification is never folded
  # into another group: it is simply absent from both scopes (fail closed at
  # read time when the focal is unclassified).
  if("littoral_code"%in%names(communes))
    for(id in sort(intersect(CLASSES_LITTORAL_DOMAINE,unique(as.character(communes$littoral_code)))))
      add("littoral",id,"commune",communes$territory_id[as.character(communes$littoral_code)==id])
  for(type in c("epci","departement")) add("same_level",region,type,refs$territory_id[refs$territory_type==type])
  result<-dplyr::bind_rows(rows)
  if(anyDuplicated(result[c("comparison_context","group_id","territory_type")]))
    stop("AEDAR published comparison scopes contain duplicate keys",call.=FALSE)
  result
}

aedar_comparison_part_content_hash <- function(groups,territories) {
  aedar_comparison_content_version(groups,territories)
}

aedar_density_class_summary_content_hash <- function(summaries) {
  aedar_comparison_content_version(summaries,data.frame())
}

validate_aedar_density_class_summary <- function(summaries,membership,
    measure_count=nrow(aedar_aggregate_reading_bindings())) {
  if(!is.data.frame(summaries)||!identical(names(summaries),AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS)||
     !is.data.frame(membership)||!all(c("comparison_context","group_id","territory_type")%in%names(membership))||
     anyNA(summaries[c("group_id","measure","status","coverage_status","source_id","vintage","source_url","licence","attribution")])||
     anyDuplicated(summaries[c("group_id","measure")]))
    stop("AEDAR density-class summary has an invalid schema or duplicate key",call.=FALSE)
  classes<-sort(unique(as.character(membership$group_id[membership$comparison_context=="density_class"&
    membership$territory_type=="commune"])))
  measures<-aedar_aggregate_reading_bindings()$measure
  if(!length(classes)||measure_count!=length(measures)||nrow(summaries)!=length(classes)*measure_count||
     !setequal(unique(as.character(summaries$group_id)),classes)||!setequal(summaries$measure,measures))
    stop("AEDAR density-class summary omits a published class or registry-wide reading",call.=FALSE)
  for(group_id in classes) {
    group<-summaries[summaries$group_id==group_id,,drop=FALSE]
    if(nrow(group)!=measure_count||!setequal(group$measure,measures))
      stop("AEDAR density-class summary has incomplete class × reading coverage",call.=FALSE)
  }
  available<-summaries$status=="available"
  unavailable<-summaries$status=="unavailable"
  if(any(!available&!unavailable)||any(available&(!is.finite(summaries$value)|summaries$value<0|is.na(summaries$n_typequ)|
       summaries$n_typequ!=AEDAR_TYPEQU_REGISTRY_COUNT|is.na(summaries$n_addresses)|summaries$n_addresses<=0|
       is.na(summaries$n_observed)|summaries$n_observed<0|
       summaries$n_observed>summaries$n_typequ*summaries$n_addresses|summaries$coverage_status!="covered"))||
     any(unavailable&(!is.na(summaries$value)|!is.na(summaries$n_typequ)|
       (!is.na(summaries$n_addresses)&summaries$n_addresses<0)|
       (!is.na(summaries$n_observed)&summaries$n_observed<0))))
    stop("AEDAR density-class summary violates the pooled availability/support law",call.=FALSE)
  source_columns<-c("source_id","vintage","source_url","licence","attribution","reference_date","publication_date")
  if(any(vapply(summaries[source_columns],function(column) length(unique(column))!=1L,logical(1))))
    stop("AEDAR density-class summary mixes source provenance",call.=FALSE)
  invisible(summaries)
}

aedar_littoral_summary_content_hash <- function(summaries) {
  aedar_comparison_content_version(summaries,data.frame())
}

validate_aedar_littoral_summary <- function(summaries,membership,
    measure_count=nrow(aedar_aggregate_reading_bindings())) {
  if(!is.data.frame(summaries)||!identical(names(summaries),AEDAR_LITTORAL_SUMMARY_COLUMNS)||
     !is.data.frame(membership)||!all(c("comparison_context","group_id","territory_type")%in%names(membership))||
     anyNA(summaries[c("group_id","measure","status","coverage_status","source_id","vintage","source_url","licence","attribution")])||
     anyDuplicated(summaries[c("group_id","measure")]))
    stop("AEDAR littoral summary has an invalid schema or duplicate key",call.=FALSE)
  statuses<-sort(unique(as.character(membership$group_id[membership$comparison_context=="littoral"&
    membership$territory_type=="commune"])))
  if(!all(statuses%in%CLASSES_LITTORAL_DOMAINE))
    stop("AEDAR littoral summary membership has an invalid C/NC status",call.=FALSE)
  measures<-aedar_aggregate_reading_bindings()$measure
  if(!length(statuses)||measure_count!=length(measures)||nrow(summaries)!=length(statuses)*measure_count||
     !setequal(unique(as.character(summaries$group_id)),statuses)||!setequal(summaries$measure,measures))
    stop("AEDAR littoral summary omits a published status or registry-wide reading",call.=FALSE)
  for(group_id in statuses) {
    group<-summaries[summaries$group_id==group_id,,drop=FALSE]
    if(nrow(group)!=measure_count||!setequal(group$measure,measures))
      stop("AEDAR littoral summary has incomplete status × reading coverage",call.=FALSE)
  }
  available<-summaries$status=="available"
  unavailable<-summaries$status=="unavailable"
  if(any(!available&!unavailable)||any(available&(!is.finite(summaries$value)|summaries$value<0|is.na(summaries$n_typequ)|
       summaries$n_typequ!=AEDAR_TYPEQU_REGISTRY_COUNT|is.na(summaries$n_addresses)|summaries$n_addresses<=0|
       is.na(summaries$n_observed)|summaries$n_observed<0|
       summaries$n_observed>summaries$n_typequ*summaries$n_addresses|summaries$coverage_status!="covered"))||
      any(unavailable&(!is.na(summaries$value)|!is.na(summaries$n_typequ)|
        (!is.na(summaries$n_addresses)&summaries$n_addresses<0)|
        (!is.na(summaries$n_observed)&summaries$n_observed<0))))
    stop("AEDAR littoral summary violates the pooled availability/support law",call.=FALSE)
  source_columns<-c("source_id","vintage","source_url","licence","attribution","reference_date","publication_date")
  if(any(vapply(summaries[source_columns],function(column) length(unique(column))!=1L,logical(1))))
    stop("AEDAR littoral summary mixes source provenance",call.=FALSE)
  invisible(summaries)
}

validate_aedar_comparison_part <- function(groups,territories,typequ,membership) {
  if(!identical(names(groups),AEDAR_COMPARISON_GROUP_COLUMNS)||
     !identical(names(territories),character())||nrow(territories)!=0L||!nrow(groups)||any(groups$TYPEQU!=typequ)||
     anyNA(groups[c("comparison_context","group_id","territory_type","measure","statistic")])||
     anyDuplicated(groups[c("comparison_context","group_id","territory_type","TYPEQU","measure")]))
    stop("AEDAR comparison partition has an invalid schema or duplicate key",call.=FALSE)
  expected_statistic<-ifelse(groups$comparison_context%in%c("density_class","littoral"),"pooled","median")
  if(any(groups$statistic!=expected_statistic)) stop("AEDAR comparison partition has an invalid fixed-context statistic",call.=FALSE)
  expected_scopes<-unique(membership[c("comparison_context","group_id","territory_type")])
  actual_scopes<-unique(groups[c("comparison_context","group_id","territory_type")])
  key<-function(x) do.call(paste,c(x,sep="\r"))
  if(!setequal(key(expected_scopes),key(actual_scopes))) stop("AEDAR comparison partition omits fixed contexts or groups",call.=FALSE)
  for(i in seq_len(nrow(expected_scopes))) {
    s<-expected_scopes[i,,drop=FALSE]
    group<-groups[groups$comparison_context==s$comparison_context&groups$group_id==s$group_id&groups$territory_type==s$territory_type,,drop=FALSE]
    if(nrow(group)!=length(AEDAR_AGGREGATE_MEASURES)||!setequal(group$measure,AEDAR_AGGREGATE_MEASURES))
      stop("AEDAR reference partition has incomplete measure coverage",call.=FALSE)
  }
  invisible(TRUE)
}

aedar_comparison_manifest_version <- function(manifest) {
  persisted_fields<-c("schema_version","publication_mode","source_snapshot_id","aedar_content_version",
    "reference_content_version","input_content_version","input_identity","typequ_axis",
    "typequ_axis_sha256","group_columns","territory_columns","membership",
    "group_row_count","territory_row_count","density_class_summaries","littoral_summaries","parts")
  payload<-manifest[persisted_fields]
  payload$parts<-lapply(payload$parts,function(p) p[c("TYPEQU","group_rows","territory_rows","content_sha256")])
  payload$density_class_summaries<-payload$density_class_summaries[
    c("row_count","class_count","measure_count","content_sha256")]
  lit<-payload$littoral_summaries
  payload$littoral_summaries<-if(is.null(lit))
    list(row_count=0L,status_count=0L,measure_count=0L,content_sha256="") else
    lit[c("row_count","status_count","measure_count","content_sha256")]
  paste(as.character(openssl::sha256(charToRaw(as.character(jsonlite::toJSON(payload,auto_unbox=TRUE,
    dataframe="rows",null="null",digits=NA,pretty=FALSE))))),collapse="")
}

install_aedar_comparison_manifest <- function(staged,target) fs::file_move(staged,target)

validate_aedar_comparison_input_identity <- function(identity,input_content_version,reference_content_version=NULL,require_littoral=FALSE) {
  base_names<-c(paste0("mode:",AEDAR_ADDRESS_SOURCE_MODES),"address_origins","density_reference",
    "density_artifact","density_aggregate_content_version","density_reference_identity",
    "density_reference_sha256","density_reference_vintage")
  littoral_names<-c("littoral_artifact","littoral_aggregate_content_version",
    "littoral_reference_identity","littoral_reference_sha256",
    "littoral_classification_content_version","littoral_reference_vintage")
  expected_names<-if(isTRUE(require_littoral)) c(base_names,littoral_names) else base_names
  values<-tryCatch(jsonlite::fromJSON(identity,simplifyVector=TRUE),error=function(e) NULL)
  if(is.list(values)) values<-unlist(values,use.names=TRUE)
  manifest<-MANIFEST_CLASSES_DENSITE
  littoral_manifest<-MANIFEST_CLASSES_LITTORAL
  if(is.null(values)||!is.atomic(values)||is.null(names(values))||anyDuplicated(names(values))||
     !setequal(names(values),expected_names)||anyNA(values)||
     !identical(paste(as.character(openssl::sha256(charToRaw(identity))),collapse=""),input_content_version)||
     any(!grepl("^[0-9a-fA-F]{64}$",as.character(values[c(paste0("mode:",AEDAR_ADDRESS_SOURCE_MODES),
        "address_origins","density_reference","density_artifact","density_aggregate_content_version","density_reference_sha256")])) )||
     !identical(as.character(values[["density_reference_identity"]]),as.character(manifest[["id"]][[1L]]))||
     !identical(tolower(as.character(values[["density_reference_sha256"]])),tolower(as.character(manifest[["sha256"]][[1L]])))||
     !identical(as.character(values[["density_reference_vintage"]]),as.character(manifest[["vintage"]][[1L]]))||
     (isTRUE(require_littoral)&&(
        # The first three are genuine file/aggregate digests and stay strict
        # 64-hex. The classification version is a token: check it SEMANTICALLY
        # against the manifest reference through the producer's own helper
        # (#1154) rather than imposing a false digest format on it.
       any(!grepl("^[0-9a-fA-F]{64}$",as.character(values[c("littoral_artifact","littoral_aggregate_content_version",
         "littoral_reference_sha256")])) )||
       !identical(as.character(values[["littoral_classification_content_version"]]),
         as.character(aedar_littoral_classification_content_version(reference_content_version)))||
       !identical(as.character(values[["littoral_reference_identity"]]),as.character(littoral_manifest[["id"]][[1L]]))||
       !identical(tolower(as.character(values[["littoral_reference_sha256"]])),tolower(as.character(littoral_manifest[["sha256"]][[1L]])))||
       !identical(as.character(values[["littoral_reference_vintage"]]),as.character(littoral_manifest[["vintage"]][[1L]])))))
    stop("AEDAR comparison input identity omits or changes a pinned source/reference",call.=FALSE)
  invisible(values)
}

write_aedar_comparison_canonical <- function(part_builder,directory=file.path("data","processed","aedar"),metadata) {
  if(!is.function(part_builder)||!is.list(metadata)||!all(c("source_snapshot_id","aedar_content_version",
      "reference_content_version","input_content_version","input_identity","membership","typequ_axis","typequ_axis_sha256",
      "density_class_summaries")%in%names(metadata)))
    stop("AEDAR comparison canonical writer requires a bounded part builder and complete manifest metadata",call.=FALSE)
  if(!identical(paste(as.character(openssl::sha256(charToRaw(metadata$input_identity))),collapse=""),metadata$input_content_version)||
     !identical(metadata$source_snapshot_id,AEDAR_AGGREGATE_VINTAGE)||
     !identical(metadata$typequ_axis_sha256,AEDAR_TYPEQU_REGISTRY_SHA256)||
     !identical(metadata$typequ_axis,read_aedar_typequ_registry()$TYPEQU))
    stop("AEDAR comparison manifest provenance or TYPEQU pin is invalid",call.=FALSE)
  density_summaries<-as.data.frame(metadata$density_class_summaries[,AEDAR_DENSITY_CLASS_SUMMARY_COLUMNS,drop=FALSE],
    stringsAsFactors=FALSE)
  validate_aedar_density_class_summary(density_summaries,metadata$membership)
  dir.create(directory,recursive=TRUE,showWarnings=FALSE)
  generations<-file.path(directory,"generations"); dir.create(generations,recursive=TRUE,showWarnings=FALSE)
  generation<-tempfile("generation-",tmpdir=generations)
  if(!dir.create(generation)) stop("Could not create private AEDAR comparison generation",call.=FALSE)
  installed<-FALSE
  on.exit(if(!installed&&dir.exists(generation)) unlink(generation,recursive=TRUE,force=TRUE),add=TRUE)
  density_summary_path<-file.path(generation,"density-class-summaries.parquet")
  nanoparquet::write_parquet(density_summaries,density_summary_path)
  checked_density_summaries<-as.data.frame(nanoparquet::read_parquet(density_summary_path),stringsAsFactors=FALSE)
  rownames(checked_density_summaries)<-NULL
  validate_aedar_density_class_summary(checked_density_summaries,metadata$membership)
  density_summary_hash<-aedar_density_class_summary_content_hash(checked_density_summaries)
  # Sibling littoral summary. A pre-extension generation carries no littoral
  # groups and an empty descriptor; it never reuses the density descriptor or
  # inserts C/NC into the density PK/count contract.
  littoral_rows<-if(is.null(metadata$littoral_summaries)) 0L else nrow(metadata$littoral_summaries)
  if(littoral_rows>0L) {
    littoral_summaries<-as.data.frame(metadata$littoral_summaries[,AEDAR_LITTORAL_SUMMARY_COLUMNS,drop=FALSE],stringsAsFactors=FALSE)
    validate_aedar_littoral_summary(littoral_summaries,metadata$membership)
    littoral_summary_path<-file.path(generation,"littoral-summaries.parquet")
    nanoparquet::write_parquet(littoral_summaries,littoral_summary_path)
    checked_littoral_summaries<-as.data.frame(nanoparquet::read_parquet(littoral_summary_path),stringsAsFactors=FALSE)
    rownames(checked_littoral_summaries)<-NULL
    validate_aedar_littoral_summary(checked_littoral_summaries,metadata$membership)
    littoral_descriptor<-list(path=paste0("generations/",basename(generation),"/",basename(littoral_summary_path)),
      row_count=nrow(checked_littoral_summaries),
      status_count=length(unique(checked_littoral_summaries$group_id)),
      measure_count=nrow(aedar_aggregate_reading_bindings()),typequ_count=length(metadata$typequ_axis),
      content_sha256=aedar_littoral_summary_content_hash(checked_littoral_summaries))
  } else littoral_descriptor<-list(path="",row_count=0L,status_count=0L,
    measure_count=nrow(aedar_aggregate_reading_bindings()),typequ_count=length(metadata$typequ_axis),content_sha256="")
  parts<-vector("list",length(metadata$typequ_axis)); total_groups<-total_territories<-0
  for(i in seq_along(metadata$typequ_axis)) {
    code<-metadata$typequ_axis[[i]]
    projection<-part_builder(code)
    groups<-as.data.frame(projection$groups[,AEDAR_COMPARISON_GROUP_COLUMNS,drop=FALSE],stringsAsFactors=FALSE)
    territories<-as.data.frame(projection$territories[,AEDAR_COMPARISON_TERRITORY_COLUMNS,drop=FALSE],stringsAsFactors=FALSE)
    rownames(groups)<-NULL; rownames(territories)<-NULL
    validate_aedar_comparison_part(groups,territories,code,metadata$membership)
    part_hash<-aedar_comparison_part_content_hash(groups,territories)
    group_path<-file.path(generation,paste0(code,"-groups.parquet"))
    territory_path<-file.path(generation,paste0(code,"-territories.parquet"))
    nanoparquet::write_parquet(groups,group_path); nanoparquet::write_parquet(territories,territory_path)
    check_groups<-as.data.frame(nanoparquet::read_parquet(group_path),stringsAsFactors=FALSE)
    check_territories<-as.data.frame(nanoparquet::read_parquet(territory_path),stringsAsFactors=FALSE)
    rownames(check_groups)<-NULL; rownames(check_territories)<-NULL
    validate_aedar_comparison_part(check_groups,check_territories,code,metadata$membership)
    if(!identical(aedar_comparison_part_content_hash(check_groups,check_territories),part_hash))
      stop("AEDAR comparison partition changed during Parquet round-trip",call.=FALSE)
    parts[[i]]<-list(TYPEQU=code,groups=paste0("generations/",basename(generation),"/",basename(group_path)),
      territories=paste0("generations/",basename(generation),"/",basename(territory_path)),
      group_rows=nrow(groups),territory_rows=nrow(territories),content_sha256=part_hash)
    total_groups<-total_groups+nrow(groups); total_territories<-total_territories+nrow(territories)
  }
  manifest<-list(schema_version=3L,publication_mode="reference_only",source_snapshot_id=metadata$source_snapshot_id,
    aedar_content_version=metadata$aedar_content_version,reference_content_version=metadata$reference_content_version,
    input_content_version=metadata$input_content_version,input_identity=metadata$input_identity,
    typequ_axis=metadata$typequ_axis,typequ_axis_sha256=metadata$typequ_axis_sha256,
    group_columns=AEDAR_COMPARISON_GROUP_COLUMNS,territory_columns=AEDAR_COMPARISON_TERRITORY_COLUMNS,
    membership=metadata$membership,group_row_count=total_groups,territory_row_count=total_territories,
    density_class_summaries=list(path=paste0("generations/",basename(generation),"/",basename(density_summary_path)),
       row_count=nrow(checked_density_summaries),class_count=length(unique(checked_density_summaries$group_id)),
       measure_count=nrow(aedar_aggregate_reading_bindings()),typequ_count=length(metadata$typequ_axis),
       content_sha256=density_summary_hash),
    littoral_summaries=littoral_descriptor,parts=parts)
  manifest$content_version<-aedar_comparison_manifest_version(manifest)
  validate_aedar_comparison_manifest(manifest,directory,verify_parts=FALSE)
  target<-file.path(directory,"aedar_comparison_manifest.json")
  staged<-tempfile("aedar-manifest-",tmpdir=directory,fileext=".json")
  writeLines(as.character(jsonlite::toJSON(manifest,auto_unbox=TRUE,dataframe="rows",null="null",digits=NA,pretty=FALSE)),staged,useBytes=TRUE)
  validate_aedar_comparison_manifest_file(staged,directory)
  on.exit(if(file.exists(staged)) unlink(staged),add=TRUE)
  install_aedar_comparison_manifest(staged,target)
  installed<-TRUE
  manifest$manifest_path<-normalizePath(target,winslash="/",mustWork=TRUE)
  manifest$directory<-normalizePath(directory,winslash="/",mustWork=TRUE)
  invisible(manifest)
}

validate_aedar_comparison_manifest <- function(manifest,directory,verify_parts=TRUE) {
  if(!is.list(manifest)||is.null(manifest$schema_version)||as.integer(manifest$schema_version)!=3L||
     !identical(manifest$publication_mode,"reference_only"))
    stop("Legacy AEDAR peer/rank artifact is incompatible; regenerate the reference-only manifest with scripts/publish-aedar-aggregates.R --check",call.=FALSE)
  required<-c("schema_version","publication_mode","source_snapshot_id","aedar_content_version","reference_content_version",
     "input_content_version","input_identity","typequ_axis","typequ_axis_sha256","group_columns",
     "territory_columns","membership","group_row_count","territory_row_count","density_class_summaries","littoral_summaries","parts","content_version")
  if(!is.list(manifest)||!all(required%in%names(manifest))||
     manifest$source_snapshot_id!=AEDAR_AGGREGATE_VINTAGE||
     !identical(manifest$typequ_axis,read_aedar_typequ_registry()$TYPEQU)||
     !identical(manifest$typequ_axis_sha256,AEDAR_TYPEQU_REGISTRY_SHA256)||
     !identical(manifest$group_columns,AEDAR_COMPARISON_GROUP_COLUMNS)||
     !identical(manifest$territory_columns,AEDAR_COMPARISON_TERRITORY_COLUMNS)||
     !is.character(manifest$aedar_content_version)||length(manifest$aedar_content_version)!=1L||!nzchar(manifest$aedar_content_version)||
     !is.character(manifest$reference_content_version)||length(manifest$reference_content_version)!=1L||!nzchar(manifest$reference_content_version)||
     !is.character(manifest$input_content_version)||length(manifest$input_content_version)!=1L||
     !is.character(manifest$input_identity)||length(manifest$input_identity)!=1L||
     !isTRUE(tryCatch({validate_aedar_comparison_input_identity(manifest$input_identity,manifest$input_content_version,
        reference_content_version=manifest$reference_content_version,
        require_littoral=is.list(manifest$littoral_summaries)&&isTRUE(manifest$littoral_summaries$row_count>0L));TRUE},error=function(e) FALSE))||
     !identical(aedar_comparison_manifest_version(manifest),manifest$content_version)||
     length(manifest$parts)!=length(manifest$typequ_axis))
    stop("AEDAR comparison manifest schema, axis, or provenance is invalid",call.=FALSE)
  membership<-as.data.frame(manifest$membership,stringsAsFactors=FALSE)
  if(!all(c("comparison_context","group_id","territory_type")%in%names(membership))||anyDuplicated(membership))
    stop("AEDAR comparison manifest membership is malformed",call.=FALSE)
  density_descriptor<-manifest$density_class_summaries
   if(!is.list(density_descriptor)||!all(c("path","row_count","class_count","measure_count","typequ_count","content_sha256")%in%names(density_descriptor))||
      !is.character(density_descriptor$path)||length(density_descriptor$path)!=1L||
      !is.numeric(density_descriptor$typequ_count)||length(density_descriptor$typequ_count)!=1L||
      is.na(density_descriptor$typequ_count)||density_descriptor$typequ_count<1L||
      density_descriptor$typequ_count!=length(manifest$typequ_axis)||
      !identical(basename(density_descriptor$path),"density-class-summaries.parquet")||
     grepl("(^|[/\\\\])[.][.]([/\\\\]|$)|^[A-Za-z]:",density_descriptor$path)||
     !grepl("^[0-9a-fA-F]{64}$",density_descriptor$content_sha256))
    stop("AEDAR comparison density summary descriptor is malformed",call.=FALSE)
  root<-normalizePath(directory,winslash="/",mustWork=TRUE)
  density_path<-normalizePath(file.path(directory,density_descriptor$path),winslash="/",mustWork=FALSE)
  if(!startsWith(density_path,paste0(root,"/generations/"))||!file.exists(density_path))
    stop("AEDAR comparison manifest references a missing/out-of-root density summary",call.=FALSE)
  if(verify_parts) {
    summaries<-as.data.frame(nanoparquet::read_parquet(density_path),stringsAsFactors=FALSE)
    rownames(summaries)<-NULL
    validate_aedar_density_class_summary(summaries,membership,density_descriptor$measure_count)
    if(nrow(summaries)!=density_descriptor$row_count||
       length(unique(summaries$group_id))!=density_descriptor$class_count||
       !identical(aedar_density_class_summary_content_hash(summaries),density_descriptor$content_sha256))
      stop("AEDAR density-class summary partition is missing, tampered, or incomplete",call.=FALSE)
  }
  # Sibling littoral summary descriptor. A zero-row descriptor is the valid
  # pre-extension generation: no C/NC groups were produced, so no sibling
  # publication exists. A non-empty descriptor must be complete, in-root and
  # hash-consistent; it never enters the density descriptor's counts.
  lit_desc<-manifest$littoral_summaries
  numeric1<-function(v) is.numeric(v)&&length(v)==1L&&!is.na(v)
  if(!is.list(lit_desc)||
     !all(c("path","row_count","status_count","measure_count","typequ_count","content_sha256")%in%names(lit_desc))||
     !numeric1(lit_desc$row_count)||!numeric1(lit_desc$status_count)||
     !numeric1(lit_desc$measure_count)||!numeric1(lit_desc$typequ_count)||
     lit_desc$row_count<0||lit_desc$status_count<0||
     lit_desc$typequ_count!=length(manifest$typequ_axis))
    stop("AEDAR comparison littoral summary descriptor is malformed",call.=FALSE)
  expected_statuses<-length(unique(as.character(membership$group_id[
    membership$comparison_context=="littoral"])))
  if(lit_desc$row_count>0L) {
    if(lit_desc$status_count!=expected_statuses||
       lit_desc$status_count<1L||lit_desc$measure_count<1L||
       lit_desc$row_count!=lit_desc$status_count*lit_desc$measure_count||
       !is.character(lit_desc$path)||length(lit_desc$path)!=1L||
       !identical(basename(lit_desc$path),"littoral-summaries.parquet")||
       grepl("(^|[/\\\\])[.][.]([/\\\\]|$)|^[A-Za-z]:",lit_desc$path)||
       !grepl("^[0-9a-fA-F]{64}$",lit_desc$content_sha256))
      stop("AEDAR comparison littoral summary descriptor is malformed",call.=FALSE)
    lit_path<-normalizePath(file.path(directory,lit_desc$path),winslash="/",mustWork=FALSE)
    if(!startsWith(lit_path,paste0(root,"/generations/"))||!file.exists(lit_path))
      stop("AEDAR comparison manifest references a missing/out-of-root littoral summary",call.=FALSE)
    if(verify_parts) {
      lit_summaries<-as.data.frame(nanoparquet::read_parquet(lit_path),stringsAsFactors=FALSE)
      rownames(lit_summaries)<-NULL
      validate_aedar_littoral_summary(lit_summaries,membership,lit_desc$measure_count)
      if(nrow(lit_summaries)!=lit_desc$row_count||
         length(unique(lit_summaries$group_id))!=lit_desc$status_count||
         !identical(aedar_littoral_summary_content_hash(lit_summaries),lit_desc$content_sha256))
        stop("AEDAR littoral summary partition is missing, tampered, or incomplete",call.=FALSE)
    }
  } else if(lit_desc$status_count!=0L||nzchar(as.character(lit_desc$path))||
            nzchar(as.character(lit_desc$content_sha256)))
    stop("AEDAR comparison pre-extension littoral descriptor is not empty",call.=FALSE)
  count_groups<-count_territories<-0
  for(i in seq_along(manifest$parts)) {
    p<-manifest$parts[[i]]; code<-manifest$typequ_axis[[i]]
    if(!identical(p$TYPEQU,code)||!identical(basename(p$groups),paste0(code,"-groups.parquet"))||
       !identical(basename(p$territories),paste0(code,"-territories.parquet"))||
       grepl("(^|[/\\\\])[.][.]([/\\\\]|$)|^[A-Za-z]:",p$groups)||grepl("(^|[/\\\\])[.][.]([/\\\\]|$)|^[A-Za-z]:",p$territories))
      stop("AEDAR comparison manifest contains an unsafe part path",call.=FALSE)
    gp<-normalizePath(file.path(directory,p$groups),winslash="/",mustWork=TRUE)
    tp<-normalizePath(file.path(directory,p$territories),winslash="/",mustWork=TRUE)
    if(!startsWith(gp,paste0(root,"/generations/"))||!startsWith(tp,paste0(root,"/generations/"))||
       !file.exists(gp)||!file.exists(tp)) stop("AEDAR comparison manifest references a missing/out-of-root partition",call.=FALSE)
    count_groups<-count_groups+p$group_rows; count_territories<-count_territories+p$territory_rows
    if(verify_parts) {
      groups<-as.data.frame(nanoparquet::read_parquet(gp),stringsAsFactors=FALSE)
      territories<-as.data.frame(nanoparquet::read_parquet(tp),stringsAsFactors=FALSE)
      rownames(groups)<-NULL; rownames(territories)<-NULL
      validate_aedar_comparison_part(groups,territories,code,membership)
      if(nrow(groups)!=p$group_rows||nrow(territories)!=p$territory_rows||
         !identical(aedar_comparison_part_content_hash(groups,territories),p$content_sha256))
        stop("AEDAR comparison partition is missing, tampered, or inconsistent",call.=FALSE)
    }
  }
  if(count_groups!=manifest$group_row_count||count_territories!=manifest$territory_row_count)
    stop("AEDAR comparison manifest row totals do not match its partitions",call.=FALSE)
  invisible(manifest)
}

read_aedar_comparison_canonical <- function(directory=file.path("data","processed","aedar"),verify_parts=TRUE) {
  path<-file.path(directory,"aedar_comparison_manifest.json")
  if(!file.exists(path)) stop("Canonical AEDAR comparison manifest is missing",call.=FALSE)
  manifest<-validate_aedar_comparison_manifest_file(path,directory,verify_parts=verify_parts)
  manifest$manifest_path<-normalizePath(path,winslash="/",mustWork=TRUE)
  manifest$directory<-normalizePath(directory,winslash="/",mustWork=TRUE)
  manifest
}

validate_aedar_comparison_manifest_file <- function(path,directory,verify_parts=TRUE) {
  manifest<-jsonlite::fromJSON(path,simplifyVector=FALSE)
  manifest$typequ_axis<-unlist(manifest$typequ_axis,use.names=FALSE)
  manifest$group_columns<-unlist(manifest$group_columns,use.names=FALSE)
  manifest$territory_columns<-if(length(manifest$territory_columns)) unlist(manifest$territory_columns,use.names=FALSE) else character()
  manifest$membership<-jsonlite::fromJSON(as.character(jsonlite::toJSON(manifest$membership,auto_unbox=TRUE)),simplifyDataFrame=TRUE)
  validate_aedar_comparison_manifest(manifest,directory,verify_parts=verify_parts)
  manifest
}

# ADR-0049 step 2 (#1139) : matérialiser la comparaison canonique en mémoire
# dans l'Artefact de ressource `aedar`. Le producteur garde ses Parquets ; le
# splitter attache cette structure immuable, liée à la référence territoriale
# de la sortie. Les chemins de génération (`tempfile()` du producteur) sont
# des données d'exécution volatiles : ils servent à LIRE les Parquets ici mais
# ne font JAMAIS partie du contenu haché de l'Artefact, sinon un rebuild identique
# changerait la version publiée.
descripteurs_artefact_aedar <- function(descripteur) {
  if (is.null(descripteur)) return(NULL)
  descripteur[setdiff(names(descripteur), "path")]
}

comparaison_aedar_pour_artefact <- function(directory, reference) {
  manifest <- read_aedar_comparison_canonical(directory, verify_parts = FALSE)
  if (!identical(as.character(manifest$reference_content_version),
                 as.character(reference$content_version)))
    stop("AEDAR comparison reference version differs from the sortie reference", call. = FALSE)
  groups <- do.call(rbind, lapply(manifest$parts, function(part) {
    g <- as.data.frame(nanoparquet::read_parquet(
      file.path(manifest$directory, part$groups)), stringsAsFactors = FALSE)
    names(g)[names(g) == "TYPEQU"] <- "typequ"
    g
  }))
  density <- as.data.frame(nanoparquet::read_parquet(
    file.path(manifest$directory, manifest$density_class_summaries$path)), stringsAsFactors = FALSE)
  littoral <- NULL
  desc <- manifest$littoral_summaries
  if (!is.null(desc) && isTRUE(desc$row_count > 0L))
    littoral <- as.data.frame(nanoparquet::read_parquet(
      file.path(manifest$directory, desc$path)), stringsAsFactors = FALSE)
  # A declared pooled preset whose summaries are missing fails loudly, never a
  # silently-NULL / "pre-extension generation" (#1300).
  pooled <- !is.na(groups$statistic) & as.character(groups$statistic) == "pooled"
  pooled_contexts <- unique(as.character(groups$comparison_context[pooled]))
  if ("density_class" %in% pooled_contexts) {
    if (is.null(manifest$density_class_summaries) ||
        !isTRUE(manifest$density_class_summaries$row_count > 0L) || !nrow(density))
      stop("AEDAR density_class preset is declared but its summary publication is missing", call. = FALSE)
  }
  if ("littoral" %in% pooled_contexts) {
    if (is.null(desc) || !isTRUE(desc$row_count > 0L) || is.null(littoral) || !nrow(littoral))
      stop("AEDAR littoral preset is declared but its summary publication is missing", call. = FALSE)
  }
  list(content_version = manifest$content_version,
    aedar_content_version = manifest$aedar_content_version,
    reference_content_version = manifest$reference_content_version,
    input_content_version = manifest$input_content_version,
    input_identity = manifest$input_identity,
    source_snapshot_id = manifest$source_snapshot_id,
    publication_mode = manifest$publication_mode,
    group_row_count = manifest$group_row_count,
    territory_row_count = manifest$territory_row_count,
    groups = groups, density_rows = density, littoral_rows = littoral,
    density_class_summaries = descripteurs_artefact_aedar(
      manifest$density_class_summaries),
    littoral_summaries = descripteurs_artefact_aedar(manifest$littoral_summaries),
    membership = manifest$membership)
}

# Deliberately separate small-fixture round trips; production canonical files
# are manifest/partition based and never reassemble the full territory table.
write_aedar_comparison_fixture <- function(x,directory) {
  validate_aedar_comparison_projection(x); dir.create(directory,recursive=TRUE,showWarnings=FALSE)
  nanoparquet::write_parquet(x$groups,file.path(directory,"fixture-groups.parquet"))
  nanoparquet::write_parquet(x$territories,file.path(directory,"fixture-territories.parquet"))
  invisible(directory)
}

read_aedar_comparison_fixture <- function(directory) {
  x<-list(groups=as.data.frame(nanoparquet::read_parquet(file.path(directory,"fixture-groups.parquet"))),
    territories=as.data.frame(nanoparquet::read_parquet(file.path(directory,"fixture-territories.parquet"))))
  fields<-c("content_version","aedar_content_version","reference_content_version","input_content_version","input_identity")
  versions<-lapply(fields,function(f) unique(as.character(c(x$groups[[f]],x$territories[[f]]))))
  if(any(lengths(versions)!=1L)) stop("AEDAR fixture comparison versions are inconsistent",call.=FALSE)
  names(versions)<-fields
  x$content_version<-versions$content_version; x$aedar_content_version<-versions$aedar_content_version
  x$reference_content_version<-versions$reference_content_version; x$input_content_version<-versions$input_content_version
  x$input_identity<-versions$input_identity; validate_aedar_comparison_projection(x); x
}

validate_aedar_comparison_manifest_membership <- function(manifest,territory_reference) {
  actual<-aedar_comparison_membership_rows(territory_reference)
  expected<-as.data.frame(manifest$membership,stringsAsFactors=FALSE)
  keycols<-c("comparison_context","group_id","territory_type")
  sort_rows<-function(x) {x<-unique(x[keycols]);x<-x[do.call(order,x),keycols,drop=FALSE];rownames(x)<-NULL;x}
  if(!isTRUE(all.equal(sort_rows(actual),sort_rows(expected),check.attributes=FALSE)))
    stop("AEDAR comparison manifest membership is stale relative to published territory reference",call.=FALSE)
  invisible(TRUE)
}

# ADR-0049 step 2 (#1139) : UN seul écrivain des tables de comparaison AEDAR.
# Le producteur lit ses Parquets puis appelle cette fonction ; l'adaptateur de
# forme lui fournit les mêmes lignes depuis l'Artefact de ressource (aucune
# lecture de territory_reference vivante, aucun SQL dupliqué).
ecrire_aedar_comparaison_rows <- function(con, x, groups, density_rows,
                                           littoral_rows = NULL, chunk_size = 20000L) {
  DBI::dbExecute(con,"DELETE FROM aedar_comparison_territory")
  DBI::dbExecute(con,"DELETE FROM aedar_density_class_summary")
  DBI::dbExecute(con,"DELETE FROM aedar_littoral_summary")
  DBI::dbExecute(con,"DELETE FROM aedar_comparison_group")
  lignes <- .lignes_comparaison_aedar(x, groups, density_rows, littoral_rows)
  groups <- lignes$aedar_comparison_group
  if (nrow(groups)) for (debut in seq.int(1L,nrow(groups),by=chunk_size)) {
    fin <- min(debut+chunk_size-1L,nrow(groups))
    DBI::dbWriteTable(con,"aedar_comparison_group",groups[debut:fin,,drop=FALSE],
      append=TRUE,row.names=FALSE)
  } else DBI::dbWriteTable(con,"aedar_comparison_group",groups,append=TRUE,row.names=FALSE)
  DBI::dbWriteTable(con,"aedar_density_class_summary",
    lignes$aedar_density_class_summary,append=TRUE,row.names=FALSE)
  if (nrow(lignes$aedar_littoral_summary))
    DBI::dbWriteTable(con,"aedar_littoral_summary",
      lignes$aedar_littoral_summary,append=TRUE,row.names=FALSE)
  # Aucun fait figé ici : mode, snapshot et nombre de territoires viennent du
  # contrat du producteur / de l'Artefact, pas d'un littéral du writer partagé.
  contrat <- function(champ) {
    v <- x[[champ]]
    if (is.null(v) || length(v) != 1L || is.na(v)) stop("AEDAR comparison contract is missing ", champ, call.=FALSE)
    v
  }
  mode <- as.character(contrat("publication_mode"))
  snapshot <- as.character(contrat("source_snapshot_id"))
  territoires <- contrat("territory_row_count")
  DBI::dbExecute(con,paste0("INSERT INTO aedar_comparison_publication(singleton,content_version,",
    "publication_mode,source_snapshot_id,aedar_content_version,reference_content_version,",
    "input_content_version,input_identity,group_row_count,territory_row_count,",
    "density_summary_class_count,density_summary_measure_count,density_summary_typequ_count,",
    "density_summary_row_count,littoral_summary_status_count,littoral_summary_measure_count,",
    "littoral_summary_row_count,published_at) VALUES(true,$1,$2,$3,$4,$5,$6,$7::jsonb,",
    "$8,$9,$10,$11,$12,$13,$14,$15,$16,now()) ON CONFLICT(singleton) DO UPDATE SET ",
    "content_version=EXCLUDED.content_version,publication_mode=EXCLUDED.publication_mode,",
    "source_snapshot_id=EXCLUDED.source_snapshot_id,aedar_content_version=EXCLUDED.aedar_content_version,",
    "reference_content_version=EXCLUDED.reference_content_version,input_content_version=EXCLUDED.input_content_version,",
    "input_identity=EXCLUDED.input_identity,group_row_count=EXCLUDED.group_row_count,",
    "territory_row_count=EXCLUDED.territory_row_count,",
    "density_summary_class_count=EXCLUDED.density_summary_class_count,",
    "density_summary_measure_count=EXCLUDED.density_summary_measure_count,",
    "density_summary_typequ_count=EXCLUDED.density_summary_typequ_count,",
    "density_summary_row_count=EXCLUDED.density_summary_row_count,",
    "littoral_summary_status_count=EXCLUDED.littoral_summary_status_count,",
    "littoral_summary_measure_count=EXCLUDED.littoral_summary_measure_count,",
    "littoral_summary_row_count=EXCLUDED.littoral_summary_row_count,published_at=EXCLUDED.published_at"),
    params=list(x$content_version,mode,snapshot,x$aedar_content_version,
      x$reference_content_version,x$input_content_version,as.character(x$input_identity),
      x$group_row_count,territoires,
      x$density_class_summaries$class_count,x$density_class_summaries$measure_count,
      x$density_class_summaries$typequ_count,x$density_class_summaries$row_count,
      x$littoral_summaries$status_count,x$littoral_summaries$measure_count,
      x$littoral_summaries$row_count))
  invisible(TRUE)
}

publish_aedar_comparisons <- function(x,con) {
  progress_started <- proc.time()[[3L]]
  progress <- function(stage,...) if (identical(Sys.getenv("LUSK_AEDAR_PUBLISH_PROGRESS"),"1"))
    {cat(sprintf("AEDAR_PUBLISH elapsed=%.3fs stage=%s %s\n",proc.time()[[3L]]-progress_started,
      stage,paste(...,collapse=" ")));flush.console()}
  progress("validate-canonical")
  if(!is.list(x)||is.null(x$parts)||is.null(x$manifest_path))
    stop("AEDAR comparison publication requires the bounded canonical manifest",call.=FALSE)
  validate_aedar_comparison_manifest(x,x$directory,verify_parts=FALSE)
  read_density_summaries<-function() {
    path<-file.path(x$directory,x$density_class_summaries$path)
    summaries<-as.data.frame(nanoparquet::read_parquet(path),stringsAsFactors=FALSE)
    rownames(summaries)<-NULL
    validate_aedar_density_class_summary(summaries,x$membership,x$density_class_summaries$measure_count)
    if(nrow(summaries)!=x$density_class_summaries$row_count||
       length(unique(summaries$group_id))!=x$density_class_summaries$class_count||
       !identical(aedar_density_class_summary_content_hash(summaries),x$density_class_summaries$content_sha256))
      stop("AEDAR density-class summary changed before database publication",call.=FALSE)
    summaries
  }
  density_summaries<-read_density_summaries()
  read_littoral_summaries<-function() {
    desc<-x$littoral_summaries
    if(is.null(desc)||desc$row_count<1L) return(NULL)
    path<-file.path(x$directory,desc$path)
    summaries<-as.data.frame(nanoparquet::read_parquet(path),stringsAsFactors=FALSE)
    rownames(summaries)<-NULL
    validate_aedar_littoral_summary(summaries,x$membership,desc$measure_count)
    if(nrow(summaries)!=desc$row_count||
       length(unique(summaries$group_id))!=desc$status_count||
       !identical(aedar_littoral_summary_content_hash(summaries),desc$content_sha256))
      stop("AEDAR littoral summary changed before database publication",call.=FALSE)
    summaries
  }
  littoral_summaries<-read_littoral_summaries()
  progress("begin-transaction")
  result <- DBI::dbWithTransaction(con, {
    DBI::dbExecute(con,"SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
    DBI::dbGetQuery(con,"SELECT pg_advisory_xact_lock(594, 756)")
    deps<-DBI::dbGetQuery(con,"SELECT a.content_version aedar_content_version,r.content_version reference_content_version FROM table_publication a CROSS JOIN table_publication r WHERE a.table_name='aedar_territorial_aggregate' AND r.table_name='territory_reference' FOR SHARE OF a,r")
    if(nrow(deps)!=1L||deps$aedar_content_version[[1]]!=x$aedar_content_version||deps$reference_content_version[[1]]!=x$reference_content_version)
      stop("AEDAR comparison dependencies are stale",call.=FALSE)
    reference<-DBI::dbGetQuery(con,"SELECT territory_type,territory_id,epci_id,density_class_code,littoral_code FROM territory_reference")
    if(!"littoral_code"%in%names(reference))
      stop("Published territory reference has no littoral classification; republish it before AEDAR comparisons",call.=FALSE)
    validate_aedar_comparison_manifest_membership(x,reference)
    validate_aedar_comparison_manifest(x,x$directory,verify_parts=FALSE)
      current<-DBI::dbGetQuery(con,"SELECT content_version,input_content_version,group_row_count,territory_row_count,publication_mode,density_summary_class_count,density_summary_measure_count,density_summary_typequ_count,density_summary_row_count,littoral_summary_status_count,littoral_summary_measure_count,littoral_summary_row_count FROM aedar_comparison_publication WHERE singleton")
     unchanged<-nrow(current)==1L&&identical(as.character(current$content_version[[1L]]),x$content_version)&&
         identical(as.character(current$input_content_version[[1L]]),x$input_content_version)&&
          current$group_row_count[[1L]]==x$group_row_count&&current$territory_row_count[[1L]]==0L&&current$publication_mode[[1L]]=="reference_only"&&
          current$density_summary_class_count[[1L]]==x$density_class_summaries$class_count&&
          current$density_summary_measure_count[[1L]]==x$density_class_summaries$measure_count&&
          current$density_summary_typequ_count[[1L]]==x$density_class_summaries$typequ_count&&
          current$density_summary_row_count[[1L]]==x$density_class_summaries$row_count&&
           current$littoral_summary_status_count[[1L]]==x$littoral_summaries$status_count&&
           current$littoral_summary_measure_count[[1L]]==x$littoral_summaries$measure_count&&
           current$littoral_summary_row_count[[1L]]==x$littoral_summaries$row_count
    if(unchanged) {
      validate_aedar_comparison_manifest(x,x$directory,verify_parts=TRUE)
       transaction_result <- list(changed=FALSE,content_version=x$content_version,group_row_count=x$group_row_count,
         territory_row_count=x$territory_row_count,density_summary_row_count=x$density_class_summaries$row_count)
     } else {
       progress("begin-replacement",groups=x$group_row_count,territories=x$territory_row_count,
         density_summaries=x$density_class_summaries$row_count)
      group_buffer<-list()
      for(part_index in seq_along(x$parts)) {
        part <- x$parts[[part_index]]
        groups<-as.data.frame(nanoparquet::read_parquet(file.path(x$directory,part$groups)),stringsAsFactors=FALSE)
        territories<-as.data.frame(nanoparquet::read_parquet(file.path(x$directory,part$territories)),stringsAsFactors=FALSE)
        validate_aedar_comparison_part(groups,territories,part$TYPEQU,x$membership)
        if(nrow(groups)!=part$group_rows||nrow(territories)!=part$territory_rows||
           !identical(aedar_comparison_part_content_hash(groups,territories),part$content_sha256))
          stop("AEDAR comparison partition changed before database publication",call.=FALSE)
        names(groups)[names(groups)=="TYPEQU"]<-"typequ"
        names(territories)[names(territories)=="TYPEQU"]<-"typequ"
        group_buffer[[length(group_buffer)+1L]]<-groups
        if(part_index %% 25L == 0L) progress("replacement-partitions",done=part_index,total=length(x$parts))
       }
       group_payload <- if(length(group_buffer)) do.call(rbind,group_buffer) else data.frame()
       chunk_size<-20000L
       ecrire_aedar_comparaison_rows(con, x, group_payload, read_density_summaries(),
         littoral_summaries, chunk_size=chunk_size)
       transaction_result <- list(changed=TRUE,content_version=x$content_version,group_row_count=x$group_row_count,
         territory_row_count=x$territory_row_count,density_summary_row_count=x$density_class_summaries$row_count,
         littoral_summary_row_count=x$littoral_summaries$row_count)
    }
     progress("before-transaction-commit")
     transaction_result
  })
  progress("transaction-committed")
  result
}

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

.lignes_comparaison_aedar <- function(x, groups, density_rows, littoral_rows = NULL) {
  tokens <- c(comparison_content_version=x$content_version,
    aedar_content_version=x$aedar_content_version,
    reference_content_version=x$reference_content_version,
    input_content_version=x$input_content_version)
  colonnes <- c("group_id","measure","value","status","n_typequ","n_addresses",
                "n_observed","coverage_status")
  summariser <- function(rows) {
    payload <- rows[colonnes]
    for (nom in names(tokens)) payload[[nom]] <- unname(tokens[[nom]])
    payload
  }
  summary_vide <- data.frame(group_id = character(), measure = character(),
    value = numeric(), status = character(), n_typequ = integer(),
    n_addresses = integer(), n_observed = integer(), coverage_status = character(),
    comparison_content_version = character(), aedar_content_version = character(),
    reference_content_version = character(), input_content_version = character(),
    stringsAsFactors = FALSE)
  territories <- if (is.null(x$territories)) data.frame(
    comparison_context = character(), group_id = character(), territory_type = character(),
    territory_id = character(), typequ = character(), measure = character(), value = numeric(),
    status = character(), n_addresses = integer(), n_observed = integer(),
    coverage_status = character(), rank = integer(), rank_size = integer(),
    stringsAsFactors = FALSE) else x$territories
  list(aedar_comparison_group = groups,
    aedar_comparison_territory = territories,
    aedar_density_class_summary = summariser(density_rows),
    aedar_littoral_summary = if (is.null(littoral_rows)) summary_vide else
      summariser(littoral_rows))
}

lignes_aedar_persistees <- function(artefact) {
  rows <- projeter_artefact_aedar(artefact)
  source <- rows$projection$source
  c(.lignes_aedar_agregat(rows$projection),
    .lignes_comparaison_aedar(rows$comparison, rows$comparison$groups,
      rows$comparison$density_rows, rows$comparison$littoral_rows),
    list(source_dataset = data.frame(source_id = source$source_id, name = source$name,
      stringsAsFactors = FALSE),
      source_vintage = data.frame(source_id = source$source_id, vintage_id = source$vintage,
        version = source$vintage, reference_date = as.Date(source$reference_date),
        publication_date = as.Date(source$publication_date),
        url = source$url, licence = source$licence, attribution = source$attribution,
        stringsAsFactors = FALSE)))
}

read_aedar_aggregate_projection <- function(raw_dir=file.path("data","raw"))
  {
    resource_paths<-download_aedar_sources(raw_dir)
    metadata_paths <- download_aedar_typequ_metadata(raw_dir)
    metadata <- project_aedar_typequ_metadata(metadata_paths[[1L]],metadata_paths[[2L]])
    projection<-project_aedar_aggregates(read_aedar_aggregate_inputs(download_aedar_aggregates(raw_dir)),metadata)
    address_resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
    projection$address_resource_paths<-stats::setNames(unname(resource_paths[address_resources$filename]),address_resources$mode)
    projection
  }

# UNE empreinte canonique du résumé (#1294 B). `serialize()` dépend de la
# session R, du locale et des marques d'encodage de chaînes (cf.
# pipeline/slow-tests/test-adoption-aedar-golden-rows.R) : le jeton n'était pas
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

# ADR-0049 step 2 (#1139): `reference_version` / `reference_pairs` may be
# injected by the aedar shape adapter from the artefact's bound reference. The
# adapter never reads the live territory_reference for its comparison; the
# expand-phase producer path still reads it here and stays allowlisted.
publish_aedar_aggregates <- function(projection, db, reference_version = NULL,
                                     reference_pairs = NULL, version = NULL) {
  progress_started <- proc.time()[[3L]]
  timing <- new.env(parent=emptyenv())
  timing$commit_started <- NA_real_
  progress <- function(stage,...) if (identical(Sys.getenv("LUSK_AEDAR_PUBLISH_PROGRESS"),"1")) {
    cat(sprintf("AEDAR_PUBLISH elapsed=%.3fs stage=%s %s\n",proc.time()[[3L]]-progress_started,
      stage,paste(...,collapse=" ")))
    flush.console()
  }
  progress("validate-canonical-facts")
  if (is.null(projection$typequ_metadata)) stop("AEDAR publication requires canonical TYPEQU metadata",call.=FALSE)
  projection$typequ_metadata <- validate_aedar_published_typequ_metadata(projection$typequ_metadata)
  facts <- projection$facts
  if (!is.data.frame(facts) || !nrow(facts)) stop("AEDAR publication requires a non-empty complete canonical fact snapshot",call.=FALSE)
  required_fact_columns <- unique(c("territory_type","territory_id",unlist(AEDAR_AGGREGATE_LEVEL_COLUMNS),AEDAR_AGGREGATE_MEASURES))
  if (!setequal(required_fact_columns,names(facts)) || ncol(facts)!=length(required_fact_columns))
    stop("AEDAR publication fact snapshot has unexpected or incomplete canonical columns",call.=FALSE)
  keys <- facts[c("territory_type","territory_id","TYPEQU")]
  if (anyNA(keys) || anyDuplicated(keys) || any(!keys$territory_type%in%AEDAR_AGGREGATE_LEVELS))
    stop("AEDAR publication fact snapshot has invalid or duplicate keys",call.=FALSE)
  typequ_axis <- projection$typequ_metadata$TYPEQU
  for (level in AEDAR_AGGREGATE_LEVELS) {
    level_keys <- keys[keys$territory_type==level,c("territory_id","TYPEQU"),drop=FALSE]
    if (!nrow(level_keys) || any(!level_keys$TYPEQU%in%typequ_axis))
      stop(paste("AEDAR territory × TYPEQU coverage is not dense at",level),call.=FALSE)
    by_territory <- split(level_keys$TYPEQU,level_keys$territory_id,drop=TRUE)
    if (any(!vapply(by_territory,function(axis) length(axis)==length(typequ_axis)&&setequal(axis,typequ_axis),logical(1))))
      stop(paste("AEDAR territory × TYPEQU coverage is not dense at",level),call.=FALSE)
  }
  version <- if (is.null(version)) aedar_aggregate_content_version(projection) else
    as.character(version)[[1L]]
  summary_facts <- project_aedar_territory_summary(facts,projection$source)
  summary_version <- empreinte_resume_canonique(summary_facts)
  published_columns <- c("territory_type","territory_id","typequ","typequ_label","typequ_hierarchy_label",
    "typequ_description","typequ_domain_code","typequ_domain_label","typequ_subdomain_code","typequ_subdomain_label",
    "typequ_gamme","typequ_gamme_status","typequ_source_order","identity","n_addresses","n_observed",
    "coverage_status","measures","source_id","vintage_id","source_url","licence","attribution",
    "reference_date","publication_date")
  payload_columns <- setdiff(published_columns,c("territory_type","territory_id","typequ"))
  record_fields <- paste(c("territory_type text","territory_id text","typequ text","typequ_label text",
    "typequ_hierarchy_label text","typequ_description text","typequ_domain_code text","typequ_domain_label text",
    "typequ_subdomain_code text","typequ_subdomain_label text","typequ_gamme text","typequ_gamme_status text",
    "typequ_source_order integer","identity text","n_addresses bigint","n_observed bigint","coverage_status text",
    "measures text","source_id text","vintage_id text","source_url text","licence text","attribution text",
    "reference_date date","publication_date date"),collapse=",")
  source_columns <- paste(published_columns,collapse=",")
  update_assignments <- paste0(payload_columns,"=EXCLUDED.",payload_columns)
  # Preserve unchanged JSONB datums during metadata-only reconciliation to avoid rewriting TOAST values.
  json_columns <- c("identity","measures")
  json_assignment_indices <- match(json_columns,payload_columns)
  update_assignments[json_assignment_indices] <- paste0(json_columns,
    "=CASE WHEN stored.",json_columns," IS DISTINCT FROM EXCLUDED.",json_columns,
    " THEN EXCLUDED.",json_columns," ELSE stored.",json_columns," END")
  update_columns <- paste(update_assignments,collapse=",")
  stored_row <- paste(paste0("stored.",payload_columns),collapse=",")
  incoming_row <- paste(paste0("EXCLUDED.",payload_columns),collapse=",")
  incoming_columns <- published_columns
  incoming_columns[match(c("identity","measures"),incoming_columns)] <- c("identity::jsonb AS identity","measures::jsonb AS measures")
  incoming_select <- paste(incoming_columns,collapse=",")
  upsert_sql <- paste0("WITH incoming AS MATERIALIZED (SELECT ",incoming_select,
    " FROM jsonb_to_recordset($1::jsonb) AS batch(",record_fields,")) ",
    "INSERT INTO aedar_territorial_aggregate AS stored(",source_columns,") ",
    "SELECT ",source_columns," FROM incoming ",
    "ON CONFLICT(territory_type,territory_id,typequ) DO UPDATE SET ",update_columns,
    " WHERE ROW(",stored_row,") IS DISTINCT FROM ROW(",incoming_row,")")
  delete_sql <- paste0("WITH expected AS MATERIALIZED (SELECT territory_type,territory_id,typequ ",
    "FROM jsonb_to_recordset($1::jsonb) AS expected_keys(territory_type text,territory_id text,typequ text)) ",
    "DELETE FROM aedar_territorial_aggregate AS stored WHERE NOT EXISTS (SELECT 1 FROM expected ",
    "WHERE expected.territory_type=stored.territory_type AND expected.territory_id=stored.territory_id ",
    "AND expected.typequ=stored.typequ)")
  result <- publication_transaction(db, {
    progress("begin-transaction")
    injecte <- !is.null(reference_version)
    if (!injecte) DBI::dbExecute(db,"SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
    reference <- if (!injecte) DBI::dbGetQuery(db,"SELECT content_version FROM table_publication WHERE table_name='territory_reference'") else
      data.frame(content_version=as.character(reference_version)[[1L]],stringsAsFactors=FALSE)
    if (nrow(reference)!=1L) stop("AEDAR publication requires published territory reference",call.=FALSE)
    ref_version <- reference$content_version[[1L]]
    if (!injecte) {
      paires <- DBI::dbGetQuery(db,"SELECT territory_type,territory_id FROM territory_reference")
      validate_aedar_territory_reference(facts,paires)
    } else if (!is.null(reference_pairs)) {
      validate_aedar_territory_reference(facts,reference_pairs)
    }
    existing <- DBI::dbGetQuery(db,"SELECT content_version,reference_content_version FROM table_publication WHERE table_name='aedar_territorial_aggregate'")
    unchanged <- nrow(existing) && identical(existing$content_version[[1L]],version) && identical(existing$reference_content_version[[1L]],ref_version)
    if (!unchanged) {
      chunk_size <- 2000L
      attempted_rows <- 0L
      affected_rows <- 0L
      batch_number <- 0L
      progress("begin-fact-upsert",rows=nrow(facts),chunk_size=chunk_size)
      for (level in AEDAR_AGGREGATE_LEVELS) {
        level_indices <- which(facts$territory_type==level)
        identity_columns <- setdiff(AEDAR_AGGREGATE_LEVEL_COLUMNS[[level]],
          c("TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status"))
        for (start in seq.int(1L,length(level_indices),by=chunk_size)) {
          selected <- level_indices[start:min(start+chunk_size-1L,length(level_indices))]
          x <- facts[selected,,drop=FALSE]
          typequ_metadata <- projection$typequ_metadata[match(x$TYPEQU,projection$typequ_metadata$TYPEQU),,drop=FALSE]
          rows <- .lignes_aedar_agregat(list(facts=x,
            typequ_metadata=projection$typequ_metadata,source=projection$source),
            summary=FALSE)$aedar_territorial_aggregate
          batch_json <- as.character(jsonlite::toJSON(rows,dataframe="rows",auto_unbox=TRUE,na="null",digits=17))
          affected <- DBI::dbExecute(db,upsert_sql,params=list(batch_json))
          attempted_rows <- attempted_rows+nrow(rows)
          affected_rows <- affected_rows+as.integer(affected)
          batch_number <- batch_number+1L
          progress("fact-upsert-batch",level=level,batch=batch_number,attempted=nrow(rows),affected=affected,
            attempted_total=attempted_rows,affected_total=affected_rows)
        }
      }
      expected_keys <- facts[c("territory_type","territory_id","TYPEQU")]
      names(expected_keys)[[3L]] <- "typequ"
      expected_json <- as.character(jsonlite::toJSON(expected_keys,dataframe="rows",auto_unbox=TRUE,na="null"))
      delete_started <- proc.time()[[3L]]
      progress("obsolete-key-delete-start",expected_keys=nrow(expected_keys))
      deleted_rows <- DBI::dbExecute(db,delete_sql,params=list(expected_json))
      progress("obsolete-key-delete-complete",deleted=deleted_rows,elapsed=sprintf("%.3fs",proc.time()[[3L]]-delete_started))
      progress("fact-reconciliation-complete",attempted=attempted_rows,affected=affected_rows,deleted=deleted_rows)
      .ecrire_sources_serveur(db,
        data.frame(source_id=projection$source$source_id,name=projection$source$name,
          stringsAsFactors=FALSE), vintages=NULL, conflict="update")
      .ecrire_sources_serveur(db, datasets=NULL,
        data.frame(source_id=projection$source$source_id,vintage_id=projection$source$vintage,
          version=projection$source$vintage,
          reference_date=as.Date(projection$source$reference_date),
          publication_date=as.Date(projection$source$publication_date),
          stringsAsFactors=FALSE), conflict="nothing")
      stored_source <- DBI::dbGetQuery(db,"SELECT version,reference_date,publication_date FROM source_vintage WHERE source_id=$1 AND vintage_id=$2",params=list(projection$source$source_id,projection$source$vintage))
      if (nrow(stored_source)!=1L || stored_source$version[[1L]]!=projection$source$vintage ||
          !identical(as.character(stored_source$reference_date[[1L]]),projection$source$reference_date) ||
         !identical(as.character(stored_source$publication_date[[1L]]),projection$source$publication_date))
        stop("AEDAR source vintage conflicts with stored provenance",call.=FALSE)
      progress("before-publication-marker",rows=nrow(facts),reference=ref_version)
      DBI::dbExecute(db,"INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version,published_at) VALUES('aedar_territorial_aggregate',$1,$2,$3,now()) ON CONFLICT(table_name) DO UPDATE SET content_version=EXCLUDED.content_version,row_count=EXCLUDED.row_count,reference_content_version=EXCLUDED.reference_content_version,published_at=EXCLUDED.published_at",params=list(version,nrow(facts),ref_version))
    } else {
      progress("unchanged-publication",rows=nrow(facts),content_version=version,reference=ref_version)
    }
    summary_existing <- DBI::dbGetQuery(db,"SELECT content_version,reference_content_version,aedar_source_content_version FROM table_publication WHERE table_name='aedar_territory_summary'")
    summary_unchanged <- nrow(summary_existing)==1L && nrow(existing)==1L &&
      identical(summary_existing$content_version[[1L]],summary_version) &&
      identical(summary_existing$reference_content_version[[1L]],ref_version) &&
      identical(summary_existing$aedar_source_content_version[[1L]],version) &&
      identical(existing$content_version[[1L]],version)
    if (!summary_unchanged) {
      payload <- .lignes_aedar_agregat(projection)$aedar_territory_summary
      json <- as.character(jsonlite::toJSON(payload,dataframe="rows",auto_unbox=TRUE,na="null",digits=17))
      DBI::dbExecute(db,"DELETE FROM aedar_territory_summary")
      DBI::dbExecute(db,"INSERT INTO aedar_territory_summary(territory_type,territory_id,measure,value,status,n_typequ,n_addresses,n_observed,coverage_status,source_id,vintage_id,source_url,licence,attribution,reference_date,publication_date) SELECT territory_type,territory_id,measure,value,status,n_typequ,n_addresses,n_observed,coverage_status,source_id,vintage_id,source_url,licence,attribution,reference_date,publication_date FROM jsonb_to_recordset($1::jsonb) AS x(territory_type text,territory_id text,measure text,value double precision,status text,n_typequ integer,n_addresses bigint,n_observed bigint,coverage_status text,source_id text,vintage_id text,source_url text,licence text,attribution text,reference_date date,publication_date date)",params=list(json))
      DBI::dbExecute(db,"INSERT INTO table_publication(table_name,content_version,row_count,reference_content_version,aedar_source_content_version,published_at) VALUES('aedar_territory_summary',$1,$2,$3,$4,now()) ON CONFLICT(table_name) DO UPDATE SET content_version=EXCLUDED.content_version,row_count=EXCLUDED.row_count,reference_content_version=EXCLUDED.reference_content_version,aedar_source_content_version=EXCLUDED.aedar_source_content_version,published_at=EXCLUDED.published_at",params=list(summary_version,nrow(summary_facts),ref_version,version))
    }
    timing$commit_started <- proc.time()[[3L]]
    progress("before-transaction-commit")
    list(changed=!unchanged,content_version=version,row_count=nrow(facts),summary_changed=!summary_unchanged,summary_content_version=summary_version,summary_row_count=nrow(summary_facts))
  })
  progress("transaction-committed",commit_elapsed=sprintf("%.3fs",proc.time()[[3L]]-timing$commit_started))
  result
}
