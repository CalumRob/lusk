# Historical AEDAR density/littoral pool builders, kept ONLY as the reference
# for the preset-builder equivalence tests. They are not part of the package.

# Build the density-class aggregate directly from the address-grain sources.
build_aedar_density_aggregate <- function(mode_paths,origins_path,crosswalk,
    density_reference_identity,density_reference_sha256,density_reference_vintage,
    output_path,verify_hashes=TRUE) {
  if(!is.character(mode_paths)||is.null(names(mode_paths))||
     !setequal(names(mode_paths),AEDAR_ADDRESS_SOURCE_MODES)||anyDuplicated(names(mode_paths)))
    stop("All six registered AEDAR address-mode resources are required",call.=FALSE)
  mode_paths<-mode_paths[AEDAR_ADDRESS_SOURCE_MODES]
  if(length(density_reference_identity)!=1L||is.na(density_reference_identity)||!nzchar(density_reference_identity)||
     length(density_reference_sha256)!=1L||is.na(density_reference_sha256)||!grepl("^[0-9a-fA-F]{64}$",density_reference_sha256)||
     length(density_reference_vintage)!=1L||is.na(density_reference_vintage)||!nzchar(density_reference_vintage))
    stop("AEDAR density aggregate requires the pinned local density-reference identity",call.=FALSE)
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE))%in%
     tolower(normalizePath(c(unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR density output must not overwrite an address input",call.=FALSE)
  required_crosswalk<-c("code_insee","density_class_code","density_class_label")
  if(!is.data.frame(crosswalk)||!all(required_crosswalk%in%names(crosswalk)))
    stop("Invalid commune-to-density-class reference crosswalk",call.=FALSE)
  crosswalk<-as.data.frame(crosswalk[required_crosswalk],stringsAsFactors=FALSE)
  for(column in required_crosswalk) crosswalk[[column]]<-as.character(crosswalk[[column]])
  if(!nrow(crosswalk)||anyNA(crosswalk)||any(!nzchar(as.matrix(crosswalk)))||
     anyDuplicated(crosswalk$code_insee))
    stop("Commune-to-density-class crosswalk must be complete and unique",call.=FALSE)
  labels_by_class<-split(crosswalk$density_class_label,crosswalk$density_class_code)
  if(any(vapply(labels_by_class,function(x) length(unique(x))!=1L,logical(1))))
    stop("Density class codes must each have one authoritative label",call.=FALSE)
  resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE)) %in%
      tolower(normalizePath(c(file.path(dirname(output_path),AEDAR_AGGREGATE_RESOURCES$filename),unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR density output cannot overwrite a registered input aggregate or address source",call.=FALSE)
  for(i in seq_along(mode_paths)) {
    if(!file.exists(mode_paths[[i]])) stop(paste("Registered AEDAR address source is missing:",names(mode_paths)[[i]]),call.=FALSE)
    if(verify_hashes) verify_aedar_source_hash(mode_paths[[i]],resources$sha1[match(names(mode_paths)[[i]],resources$mode)])
  }
  if(!file.exists(origins_path)) stop("Configured AEDAR address-origin spine is missing",call.=FALSE)
  if(!requireNamespace("arrow",quietly=TRUE)) stop("arrow is required for AEDAR density aggregation",call.=FALSE)
  spine<-as.data.frame(arrow::read_parquet(origins_path, col_select=c("address_id","code_insee")),stringsAsFactors=FALSE)
  spine$address_id<-as.character(spine$address_id); spine$code_insee<-as.character(spine$code_insee)
  if(!nrow(spine)||anyNA(spine)||any(!nzchar(spine$address_id))||any(!nzchar(spine$code_insee))||anyDuplicated(spine[c("code_insee","address_id")]))
    stop("AEDAR address-origin spine violates its complete unique identity contract",call.=FALSE)
  if(any(!spine$code_insee%in%crosswalk$code_insee)) stop("Address-origin commune is absent from density crosswalk",call.=FALSE)
  denoms<-as.data.frame(dplyr::count(dplyr::inner_join(spine,crosswalk,by="code_insee"),density_class_code,density_class_label,name="n_addresses"))
  axis<-read_aedar_typequ_registry()[c("TYPEQU","LIB_TYPEQU")]
  classes<-unique(crosswalk[c("density_class_code","density_class_label")])
  out<-merge(classes,axis,by=NULL,sort=FALSE)
  out<-merge(out,denoms,by=c("density_class_code","density_class_label"),all.x=TRUE,sort=FALSE)
  out$n_addresses[is.na(out$n_addresses)]<-0L
  out$territory_type<-"density_class"; out$territory_id<-out$density_class_code
  out$n_observed<-0L; out$coverage_status<-ifelse(out$n_addresses>0,"covered","uncovered_no_address_origins")
  probs<-seq(.1,.9,.1); suffixes<-c("share","min","max",paste0("decile",1:9),"mean")
  input_hashes<-c(stats::setNames(vapply(mode_paths,sha256_aedar_file,character(1)),paste0("mode:",names(mode_paths))),
    address_origins=sha256_aedar_file(origins_path),density_reference=tolower(density_reference_sha256))
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  input_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    dataset<-arrow::open_dataset(mode_paths[[mode]],format="parquet")
    cols<-AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]]
    for(source_column in cols) {
      stem<-sub("_p1$","",source_column)
      metric<-sub(paste0("_",mode,"$"),"",stem)
      measure_stem<-paste0(metric,"_",mode)
      value_hist<-dataset |>
        dplyr::select(code_insee,cle_interop_adr,TYPEQU,value=dplyr::all_of(source_column)) |>
        dplyr::filter(!is.na(.data$value)) |>
        dplyr::left_join(dplyr::select(crosswalk,code_insee,density_class_code),by="code_insee") |>
        dplyr::group_by(density_class_code,TYPEQU,value) |>
        dplyr::summarise(n=dplyr::n(),.groups="drop") |>
        dplyr::collect()
      if(anyNA(value_hist$density_class_code)||any(!value_hist$TYPEQU%in%axis$TYPEQU)) stop("Address mode contains unknown density or TYPEQU keys",call.=FALSE)
      for(key in unique(paste(value_hist$density_class_code,value_hist$TYPEQU,sep="\r"))) {
        hit<-which(paste(value_hist$density_class_code,value_hist$TYPEQU,sep="\r")==key)
        row<-match(key,paste(out$density_class_code,out$TYPEQU,sep="\r")); hist<-value_hist[hit,,drop=FALSE]
        n<-out$n_addresses[[row]]; vals<-as.numeric(hist$value); weights<-as.numeric(hist$n)
        if(!n) stats<-rep(NA_real_,13L) else {
          zeros<-n-sum(weights); allv<-c(0,vals); allw<-c(zeros,weights); ord<-order(allv); allv<-allv[ord]; cumulative<-cumsum(allw[ord])
          at<-function(rank) allv[which(cumulative>=rank)[[1L]]]
          quant<-vapply(probs,function(p) {h<-1+(n-1)*p; lo<-floor(h); f<-h-lo; a<-at(lo); if(!f||lo==n)a else a+f*(at(lo+1)-a)},numeric(1))
          stats<-c(if(mode=="transit_gain")sum(weights[vals!=0])/n else sum(weights[vals>0])/n,
            if(zeros>0)0 else min(vals),if(zeros>0)max(c(0,vals)) else max(vals),quant,sum(vals*weights)/n)
        }
        out[row,paste0(measure_stem,"_",suffixes)]<-as.list(stats)
      }
    }
  }
  # Union observed source keys one TYPEQU at a time. The large car source has
  # hundreds of millions of address/TYPEQU rows; materializing its full key
  # table through a partition writer is not bounded on Windows Arrow.
  source_modes<-setdiff(AEDAR_ADDRESS_SOURCE_MODES,"transit_gain")
  observed_paths<-unname(mode_paths[source_modes])
  observed_dataset<-arrow::open_dataset(observed_paths,format="parquet")
  spine_arrow<-arrow::arrow_table(data.frame(code_insee=spine$code_insee,
    cle_interop_adr=spine$address_id,.__origin=TRUE,stringsAsFactors=FALSE))
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    dataset<-arrow::open_dataset(mode_paths[[mode]],format="parquet")
    types<-dataset |> dplyr::select(TYPEQU) |> dplyr::distinct() |> dplyr::collect()
    if(anyNA(types$TYPEQU)||any(!as.character(types$TYPEQU)%in%axis$TYPEQU))
      stop(paste("AEDAR source mode has TYPEQU outside the pinned registry:",mode),call.=FALSE)
    duplicates<-dataset |> dplyr::group_by(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::summarise(n=dplyr::n(),.groups="drop") |> dplyr::filter(.data$n>1L) |>
      dplyr::summarise(n=dplyr::n(),.groups="drop") |> dplyr::collect()
    if(nrow(duplicates)&&duplicates$n[[1L]]>0L) stop(paste("AEDAR source mode has duplicate address/TYPEQU keys:",mode),call.=FALSE)
  }
  typequ_batches<-split(axis$TYPEQU,ceiling(seq_along(axis$TYPEQU)/10L))
  for(batch_index in seq_along(typequ_batches)) {
    typequ_batch<-typequ_batches[[batch_index]]
    observed<-observed_dataset |>
      dplyr::select(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::filter(.data$TYPEQU%in%typequ_batch) |>
      dplyr::distinct(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::left_join(spine_arrow,by=c("code_insee","cle_interop_adr")) |>
      dplyr::left_join(dplyr::select(crosswalk,code_insee,density_class_code),by="code_insee") |>
      dplyr::group_by(density_class_code,TYPEQU) |>
      dplyr::summarise(n_observed=dplyr::n(),n_invalid=sum(is.na(.data$.__origin)),.groups="drop") |>
      dplyr::collect()
    if(any(observed$n_invalid>0L)||anyNA(observed$density_class_code))
      stop("AEDAR observed address/TYPEQU union contains keys outside the address-origin spine or density crosswalk",call.=FALSE)
    for(j in seq_len(nrow(observed))) {
      r<-match(paste(observed$density_class_code[j],observed$TYPEQU[j],sep="\r"),paste(out$density_class_code,out$TYPEQU,sep="\r"))
      if(!is.na(r)) out$n_observed[r]<-observed$n_observed[j]
    }
    cat("[aedar-density] observed TYPEQU batch",batch_index,"/",length(typequ_batches),"complete\n")
  }
  for(m in AEDAR_AGGREGATE_MEASURES) {
    if(!m%in%names(out)) out[[m]]<-NA_real_
    covered_missing<-out$coverage_status=="covered" & is.na(out[[m]])
    out[[m]][covered_missing]<-0
  }
  out$source_snapshot_id<-AEDAR_AGGREGATE_VINTAGE; out$density_reference_identity<-density_reference_identity
  out$density_reference_sha256<-tolower(density_reference_sha256); out$density_reference_vintage<-density_reference_vintage
  out$input_content_version<-input_version; out$input_identity<-input_identity
  out<-out[c("territory_type","territory_id","density_class_code","density_class_label","TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",AEDAR_AGGREGATE_MEASURES,"source_snapshot_id","density_reference_identity","density_reference_sha256","density_reference_vintage","input_content_version","input_identity")]
  out$content_version<-paste(as.character(openssl::sha256(serialize(out,NULL))),collapse="")
  dir.create(dirname(output_path),recursive=TRUE,showWarnings=FALSE)
  tmp<-paste0(output_path,".part"); on.exit(unlink(tmp),add=TRUE)
  arrow::write_parquet(out,tmp); check<-as.data.frame(arrow::read_parquet(tmp),stringsAsFactors=FALSE)
  if(nrow(check)!=nrow(classes)*nrow(axis)||!all(AEDAR_AGGREGATE_MEASURES%in%names(check))||
     anyDuplicated(check[c("density_class_code","TYPEQU")])||
     any(vapply(split(check$TYPEQU,check$density_class_code),function(x)!setequal(x,axis$TYPEQU),logical(1))))
    stop("Generated AEDAR density artifact failed complete-schema validation",call.=FALSE)
  if(!file.rename(tmp,output_path)) stop("Could not atomically install AEDAR density artifact",call.=FALSE)
  out
}

build_aedar_littoral_aggregate <- function(mode_paths,origins_path,crosswalk,
    littoral_reference_identity,littoral_reference_sha256,littoral_reference_vintage,
    output_path,verify_hashes=TRUE) {
  if(!is.character(mode_paths)||is.null(names(mode_paths))||
     !setequal(names(mode_paths),AEDAR_ADDRESS_SOURCE_MODES)||anyDuplicated(names(mode_paths)))
    stop("All six registered AEDAR address-mode resources are required",call.=FALSE)
  mode_paths<-mode_paths[AEDAR_ADDRESS_SOURCE_MODES]
  if(length(littoral_reference_identity)!=1L||is.na(littoral_reference_identity)||!nzchar(littoral_reference_identity)||
     length(littoral_reference_sha256)!=1L||is.na(littoral_reference_sha256)||!grepl("^[0-9a-fA-F]{64}$",littoral_reference_sha256)||
     length(littoral_reference_vintage)!=1L||is.na(littoral_reference_vintage)||!nzchar(littoral_reference_vintage))
    stop("AEDAR littoral aggregate requires the pinned classification identity",call.=FALSE)
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE))%in%
     tolower(normalizePath(c(unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR littoral output must not overwrite an address input",call.=FALSE)
  required_crosswalk<-c("code_insee","littoral_code","littoral_label")
  if(!is.data.frame(crosswalk)||!all(required_crosswalk%in%names(crosswalk)))
    stop("Invalid commune-to-littoral reference crosswalk",call.=FALSE)
  crosswalk<-as.data.frame(crosswalk[required_crosswalk],stringsAsFactors=FALSE)
  for(column in required_crosswalk) crosswalk[[column]]<-as.character(crosswalk[[column]])
  if(!nrow(crosswalk)||anyNA(crosswalk)||any(!nzchar(as.matrix(crosswalk)))||
     anyDuplicated(crosswalk$code_insee)||any(!crosswalk$littoral_code%in%CLASSES_LITTORAL_DOMAINE))
    stop("Commune-to-littoral crosswalk must be complete, unique and in C/NC",call.=FALSE)
  labels_by_group<-split(crosswalk$littoral_label,crosswalk$littoral_code)
  if(any(vapply(labels_by_group,function(x) length(unique(x))!=1L,logical(1))))
    stop("Littoral codes must each have one authoritative label",call.=FALSE)
  resources<-AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind=="address",,drop=FALSE]
  if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE)) %in%
     tolower(normalizePath(c(file.path(dirname(output_path),AEDAR_AGGREGATE_RESOURCES$filename),unname(mode_paths),origins_path),winslash="/",mustWork=FALSE)))
    stop("AEDAR littoral output cannot overwrite a registered input aggregate or address source",call.=FALSE)
  for(i in seq_along(mode_paths)) {
    if(!file.exists(mode_paths[[i]])) stop(paste("Registered AEDAR address source is missing:",names(mode_paths)[[i]]),call.=FALSE)
    if(verify_hashes) verify_aedar_source_hash(mode_paths[[i]],resources$sha1[match(names(mode_paths)[[i]],resources$mode)])
  }
  if(!file.exists(origins_path)) stop("Configured AEDAR address-origin spine is missing",call.=FALSE)
  if(!requireNamespace("arrow",quietly=TRUE)) stop("arrow is required for AEDAR littoral aggregation",call.=FALSE)
  spine<-as.data.frame(arrow::read_parquet(origins_path, col_select=c("address_id","code_insee")),stringsAsFactors=FALSE)
  spine$address_id<-as.character(spine$address_id); spine$code_insee<-as.character(spine$code_insee)
  if(!nrow(spine)||anyNA(spine)||any(!nzchar(spine$address_id))||any(!nzchar(spine$code_insee))||anyDuplicated(spine[c("code_insee","address_id")]))
    stop("AEDAR address-origin spine violates its complete unique identity contract",call.=FALSE)
  if(any(!spine$code_insee%in%crosswalk$code_insee)) stop("Address-origin commune is absent from littoral crosswalk",call.=FALSE)
  denoms<-as.data.frame(dplyr::count(dplyr::inner_join(spine,crosswalk,by="code_insee"),littoral_code,littoral_label,name="n_addresses"))
  axis<-read_aedar_typequ_registry()[c("TYPEQU","LIB_TYPEQU")]
  groups<-unique(crosswalk[c("littoral_code","littoral_label")])
  out<-merge(groups,axis,by=NULL,sort=FALSE)
  out<-merge(out,denoms,by=c("littoral_code","littoral_label"),all.x=TRUE,sort=FALSE)
  out$n_addresses[is.na(out$n_addresses)]<-0L
  out$territory_type<-"littoral"; out$territory_id<-out$littoral_code
  out$n_observed<-0L; out$coverage_status<-ifelse(out$n_addresses>0,"covered","uncovered_no_address_origins")
  probs<-seq(.1,.9,.1); suffixes<-c("share","min","max",paste0("decile",1:9),"mean")
  input_hashes<-c(stats::setNames(vapply(mode_paths,sha256_aedar_file,character(1)),paste0("mode:",names(mode_paths))),
    address_origins=sha256_aedar_file(origins_path),littoral_reference=tolower(littoral_reference_sha256))
  input_identity<-as.character(jsonlite::toJSON(as.list(input_hashes),auto_unbox=TRUE))
  input_version<-paste(as.character(openssl::sha256(charToRaw(input_identity))),collapse="")
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    dataset<-arrow::open_dataset(mode_paths[[mode]],format="parquet")
    cols<-AEDAR_ADDRESS_SOURCE_COLUMNS[[mode]]
    for(source_column in cols) {
      stem<-sub("_p1$","",source_column)
      metric<-sub(paste0("_",mode,"$"),"",stem)
      measure_stem<-paste0(metric,"_",mode)
      value_hist<-dataset |>
        dplyr::select(code_insee,cle_interop_adr,TYPEQU,value=dplyr::all_of(source_column)) |>
        dplyr::filter(!is.na(.data$value)) |>
        dplyr::left_join(dplyr::select(crosswalk,code_insee,littoral_code),by="code_insee") |>
        dplyr::group_by(littoral_code,TYPEQU,value) |>
        dplyr::summarise(n=dplyr::n(),.groups="drop") |>
        dplyr::collect()
      if(anyNA(value_hist$littoral_code)||any(!value_hist$TYPEQU%in%axis$TYPEQU)) stop("Address mode contains unknown littoral or TYPEQU keys",call.=FALSE)
      for(key in unique(paste(value_hist$littoral_code,value_hist$TYPEQU,sep="\r"))) {
        hit<-which(paste(value_hist$littoral_code,value_hist$TYPEQU,sep="\r")==key)
        row<-match(key,paste(out$littoral_code,out$TYPEQU,sep="\r")); hist<-value_hist[hit,,drop=FALSE]
        n<-out$n_addresses[[row]]; vals<-as.numeric(hist$value); weights<-as.numeric(hist$n)
        if(!n) stats<-rep(NA_real_,13L) else {
          zeros<-n-sum(weights); allv<-c(0,vals); allw<-c(zeros,weights); ord<-order(allv); allv<-allv[ord]; cumulative<-cumsum(allw[ord])
          at<-function(rank) allv[which(cumulative>=rank)[[1L]]]
          quant<-vapply(probs,function(p) {h<-1+(n-1)*p; lo<-floor(h); f<-h-lo; a<-at(lo); if(!f||lo==n)a else a+f*(at(lo+1)-a)},numeric(1))
          stats<-c(if(mode=="transit_gain")sum(weights[vals!=0])/n else sum(weights[vals>0])/n,
            if(zeros>0)0 else min(vals),if(zeros>0)max(c(0,vals)) else max(vals),quant,sum(vals*weights)/n)
        }
        out[row,paste0(measure_stem,"_",suffixes)]<-as.list(stats)
      }
    }
  }
  source_modes<-setdiff(AEDAR_ADDRESS_SOURCE_MODES,"transit_gain")
  observed_dataset<-arrow::open_dataset(unname(mode_paths[source_modes]),format="parquet")
  spine_arrow<-arrow::arrow_table(data.frame(code_insee=spine$code_insee,
    cle_interop_adr=spine$address_id,.__origin=TRUE,stringsAsFactors=FALSE))
  for(mode in AEDAR_ADDRESS_SOURCE_MODES) {
    dataset<-arrow::open_dataset(mode_paths[[mode]],format="parquet")
    types<-dataset |> dplyr::select(TYPEQU) |> dplyr::distinct() |> dplyr::collect()
    if(anyNA(types$TYPEQU)||any(!as.character(types$TYPEQU)%in%axis$TYPEQU))
      stop(paste("AEDAR source mode has TYPEQU outside the pinned registry:",mode),call.=FALSE)
    duplicates<-dataset |> dplyr::group_by(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::summarise(n=dplyr::n(),.groups="drop") |> dplyr::filter(.data$n>1L) |>
      dplyr::summarise(n=dplyr::n(),.groups="drop") |> dplyr::collect()
    if(nrow(duplicates)&&duplicates$n[[1L]]>0L) stop(paste("AEDAR source mode has duplicate address/TYPEQU keys:",mode),call.=FALSE)
  }
  typequ_batches<-split(axis$TYPEQU,ceiling(seq_along(axis$TYPEQU)/10L))
  for(batch_index in seq_along(typequ_batches)) {
    typequ_batch<-typequ_batches[[batch_index]]
    observed<-observed_dataset |>
      dplyr::select(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::filter(.data$TYPEQU%in%typequ_batch) |>
      dplyr::distinct(code_insee,cle_interop_adr,TYPEQU) |>
      dplyr::left_join(spine_arrow,by=c("code_insee","cle_interop_adr")) |>
      dplyr::left_join(dplyr::select(crosswalk,code_insee,littoral_code),by="code_insee") |>
      dplyr::group_by(littoral_code,TYPEQU) |>
      dplyr::summarise(n_observed=dplyr::n(),n_invalid=sum(is.na(.data$.__origin)),.groups="drop") |>
      dplyr::collect()
    if(any(observed$n_invalid>0L)||anyNA(observed$littoral_code))
      stop("AEDAR observed address/TYPEQU union contains keys outside the address-origin spine or littoral crosswalk",call.=FALSE)
    for(j in seq_len(nrow(observed))) {
      r<-match(paste(observed$littoral_code[j],observed$TYPEQU[j],sep="\r"),paste(out$littoral_code,out$TYPEQU,sep="\r"))
      if(!is.na(r)) out$n_observed[r]<-observed$n_observed[j]
    }
  }
  for(m in AEDAR_AGGREGATE_MEASURES) {
    if(!m%in%names(out)) out[[m]]<-NA_real_
    covered_missing<-out$coverage_status=="covered" & is.na(out[[m]])
    out[[m]][covered_missing]<-0
  }
  out$source_snapshot_id<-AEDAR_AGGREGATE_VINTAGE; out$littoral_reference_identity<-littoral_reference_identity
  out$littoral_reference_sha256<-tolower(littoral_reference_sha256); out$littoral_reference_vintage<-littoral_reference_vintage
  out$input_content_version<-input_version; out$input_identity<-input_identity
  out<-out[c("territory_type","territory_id","littoral_code","littoral_label","TYPEQU","LIB_TYPEQU","n_addresses","n_observed","coverage_status",AEDAR_AGGREGATE_MEASURES,"source_snapshot_id","littoral_reference_identity","littoral_reference_sha256","littoral_reference_vintage","input_content_version","input_identity")]
  out$content_version<-paste(as.character(openssl::sha256(serialize(out,NULL))),collapse="")
  dir.create(dirname(output_path),recursive=TRUE,showWarnings=FALSE)
  tmp<-paste0(output_path,".part"); on.exit(unlink(tmp),add=TRUE)
  arrow::write_parquet(out,tmp); check<-as.data.frame(arrow::read_parquet(tmp),stringsAsFactors=FALSE)
  if(nrow(check)!=nrow(groups)*nrow(axis)||!all(AEDAR_AGGREGATE_MEASURES%in%names(check))||
     anyDuplicated(check[c("littoral_code","TYPEQU")])||
     any(vapply(split(check$TYPEQU,check$littoral_code),function(x)!setequal(x,axis$TYPEQU),logical(1))))
    stop("Generated AEDAR littoral artifact failed complete-schema validation",call.=FALSE)
  if(!file.rename(tmp,output_path)) stop("Could not atomically install AEDAR littoral artifact",call.=FALSE)
  out
}
