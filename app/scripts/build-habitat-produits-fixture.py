#!/usr/bin/env python3
"""THROWAWAY #1039 — rebuild the section 2 *commune-count* fixture
(``src/fiche/prototype/hlm-snapshot/produits-data.json``) from the raw SDES / RPLS
source files. Documentation-first: it records exactly which source columns and
rules produced the committed fixture, and can regenerate it when the real inputs
are placed locally. It READS raw source data under ``pipeline/data/raw`` (the repo
default) and NEVER writes to pipeline data: its only write is the committed fixture
JSON under ``app/src/fiche/prototype/hlm-snapshot/``. It NEVER downloads, is NOT
wired into tests or CI, and is NOT run by the pipeline (no R, no ``renv``).
Run by hand only, from this directory:

    python scripts/build-habitat-produits-fixture.py              # reads pipeline/data/raw
    python scripts/build-habitat-produits-fixture.py --data-dir <local-raw-dir>

Expected inputs (override with ``--data-dir`` / ``--output``; all must exist or the
script exits loudly printing the full expected paths before touching any library):

  <data-dir>/rpls/2025/rpls-logements-2025.parquet
      One row per dwelling still in the 2025 RPLS stock. Needs: a commune code,
      a financing code + convention flag, and the first-letting year (LOCAT).
  <data-dir>/sdes/rpls/agregats-communaux-2025.csv
      1 Jan 2025 commune aggregates: the ``nb_ls_*`` financing-count columns.
  <data-dir>/sdes/rpls/series-stock-2012-2025.csv
      Commune x 1 Jan year total social-park counts (a normalised extract of the
      official vintage "fichier detaille" media files listed in produitsSection.ts).

What is VERIFIED (checked below, or transcribed from the source of truth):
  * The six Bretagne group totals and grand total: 64 443 / 19 977 / 98 371 /
    9 433 / 662 / 2 387, summing to 195 273 (the accepted section-2 brief).
  * Per commune, the cohort cross-tabulation sums column-wise to the group counts
    (sum over the six cohorts of h[cohort][group] == g[group]).
  * The whole regenerated payload (group/cohort/year metadata and every commune's
    ``g``/``h``/``s`` arrays) is compared field-by-field against the committed
    fixture. ``--baseline`` defaults to that committed file and is read BEFORE any
    write, so a regeneration that changes per-commune data while keeping the totals
    above is still detected and reported. Any difference fails loudly; pass
    ``--allow-drift`` only after reviewing an intentional producer-source update.
  * The financing-code -> group mapping and the per-bucket published counts are
    transcribed from the reconciliation comment in produitsSection.ts (RENT_BUCKET):
    PLAI 10/11; PLUS apres 1977 12/13; PLS 14/15/17; PLI 16; PLUS avant 1977
    conventionne 50-55,99 and non-conventionne 50-53; PLI also non-conventionne
    54/55/99; code 49 -> Autres.

What is RECONSTRUCTED (inferred to reproduce the committed fixture; re-check
against the producer workbook before treating a regeneration as authoritative):
  * The exact LOCAT-year -> cohort era bins (avant 1977 / 1977-1999 / 2000-2007 /
    2008-2014 / 2015-2019 / 2020-2024) and the ``eraBoundary: 2008`` meta value.
  * Which RPLS columns carry the commune code, financing code, convention flag
    and LOCAT; the parameter names below are the best reconstruction and may need
    renaming to the producer's actual schema.
  * The ``stockSource`` / ``cohortSource`` / ``caveat`` meta strings and the
    vintage-to-year mapping in the stock series; the vintage files are published
    as differently-shaped workbooks, so ``series-stock-2012-2025.csv`` is a
    normalised intermediate, not a byte-for-byte copy of a source file.
  * The published rents fixture (``produits-rents.json``) derives from the
    ``loymoy_*`` / ``nb_ls_*`` columns of the same aggregate and is documented
    here for provenance but intentionally not rewritten by this script.

ENTRY-KIND AUGMENTATION (``--augment-entry``, run after any regeneration):

Adds per-commune ``k`` arrays — dwellings first let in 2015–2024 by product
group × entry kind, order [construction neuve, acquisition, réentrée après
restructuration (stricte), autre/ambigu] — from a hand-fetched DiDo extract
(never downloaded here, not in tests/CI):

  --entry-extract <bretagne_2015plus.csv>
      RPLS detailed dwellings, millésime 2025-01, filters REG_CODE=eq:53 +
      LOCAT=gte:2015 (SDES DiDo filtered API, datafile
      f3c2f2cb-8fb1-40fd-8733-964247744c9a). Default:
      <repo-parent>/1039-new-supply-scratch/bretagne_2015plus.csv.
      Required columns: DEPCOM, FINAN_CODE, CONV, LOCAT, PATRIMOINE,
      CONSTRUCT, ORIGINE. Exits loudly listing the path when absent.

Entry-kind hierarchy (mutually exclusive, applied in this order; report
E:/Temp/opencode/1039-new-supply.md §1.2):
  1. Acquisition — ORIGINE in {2, 3} (acquisition avec/sans travaux).
  2. Construction neuve (broad) — otherwise CONSTRUCT >= 2015 (building
     completed since 2015, whenever first let; not CONSTRUCT == LOCAT).
  3. Réentrée après restructuration (strict) — otherwise CONSTRUCT <= 2014
     AND LOCAT == PATRIMOINE AND LOCAT − CONSTRUCT >= 10.
  4. Autre/ambigu — everything else.
Product groups reuse group_of() above. Verified before writing: per commune
and group, Σ kinds == h[2015-2019] + h[2020-2024] of the committed fixture,
and regional kind totals are neuve 30 909 / acquisition 1 488 /
réentrée 478 / autre 543 (33 418 dwellings).

The committed fixture is the source of truth for the prototype; this script is a
reproducibility aid, not a producer-owned pipeline.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR = REPO_ROOT / "pipeline" / "data" / "raw"
DEFAULT_OUTPUT = (
    Path(__file__).resolve().parents[1]
    / "src" / "fiche" / "prototype" / "hlm-snapshot" / "produits-data.json"
)
# The committed fixture is the read-only comparison baseline by default.
DEFAULT_BASELINE = DEFAULT_OUTPUT

INPUTS = {
    "dwelling_parquet": "rpls/2025/rpls-logements-2025.parquet",
    "aggregate_2025": "sdes/rpls/agregats-communaux-2025.csv",
    "stock_series": "sdes/rpls/series-stock-2012-2025.csv",
}

# Financing-code mapping (VERIFIED — see header). Order matches the fixture meta.
GROUPS = ["plai", "plus_pla_ordinaire", "pls", "pli", "hlm_avant_1977", "autres"]
COHORTS = ["avant-1977", "1977-1999", "2000-2007", "2008-2014", "2015-2019", "2020-2024"]
YEARS = list(range(2012, 2026))
EXPECTED_GROUP_TOTALS = [19_977, 98_371, 9_433, 662, 64_443, 2_387]
EXPECTED_GRAND_TOTAL = 195_273

# RECONSTRUCTED column names — rename here if the producer schema differs.
COL = {
    "commune": "codcom",
    "financement": "finan",
    "convention": "conventionne",  # 1 = conventionne, 0 = non-conventionne
    "letting_year": "locat",
    "aggregate_commune": "codcom",
    "stock_commune": "codcom",
    "stock_year": "annee",
    "stock_total": "nb_ls_total",
}


def fail_missing(paths: dict[str, Path]) -> "NoReturn":
    print("ERROR: the #1039 commune-count fixture cannot be rebuilt: source inputs are absent.", file=sys.stderr)
    print("Expected input paths (pass --data-dir to point at your local raw copy):", file=sys.stderr)
    for name, path in paths.items():
        marker = "OK" if path.is_file() else "MISSING"
        print(f"  [{marker}] {name}: {path}", file=sys.stderr)
    print("No downloads are performed by this script. Do not run it in CI or tests.", file=sys.stderr)
    raise SystemExit(2)


def group_of(financement: int, conventionne: bool) -> str | None:
    """VERIFIED financing-code -> group mapping (see header). None = out of scope."""
    code = int(financement)
    if code in (10, 11):
        return "plai"
    if code in (12, 13):
        return "plus_pla_ordinaire"
    if code in (14, 15, 17):
        return "pls"
    if code == 16:
        return "pli"
    if code in (50, 51, 52, 53, 54, 55, 99):
        return "hlm_avant_1977" if conventionne else ("pli" if code in (54, 55, 99) else "hlm_avant_1977")
    if code == 49:
        return "autres"
    return None


def cohort_of(letting_year: int | None) -> str | None:
    """RECONSTRUCTED LOCAT-year -> cohort era bins (see header)."""
    year = 2025 if letting_year is None else int(letting_year)
    if year < 1977:
        return "avant-1977"
    if year <= 1999:
        return "1977-1999"
    if year <= 2007:
        return "2000-2007"
    if year <= 2014:
        return "2008-2014"
    if year <= 2019:
        return "2015-2019"
    if year <= 2024:
        return "2020-2024"
    return None  # first let in 2025+ is out of the six published cohorts


def derive(paths: dict[str, Path]) -> dict:
    """Derive the commune-count fixture from the inputs using DuckDB (parquet + CSV)."""
    import duckdb  # imported only after inputs are confirmed present

    con = duckdb.connect()
    rows = con.execute(
        f"""
        SELECT {COL['commune']} AS commune, {COL['financement']} AS finan,
               {COL['convention']} AS conv, {COL['letting_year']} AS locat
        FROM read_parquet('{paths['dwelling_parquet']}')
        """
    ).fetchall()
    stock = con.execute(
        f"""
        SELECT {COL['stock_commune']} AS commune, {COL['stock_year']} AS annee,
               {COL['stock_total']} AS total
        FROM read_csv_auto('{paths['stock_series']}', header=true)
        """
    ).fetchall()
    con.close()

    communes: dict[str, dict] = {}
    for commune, finan, conv, locat in rows:
        group = group_of(finan, bool(conv))
        cohort = cohort_of(locat)
        if group is None or cohort is None:
            continue
        row = communes.setdefault(str(commune), {"g": [0] * 6, "h": [[0] * 6 for _ in COHORTS], "s": [0] * len(YEARS)})
        gi = GROUPS.index(group)
        ci = COHORTS.index(cohort)
        row["g"][gi] += 1
        row["h"][ci][gi] += 1

    for commune, annee, total in stock:
        row = communes.setdefault(str(commune), {"g": [0] * 6, "h": [[0] * 6 for _ in COHORTS], "s": [0] * len(YEARS)})
        year = int(annee)
        if year in YEARS:
            row["s"][YEARS.index(year)] += int(total or 0)

    return {
        "meta": {
            "purpose": "Local #1039 prototype only. Commune-level counts, no dwelling rows.",
            "groups": GROUPS,
            "cohorts": COHORTS,
            "years": YEARS,
            "stockSource": "SDES RPLS aggregate commune totals, official media files, vintage verified from content",
            "cohortSource": "Local RPLS 2025 dwelling parquet; first-letting year (LOCAT)",
            "eraBoundary": 2008,
            "caveat": "Cohorts are surviving 2025 stock by first-letting year, not production. Stock line is the total social park present each 1 January.",
        },
        "communes": dict(sorted(communes.items())),
    }


def diff_paths(a: object, b: object, path: str = "", out: list[str] | None = None,
               limit: int = 20) -> list[str]:
    """Human-readable paths at which two JSON payloads differ (capped at `limit`)."""
    if out is None:
        out = []
    if len(out) >= limit:
        return out
    if isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(set(a) | set(b)):
            if key not in a:
                out.append(f"{path}.{key}: only in baseline")
            elif key not in b:
                out.append(f"{path}.{key}: only in regenerated")
            else:
                diff_paths(a[key], b[key], f"{path}.{key}", out, limit)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append(f"{path}: length {len(a)} != {len(b)}")
        for index, (left, right) in enumerate(zip(a, b)):
            diff_paths(left, right, f"{path}[{index}]", out, limit)
    elif a != b:
        out.append(f"{path}: {a!r} != {b!r}")
    return out


def comparable(fixture: dict) -> dict:
    """The structural payload that must match the committed fixture exactly.

    The free-text meta strings (``purpose`` / ``stockSource`` / ``cohortSource`` /
    ``caveat``) are RECONSTRUCTED prose (see header) and are excluded here; every
    commune's ``g``/``h``/``s`` arrays and the group/cohort/year metadata are not.
    """
    meta = fixture["meta"]
    # ``k`` (entry kinds) is added afterwards by --augment-entry and verified
    # there against h; raw regeneration neither produces nor compares it.
    communes = {
        code: {key: value for key, value in row.items() if key != "k"}
        for code, row in fixture["communes"].items()
    }
    return {
        "meta": {key: meta[key] for key in ("groups", "cohorts", "years", "eraBoundary") if key in meta},
        "communes": communes,
    }


def verify(fixture: dict, baseline: dict | None = None, allow_drift: bool = False) -> list[str]:
    totals = [sum(row["g"][i] for row in fixture["communes"].values()) for i in range(len(GROUPS))]
    assert totals == EXPECTED_GROUP_TOTALS, f"group totals drifted: {totals} != {EXPECTED_GROUP_TOTALS}"
    assert sum(totals) == EXPECTED_GRAND_TOTAL
    for code, row in fixture["communes"].items():
        for gi in range(6):
            assert sum(row["h"][ci][gi] for ci in range(len(COHORTS))) == row["g"][gi], (
                f"cohort cross-tabulation does not sum to g for commune {code}, group {GROUPS[gi]}"
            )
    if baseline is None:
        print("WARNING: no committed fixture baseline; per-commune comparison skipped.", file=sys.stderr)
        return []
    differences = diff_paths(comparable(fixture), comparable(baseline))
    if differences:
        summary = "\n".join(f"  {line}" for line in differences)
        if allow_drift:
            print(f"DRIFT ACCEPTED (--allow-drift) vs committed fixture:\n{summary}", file=sys.stderr)
        else:
            print(
                "ERROR: regenerated fixture differs from the committed fixture "
                "(pass --allow-drift only after reviewing the source change):\n" + summary,
                file=sys.stderr,
            )
            raise SystemExit(3)
    else:
        print("Compared regenerated fixture field-by-field with the committed fixture: identical.")
    return differences


ENTRY_KIND_ORDER = ["neuve", "acquisition", "reentree", "autre"]
EXPECTED_KIND_TOTALS = {"neuve": 30_909, "acquisition": 1_488, "reentree": 478, "autre": 543}
DEFAULT_ENTRY_EXTRACT = REPO_ROOT.parent / "1039-new-supply-scratch" / "bretagne_2015plus.csv"


def entry_kind(origine: int, construct: int, locat: int, patrimoine: int) -> str:
    """Entry-kind hierarchy (see header): acquisition, then broad new-build,
    then strict re-entry after restructuring, then autre/ambigu."""
    if origine in (2, 3):
        return "acquisition"
    if construct >= 2015:
        return "neuve"
    if construct <= 2014 and locat == patrimoine and locat - construct >= 10:
        return "reentree"
    return "autre"


def augment_entry_kinds(fixture: dict, extract_path: Path) -> dict:
    """Add per-commune ``k`` (group × entry kind, 2015–2024) from the extract."""
    if not extract_path.is_file():
        print("ERROR: entry-kind extract is absent (fetched by hand from the SDES DiDo API; "
              "this script never downloads):", file=sys.stderr)
        print(f"  expected: {extract_path}", file=sys.stderr)
        raise SystemExit(2)
    with extract_path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    needed = {"DEPCOM", "FINAN_CODE", "CONV", "LOCAT", "PATRIMOINE", "CONSTRUCT", "ORIGINE"}
    if not rows or not needed <= set(rows[0]):
        print(f"ERROR: entry extract lacks columns {sorted(needed - set(rows[0] if rows else []))}: {extract_path}",
              file=sys.stderr)
        raise SystemExit(2)
    kinds: dict[str, list[list[int]]] = {}
    totals = {kind: 0 for kind in ENTRY_KIND_ORDER}
    for row in rows:
        group = group_of(int(row["FINAN_CODE"]), row["CONV"].strip() == "1")
        if group is None:
            print(f"ERROR: unmapped FINAN_CODE {row['FINAN_CODE']!r} in entry extract", file=sys.stderr)
            raise SystemExit(2)
        kind = entry_kind(int(row["ORIGINE"]), int(row["CONSTRUCT"]), int(row["LOCAT"]), int(row["PATRIMOINE"]))
        per_group = kinds.setdefault(row["DEPCOM"], [[0] * len(ENTRY_KIND_ORDER) for _ in GROUPS])
        per_group[GROUPS.index(group)][ENTRY_KIND_ORDER.index(kind)] += 1
        totals[kind] += 1
    if totals != EXPECTED_KIND_TOTALS:
        print(f"ERROR: regional entry-kind totals drifted: {totals} != {EXPECTED_KIND_TOTALS}", file=sys.stderr)
        raise SystemExit(2)
    for code, commune in fixture["communes"].items():
        per_group = kinds.get(code, [[0] * len(ENTRY_KIND_ORDER) for _ in GROUPS])
        for gi in range(len(GROUPS)):
            expected = commune["h"][4][gi] + commune["h"][5][gi]
            if sum(per_group[gi]) != expected:
                print(f"ERROR: entry-kind sum disagrees with h cohorts for {code} group {GROUPS[gi]}: "
                      f"{sum(per_group[gi])} != {expected}", file=sys.stderr)
                raise SystemExit(2)
        commune["k"] = per_group
    extra = sorted(set(kinds) - set(fixture["communes"]))
    if extra:
        print(f"ERROR: entry extract communes absent from the fixture: {extra[:10]}", file=sys.stderr)
        raise SystemExit(2)
    print(f"Entry kinds verified: {totals} (33 418 dwellings); k reconciles with h on every commune.")
    return fixture


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--augment-entry", action="store_true",
                        help="only add entry-kind k arrays from --entry-extract to the committed fixture")
    parser.add_argument("--entry-extract", type=Path, default=DEFAULT_ENTRY_EXTRACT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--baseline", type=Path, default=DEFAULT_BASELINE,
                        help="committed fixture to compare against before writing (read-only)")
    parser.add_argument("--allow-drift", action="store_true",
                        help="write even if the payload differs from --baseline (after review)")
    args = parser.parse_args()
    if args.augment_entry:
        if not args.output.is_file():
            print(f"ERROR: committed fixture to augment is absent: {args.output}", file=sys.stderr)
            raise SystemExit(2)
        fixture = json.loads(args.output.read_text(encoding="utf-8"))
        fixture = augment_entry_kinds(fixture, args.entry_extract)
        args.output.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        print(f"Wrote {len(fixture['communes'])} communes with entry kinds to {args.output}")
        return
    paths = {name: args.data_dir / rel for name, rel in INPUTS.items()}
    missing = {name: path for name, path in paths.items() if not path.is_file()}
    if missing:
        fail_missing(paths)  # exits before importing duckdb
    baseline = None
    if args.baseline.is_file():
        baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
    else:
        print(f"WARNING: baseline fixture absent at {args.baseline}; per-commune comparison skipped.",
              file=sys.stderr)
    fixture = derive(paths)
    verify(fixture, baseline=baseline, allow_drift=args.allow_drift)
    args.output.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(fixture['communes'])} communes to {args.output}")


if __name__ == "__main__":
    main()
