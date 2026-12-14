# sources_consoenaf -------------------------------------------------------------
# Le fragment de source CONSOENAF (issue #1424 S7 : ex-manifest_milieux.R,
# éclaté par famille de source) — la ligne `consoenaf`, déclarée une seule
# fois pour le registre des sources (sources_registre.R). Le fichier ne fait
# que DÉCLARER la source ; la lecture/nettoyage CONSOENAF vit pour l'instant
# dans theme_milieux.R (tranche P5 la rapproche de ce module).
#
# MANIFEST_CONSOENAF ----------------------------------------------------
# Le fragment CONSOENAF : la ressource CSV « conso_com.csv » du jeu data.gouv
# (id 6a01b9280dd2d45907e5fc61, ressource b258feec-f8ff-4e0a-93b3-baf1fe46ef66),
# mise en ligne le 24/07/2026 — les indicateurs communaux de consommation
# d'ENAF (Fichiers Fonciers retraités), une ligne par commune, la période du
# 1er janvier 2011 au 1er janvier 2025. La référence est la fin de la fenêtre
# (2025-01-01) ; la publication est la mise en ligne du fichier après le
# RECALCUL des ratios (2026-07-24 — la description du jeu annonce : « les
# ratios artpop1622, mepart1622, menhab1622, naf16art22, art16hab22 et
# équivalents ont été recalculés le 24/07/2026 suite à une anomalie dans le
# traitement. Cela ne change rien aux valeurs de consommation diffusées par
# ailleurs »). L'ANOMALIE D'UNITÉ est documentée ici, jamais silencieusement
# ignorée : le dictionnaire Cerema labellise les champs de consommation « en
# hectares », mais le fichier distribue des m² (vérifié via la cohérence
# interne d'artcom1125 pour Rennes, docs/research/zan-rennes.md) — le reshape
# du thème convertit m² -> ha explicitement (÷ 10 000) et la conversion est
# testée (test-theme-milieux-reshape.R).
MANIFEST_CONSOENAF <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference,
  ~date_publication, ~licence, ~note, ~mode, ~type,
  "consoenaf",
  "Cerema — Consommation d'espaces naturels, agricoles et forestiers (CONSOENAF) 2011-2025 : indicateurs communaux (Fichiers Fonciers)",
  "https://static.data.gouv.fr/resources/consommation-despaces-naturels-agricoles-et-forestiers-du-1er-janvier-2011-au-1er-janvier-2025/20260724-142909/conso-com.csv",
  "conso-com.csv",
  "2025", "2025-01-01", "2026-07-24", "lov2",
  paste0(
    "La consommation d'espaces naturels, agricoles et forestiers (ENAF), ",
    "mesurée par le Cerema depuis les Fichiers Fonciers pour le Portail de ",
    "l'artificialisation (jeu data.gouv.fr 6a01b9280dd2d45907e5fc61, Licence ",
    "Ouverte 2.0, mise à jour ANNUELLE, COG 2025) : une ligne par commune, la ",
    "période du 1er janvier 2011 au 1er janvier 2025. La ressource est le CSV ",
    "« conso_com.csv » (b258feec-f8ff-4e0a-93b3-baf1fe46ef66, ~31 Mo, 172 ",
    "colonnes — jamais le classeur, jamais les gpkg géométriques conso_com_*.gpkg). ",
    "RECALCUL du 24/07/2026 : les ratios artpop1622/mepart1622/menhab1622/",
    "naf16art22/art16hab22 et équivalents ont été recalculés suite à une ",
    "anomalie de traitement — cela ne change rien aux valeurs de consommation ",
    "diffusées par ailleurs (la note de la description du jeu). ANOMALIE ",
    "D'UNITÉ (vérifiée, docs/research/zan-rennes.md) : le dictionnaire Cerema ",
    "labellise les champs de consommation « en hectares », mais le fichier ",
    "distribue des M² (la cohérence interne d'artcom1125 pour Rennes le ",
    "prouve) — le reshape du thème convertit m² -> ha (÷ 10 000), la ",
    "conversion est testée, jamais silencieusement trustée. Référence : la fin ",
    "de la fenêtre (2025-01-01) ; publication : la mise en ligne du fichier ",
    "recalculé (2026-07-24). TRAJECTOIRE ZAN (#173) : la formule annualise les ",
    "fenêtres natives avant le rapport — naf11art21 couvre la décennie de ",
    "référence 2011-2021 (10 ans) et naf21art25 couvre 2021-2025 (4 ans : ",
    "naf{AA}art{BB} = BB−AA tranches annuelles, 1er janvier 2021 -> 1er janvier ",
    "2025) — le rapport des rythmes (÷ 10 contre ÷ 4) est documenté dans ",
    "theme_milieux.R et vérifié à la main dans le fixture."
  ),
  "cron", "fichier"
)
