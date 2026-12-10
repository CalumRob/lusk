#!/usr/bin/env python3
"""THROWAWAY #1039 — add the 2026 SRU levy, pfHab2025 and entryYear to the
section 1 *commune* fixture
(``src/fiche/prototype/hlm-snapshot/snapshot-data.json``) from the local,
read-only ``prelevement_sru.csv`` extract and the scratch inputs below.

REPRODUCIBILITY, PLAINLY: the PF fetch inputs (OFGL JSON, stacked SRU
vintages) live only in scratch outside this repo and are never downloaded
here. The committed ``pfHab2025``/``entryYear`` values in the fixture are
the record; ``verify()`` re-derives the gross-ratio cluster and cohort
cross-checks from the committed payload plus those scratch inputs, so a
regeneration that drifted from them fails loudly instead of silently
re-anchoring on its own constants.

This is the documentation of exactly how the added fields were joined. There
is no section-1 equivalent of ``build-habitat-produits-fixture.py`` (that builder
reconstructs section 2 from raw SDES/RPLS inputs), so this short companion script
records the section-1 rule instead. It READS the committed fixture and the local
CSV and NEVER writes to ``pipeline/data`` or to any source directory: its only
write is the committed fixture JSON under
``app/src/fiche/prototype/hlm-snapshot/``. It NEVER downloads, is NOT wired into
tests or CI, uses no R and no ``renv``, and is run by hand only:

    python scripts/build-habitat-sru-fixture.py
    python scripts/build-habitat-sru-fixture.py --levy-csv <local csv> --fixture <local json>

EXPECTED INPUTS (must exist, or the script exits loudly listing full paths before
writing anything):
  * ``--fixture`` (default: the committed ``snapshot-data.json``) — 1 202 commune
    rows, each already carrying code, name, dept, epciCode and the existing ``exempt`` flag.
  * ``--levy-csv`` (default: the local read-only extract
    ``<repo-parent>/social-housing/out/prelevement_sru.csv``) — 113 subject
    communes. Columns used here: ``code``, ``levy`` (EUR, 2026) and ``shortfall``
    (missing DWELLINGS). ``exempt`` is read only to verify it already agrees with
    the fixture; it is never copied into a second field.
  * ``--pf-json`` (default: ``<repo-parent>/1039-levy-bars-scratch/pf_hab.json``)
    — a scratch JSON fetched BY HAND from OFGL/DGCL (this script never downloads).
    Shape: ``{code: {"pfHab2025": number}}`` (a flat ``{code: number}`` is also
    accepted; any other years present in the scratch file are check-only inputs
    and are NOT copied into the fixture). Fetch documented below.
  * ``--sru-dir`` (default: ``<repo-parent>/1039-levy-bars-scratch``) — the four
    stacked ministry SRU files downloaded BY HAND from data.gouv.fr dataset
    « Communes et inventaire SRU »: ``sru2023.csv`` (inventory 01/01/2022),
    ``sru2024.csv`` (maj2024, inventory 01/01/2023, leading blank row),
    ``sru2025.csv`` (inventory 01/01/2024), ``sru2026.csv`` (inventory
    01/01/2025). cp1252, ``;`` or ``,`` depending on the generation. They are
    used only to assemble ``entryYear`` (below); nothing else is copied.

EXACT JOIN RULE (fail loud on any deviation):
  1. Join each CSV row to exactly one fixture commune by ``code`` (a string; all
     113 codes must be present in the fixture, none may be duplicated). Codes
     missing from either side abort the write.
  2. ``levy`` = the CSV ``levy`` number in EUR, stored as-is (centimes included).
     Display rounds to whole euros with French grouping; the committed total is
     therefore the sum of the raw values rounded once at the end.
  3. ``shortfall`` = the CSV ``shortfall`` number of missing dwellings, as an
     integer. One subject commune (35150 Lécousse) has an empty source cell: it
     is stored as null, honestly, rather than invented as zero.
  4. The 1 089 fixture communes absent from the CSV are non-subject: both fields
     are null. No line is shown for them, and none for the 7 CSV ``exempt``
     communes (their exemption is already carried by the fixture's ``exempt``).
  5. Only commune-level legal figures are added. No infra-communal breakdown is
     produced (RPLS rule); levy and shortfall are publishable commune-level law.

POTENTIEL FISCAL — WHICH YEAR, AND HOW THE SCRATCH JSON WAS FETCHED (by hand):

The 2026 levy is ``25 % du potentiel fiscal par habitant`` (CCH art. L. 302-7,
potentiel fiscal défini à l'art. L. 2334-4 du CGCT) multiplié par les logements
manquants. The 2026 arrêtés read « CONSIDERANT le potentiel fiscal par habitant
de la commune en 2025 » and their fiches de calcul « 25 % du PFH : potentiel
fiscal par habitant au 01/01/2025 » (e.g. RAA Bouches-du-Rhône 13-2026-106 du
13/04/2026 ; Hautes-Pyrénées 65-2026-07-31-00005). Pattern confirmed on the
2024 arrêtés (« potentiel fiscal … en 2023 », « au 01/01/2023 »): the PF year
is levy year − 1. Empirically on this fixture's 32 payers, PF exercice 2025
puts 11 non-carencée payers exactly at ratio 0.25 (within €5) and none above,
while 2024/2023 put 13 above 0.25 — see the ratio table in the #1039 report.
Only exercice 2025 is therefore stored, as ``pfHab2025``; 2023/2024 scratch
values were check-only and never enter the committed fixture.

OFGL/DGCL fetch (scratch only, never inside this builder):
dataset ``dotations-communes``, variable « Potentiel fiscal 4 taxes par hab. »,
ODSQL ``where=variable='Potentiel fiscal 4 taxes par hab.' AND
code_insee in ('…', …) AND year(exercice)=2025``,
``select=code_insee,exercice,valeur`` — one record per subject commune.
Expected scratch files: ``ofgl_pf_raw.json`` (raw records) and ``pf_hab.json``
(``{code: {"pfHab2024": …, "pfHab2025": …}}``; only pfHab2025 is read here).

The modelled gross (« brut 2026 reconstitué ») is
``0.25 × pfHab2025 × shortfall`` hors majoration — the statutory 25 % rate,
not a fitted one: the 11 exact-ratio payers above are communes with no
deductible expenditure, so their official net equals the gross. The model
ignores the 5 % cap on dépenses réelles de fonctionnement and the 4 000 €
floor of L. 302-7; it is a reconstruction, labelled as such everywhere it is
shown. For a carencée commune the displayed gross is instead the legal
range of art. L. 302-9-1 CCH (prélèvement majoré ≤ 5 × the L. 302-7 levy,
and ≤ 5 % / 7,5 % of dépenses réelles de fonctionnement): per member,
[max(base, net), 5 × base] — the gross total cannot fall below the net it
produces once positive deductions are removed. The DRF ceiling is not
applied (no reliable per-commune DRF series in scope; spot checks suggest
it would bind for Theix-Noyalo at 5 % but not for Saint-Méloir-des-Ondes).

ENTRY YEAR (``entryYear``, added from the stacked vintages): the flag
semantics changed between generations. The 2023 file carries
``Commune_entree_au_01_01_2022`` / ``_2023`` and maj2024 carries
``Commune_entree_au_01_01_2023`` / ``_2024`` (explicit entry flags); the
2025/2026 files carry scope pairs ``Commune_sru_au_01_01_AAAA`` /
``_AAAA-1`` instead, so entry in 2025 (resp. 2026) is ``sru_AAAA = 1`` and
``sru_AAAA-1 != 1``. ``entryYear`` is the first such year (2022…2026) for a
Brittany commune (dept 22/29/35/56), else null — null also for communes
already in scope at 01/01/2022 (left-censored: present in the 2023 file with
both entry flags 0) and for out-of-scope communes (absent from every file).
Legal meaning (CCH art. L. 302-7 al. 1): a commune submitted for the first
time is exempt from the *prélèvement* — not from the triennial rattrapage
obligations of L. 302-8 — for its first three levies, i.e. the levies of
entryYear+1, +2, +3 (entry 01/01/2022 → first charged levy 2026). This is
distinct from « exemptée » (L. 302-5 III: the whole section inapplicable
for a triennial period) and from the DSU/DSR-cible prélèvement
exonération (L. 302-7 al. 1, first sentence). One cohort-2025 commune
(29199 Plouigneau) is nevertheless charged in the 2026 file; the fixture
keeps the charged amount as published and the projection documents the
anomaly (pre-2015 subject history / pre-CE-2026 n°504075 practice).

VERIFIED (asserted below before writing):
  * 113 CSV codes join; 1 202 fixture communes; 1 089 non-subject communes.
  * 32 payers (levy > 0) whose levies sum, rounded once, to 2 671 100 EUR.
  * The 7 exempt communes all have levy 0; the fixture's ``exempt`` already
    matches the CSV for all 113 codes.
  * ``pfHab2025`` is non-null for exactly the 113 subject communes and null
    elsewhere (Cancale 35049: 954.04 €/hab → gross ≈ 26 236 € for 110 missing
    dwellings, against an official net of 0 €). Recomputed from the payload
    alone, the 11 deduction-free payers sit within €5 of 0.25 × PF × shortfall
    and no non-carencée payer exceeds ratio 0.25.
  * ``entryYear`` cohorts (Brittany): 2022 ×1 (35189), 2023 ×1 (35088),
    2024 ×2 (35173, 35204), 2025 ×5 (29151, 29199, 29207, 29254, 35266),
    2026 ×3 (29103, 29140, 35150); null for the other 101 subjects and for
    every non-subject.
  * The full regenerated payload (including levy/shortfall/pfHab2025) is
    byte-identical to the committed baseline, read from git HEAD unless
    --baseline is given. (On the run that first adds pfHab2025, that one new
    key is skipped in the baseline diff and verified by the PF checks above.)
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_FIXTURE = (
    REPO_ROOT / "app" / "src" / "fiche" / "prototype" / "hlm-snapshot" / "snapshot-data.json"
)
DEFAULT_LEVY_CSV = REPO_ROOT.parent / "social-housing" / "out" / "prelevement_sru.csv"
DEFAULT_PF_JSON = REPO_ROOT.parent / "1039-levy-bars-scratch" / "pf_hab.json"
DEFAULT_SRU_DIR = REPO_ROOT.parent / "1039-levy-bars-scratch"
# The committed fixture, read from git rather than from the file being rewritten.
BASELINE_GIT_PATH = "app/src/fiche/prototype/hlm-snapshot/snapshot-data.json"

EXPECTED_COMMUNES = 1202
EXPECTED_SUBJECTS = 113
EXPECTED_PAYERS = 32
EXPECTED_TOTAL_LEVY = 2_671_100
EMPTY_SHORTFALL_CODES = {"35150"}  # Lécousse: source cell genuinely empty.
# Brittany entry cohorts assembled from the stacked SRU vintages (see docstring).
EXPECTED_COHORTS = {
    2022: {"35189"},
    2023: {"35088"},
    2024: {"35173", "35204"},
    2025: {"29151", "29199", "29207", "29254", "35266"},
    2026: {"29103", "29140", "35150"},
}
BRITTANY_DEPTS = {"22", "29", "35", "56"}


def fail(message: str) -> "NoReturn":
    print(f"ERROR: {message}", file=sys.stderr)
    print("No downloads are performed by this script. Do not run it in CI or tests.", file=sys.stderr)
    raise SystemExit(2)


def read_pf(pf_path: Path) -> dict[str, float]:
    if not pf_path.is_file():
        fail(
            f"PF scratch JSON input is absent: {pf_path} "
            "(fetch it by hand from OFGL dotations-communes, variable "
            "'Potentiel fiscal 4 taxes par hab.', year(exercice)=2025; "
            "this script never downloads)"
        )
    raw = json.loads(pf_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or not raw:
        fail(f"PF scratch JSON must be a non-empty object keyed by commune code: {pf_path}")
    pf: dict[str, float] = {}
    for code, entry in raw.items():
        value = entry.get("pfHab2025") if isinstance(entry, dict) else entry
        if not isinstance(value, (int, float)) or isinstance(value, bool) or value <= 0:
            fail(f"PF scratch entry for {code} has no positive pfHab2025 number: {entry!r}")
        pf[str(code)] = float(value)
    return pf


def _norm_header(name: str) -> str:
    import unicodedata

    decomposed = unicodedata.normalize("NFKD", name or "")
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).strip().lower()


def read_sru_vintage(path: Path) -> dict[str, dict]:
    """One ministry SRU file → {code: normalised row}, Brittany rows only.

    Generations differ: cp1252 throughout, ``;`` (2025/2026) or ``,``
    (2023/maj2024), and maj2024 has a leading blank row before its header.
    """
    if not path.is_file():
        fail(
            f"SRU vintage input is absent: {path} "
            "(download it by hand from data.gouv.fr « Communes et inventaire SRU »; "
            "this script never downloads)"
        )
    lines = path.read_bytes().decode("cp1252").splitlines()
    header_at = next((i for i, line in enumerate(lines) if "Code_INSEE" in line), None)
    if header_at is None:
        fail(f"SRU vintage has no Code_INSEE header row: {path}")
    header = lines[header_at]
    delimiter = ";" if header.count(";") > header.count(",") else ","
    rows: dict[str, dict] = {}
    for raw in csv.DictReader(lines[header_at:], delimiter=delimiter):
        row = {_norm_header(k): (v or "").strip() for k, v in raw.items() if k is not None}
        code = row.get("code_insee_commune", "")
        if code and row.get("code_departement") in BRITTANY_DEPTS:
            if code in rows:
                fail(f"duplicate Brittany commune {code} in SRU vintage {path}")
            rows[code] = row
    return rows


def read_entry_years(sru_dir: Path) -> dict[str, int]:
    """Assemble {code: entryYear} for Brittany cohorts 2022…2026 (fail loud)."""
    vintages = {year: read_sru_vintage(sru_dir / f"sru{year}.csv") for year in (2023, 2024, 2025, 2026)}

    def flag(rows: dict[str, dict], code: str, column: str) -> bool:
        return rows.get(code, {}).get(column) == "1"

    cohorts: dict[int, set[str]] = {
        2022: {c for c in vintages[2023] if flag(vintages[2023], c, "commune_entree_au_01_01_2022")},
        2023: {c for c in vintages[2023] if flag(vintages[2023], c, "commune_entree_au_01_01_2023")},
        2024: {c for c in vintages[2024] if flag(vintages[2024], c, "commune_entree_au_01_01_2024")},
    }
    # Cross-check the 2023 cohort as restated by the maj2024 generation.
    restated_2023 = {c for c in vintages[2024] if flag(vintages[2024], c, "commune_entree_au_01_01_2023")}
    if restated_2023 != cohorts[2023]:
        fail(f"2023 entry cohort disagrees between generations: {sorted(cohorts[2023] ^ restated_2023)}")
    for year in (2025, 2026):
        cohorts[year] = {
            c
            for c, row in vintages[year].items()
            if row.get(f"commune_sru_au_01_01_{year}") == "1"
            and row.get(f"commune_sru_au_01_01_{year - 1}") != "1"
        }
    # Cross-generation checks: maj2024 entry flags vs the 2025 scope pair,
    # and absence from every earlier vintage.
    scope_2024_in_2025 = {c for c in vintages[2025] if flag(vintages[2025], c, "commune_sru_au_01_01_2024")}
    if not cohorts[2024] <= scope_2024_in_2025:
        fail(f"2024 cohort disagrees with 2025-file scope pair: {sorted(cohorts[2024] - scope_2024_in_2025)}")
    if cohorts[2025] & set(vintages[2024]) or cohorts[2026] & set(vintages[2025]):
        fail("a 2025/2026 cohort commune appears in an earlier vintage")
    if cohorts != EXPECTED_COHORTS:
        for year in sorted(EXPECTED_COHORTS):
            if cohorts[year] != EXPECTED_COHORTS[year]:
                fail(f"entry cohort {year} drifted: {sorted(cohorts[year] ^ EXPECTED_COHORTS[year])}")
    # A cohort commune must be present (in scope) in the 2026 file.
    for year, codes in cohorts.items():
        missing = sorted(c for c in codes if c not in vintages[2026])
        if missing:
            fail(f"entry cohort {year} communes absent from the 2026 vintage: {missing}")
    return {code: year for year, codes in cohorts.items() for code in codes}


def read_inputs(fixture: Path, csv_path: Path, pf_path: Path, sru_dir: Path) -> tuple[list[dict], dict[str, dict], dict[str, float], dict[str, int]]:
    for name, path in (("fixture", fixture), ("levy CSV", csv_path)):
        if not path.is_file():
            fail(f"{name} input is absent: {path}")
    pf = read_pf(pf_path)
    entry_years = read_entry_years(sru_dir)
    communes = json.loads(fixture.read_text(encoding="utf-8"))
    with csv_path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    codes = [row["code"] for row in rows]
    duplicates = sorted({code for code in codes if codes.count(code) > 1})
    if duplicates:
        fail(f"levy CSV contains duplicate commune codes: {duplicates}")
    return communes, {row["code"]: row for row in rows}, pf, entry_years


def derive(communes: list[dict], subjects: dict[str, dict], pf: dict[str, float], entry_years: dict[str, int]) -> list[dict]:
    by_code = {commune["code"]: commune for commune in communes}
    if len(by_code) != len(communes):
        fail("fixture contains duplicate commune codes")
    missing = sorted(code for code in subjects if code not in by_code)
    if missing:
        fail(f"{len(missing)} CSV codes do not join the fixture: {missing[:10]}")
    pf_extra = sorted(pf.keys() - subjects.keys())
    if pf_extra:
        fail(f"PF scratch codes outside the 113 subjects abort the write: {pf_extra[:10]}")
    pf_missing = sorted(subjects.keys() - pf.keys())
    if pf_missing:
        fail(f"PF scratch lacks subject communes: {pf_missing[:10]}")

    joined = 0
    for code, row in subjects.items():
        commune = by_code[code]
        if (row["exempt"] == "True") != (commune.get("exempt") is True):
            fail(f"exempt flag disagrees for commune {code} between CSV and fixture")
        levy = float(row["levy"]) if row["levy"].strip() else None
        raw_shortfall = row["shortfall"].strip()
        if raw_shortfall:
            shortfall: int | None = int(float(raw_shortfall))
        elif code in EMPTY_SHORTFALL_CODES:
            shortfall = None
        else:
            fail(f"unexpected empty shortfall for subject commune {code}")
        if levy is None:
            fail(f"unexpected empty levy for subject commune {code}")
        commune["levy"] = levy
        commune["shortfall"] = shortfall
        commune["pfHab2025"] = pf[code]
        commune["entryYear"] = entry_years.get(code)
        joined += 1

    for commune in communes:
        if commune["code"] not in subjects:
            commune["levy"] = None
            commune["shortfall"] = None
            commune["pfHab2025"] = None
            commune["entryYear"] = None
    return communes


def verify(communes: list[dict], baseline: list[dict]) -> None:
    if len(communes) != EXPECTED_COMMUNES:
        fail(f"expected {EXPECTED_COMMUNES} communes, got {len(communes)}")
    subject = [c for c in communes if c["levy"] is not None]
    if len(subject) != EXPECTED_SUBJECTS:
        fail(f"expected {EXPECTED_SUBJECTS} subject communes, got {len(subject)}")
    payers = [c for c in subject if c["levy"] > 0]
    if len(payers) != EXPECTED_PAYERS:
        fail(f"expected {EXPECTED_PAYERS} payers, got {len(payers)}")
    total = round(sum(c["levy"] for c in payers))
    if total != EXPECTED_TOTAL_LEVY:
        fail(f"expected total levy {EXPECTED_TOTAL_LEVY}, got {total}")
    if sum(c["levy"] is None for c in communes) != EXPECTED_COMMUNES - EXPECTED_SUBJECTS:
        fail("non-subject communes must have a null levy")
    for commune in communes:
        if commune["exempt"] is True and commune["levy"] > 0:
            fail(f"exempt commune {commune['code']} must not pay a levy")
    with_pf = [c for c in communes if c.get("pfHab2025") is not None]
    if len(with_pf) != EXPECTED_SUBJECTS or {c["code"] for c in with_pf} != {c["code"] for c in subject}:
        fail("pfHab2025 must be non-null for exactly the 113 subject communes")
    cancale = next(c for c in communes if c["code"] == "35049")
    if abs(cancale["pfHab2025"] - 954.040933) > 0.001:
        fail(f"Cancale pfHab2025 drifted from the fetched value: {cancale['pfHab2025']}")
    cancale_gross = round(0.25 * cancale["pfHab2025"] * cancale["shortfall"])
    if cancale_gross != 26_236:
        fail(f"Cancale modelled gross drifted: {cancale_gross}")
    # Self-contained falsifiability check on the payload alone: recompute
    # gross = 0.25 × pfHab2025 × shortfall and require the deduction-free
    # cluster (official net == gross within €5, the 11 codes below) with no
    # non-carencée payer above ratio 0.25. Any PF/shortfall drift breaks it.
    cluster = {
        c["code"]
        for c in communes
        if c["levy"] and c["levy"] > 0 and c.get("shortfall") and not c.get("carence")
        and abs(0.25 * c["pfHab2025"] * c["shortfall"] - c["levy"]) < 5
    }
    expected_cluster = {"22168", "22186", "29011", "29069", "29170", "29241", "56090", "56107", "56118", "56193", "56247"}
    if cluster != expected_cluster:
        fail(f"deduction-free gross cluster drifted: {sorted(cluster ^ expected_cluster)}")
    for c in communes:
        if c["levy"] and c["levy"] > 0 and c.get("shortfall") and not c.get("carence"):
            if c["levy"] / (c["pfHab2025"] * c["shortfall"]) > 0.2501:
                fail(f"non-carencée payer {c['code']} above ratio 0.25: payload inconsistent with PF2025")
    for year, codes in EXPECTED_COHORTS.items():
        got = {c["code"] for c in communes if c.get("entryYear") == year}
        if got != codes:
            fail(f"entryYear cohort {year} drifted: {sorted(got ^ codes)}")
    if sum(c.get("entryYear") is not None for c in communes) != sum(len(v) for v in EXPECTED_COHORTS.values()):
        fail("entryYear must be non-null for exactly the 12 cohort communes")
    # Compare the full regenerated payload against the committed baseline (git by
    # default), including levy/shortfall: any drift fails loudly with a diff.
    before = {c["code"]: c for c in baseline}
    after = {c["code"]: c for c in communes}
    diffs: list[str] = []
    for code in sorted(set(before) | set(after)):
        if code not in before:
            diffs.append(f"{code}: only in regenerated fixture")
        elif code not in after:
            diffs.append(f"{code}: only in baseline")
        else:
            for key in sorted(set(before[code]) | set(after[code])):
                # First run adding pfHab2025/entryYear: the new key is verified
                # above, not a drift. Later runs compare it like every other key.
                if key in ("pfHab2025", "entryYear") and key not in before[code]:
                    continue
                old, new = before[code].get(key), after[code].get(key)
                if old != new:
                    diffs.append(f"{code}.{key}: {old!r} -> {new!r}")
    if diffs:
        fail("regenerated fixture drifted from the committed baseline:\n  " + "\n  ".join(diffs[:20]))
    print(
        f"Verified {EXPECTED_SUBJECTS} subject communes, {EXPECTED_PAYERS} payers, "
        f"{total} EUR total levy; full fixture identical to the committed baseline."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", type=Path, default=DEFAULT_FIXTURE)
    parser.add_argument("--levy-csv", type=Path, default=DEFAULT_LEVY_CSV)
    parser.add_argument("--pf-json", type=Path, default=DEFAULT_PF_JSON,
                        help="scratch OFGL pfHab2025 JSON fetched by hand (never downloaded here)")
    parser.add_argument("--sru-dir", type=Path, default=DEFAULT_SRU_DIR,
                        help="scratch directory holding sru2023/2024/2025/2026.csv (never downloaded here)")
    parser.add_argument("--baseline", type=Path, default=None,
                        help="committed fixture to compare against; defaults to git HEAD")
    args = parser.parse_args()

    communes, subjects, pf, entry_years = read_inputs(args.fixture, args.levy_csv, args.pf_json, args.sru_dir)
    if args.baseline is None:
        committed = subprocess.run(
            ["git", "show", f"HEAD:{BASELINE_GIT_PATH}"],
            cwd=REPO_ROOT, capture_output=True, check=False,
        )
        if committed.returncode != 0:
            fail(f"cannot read committed baseline from git: {committed.stderr.decode('utf-8', 'replace').strip()}")
        baseline = json.loads(committed.stdout.decode("utf-8"))
    else:
        if not args.baseline.is_file():
            fail(f"baseline fixture is absent: {args.baseline}")
        baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
    updated = derive(communes, subjects, pf, entry_years)
    verify(updated, baseline)
    args.fixture.write_text(
        json.dumps(updated, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    print(f"Wrote {len(updated)} communes with levy/shortfall/pfHab2025/entryYear to {args.fixture}")


if __name__ == "__main__":
    main()
