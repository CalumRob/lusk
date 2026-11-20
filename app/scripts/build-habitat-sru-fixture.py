#!/usr/bin/env python3
"""THROWAWAY #1039 — add the 2026 SRU levy to the section 1 *commune* fixture
(``src/fiche/prototype/hlm-snapshot/snapshot-data.json``) from the local,
read-only ``prelevement_sru.csv`` extract.

This is the documentation of exactly how the two added fields were joined. There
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

VERIFIED (asserted below before writing):
  * 113 CSV codes join; 1 202 fixture communes; 1 089 non-subject communes.
  * 32 payers (levy > 0) whose levies sum, rounded once, to 2 671 100 EUR.
  * The 7 exempt communes all have levy 0; the fixture's ``exempt`` already
    matches the CSV for all 113 codes.
  * The full regenerated payload (including levy/shortfall) is byte-identical to
    the committed baseline, read from git HEAD unless --baseline is given.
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
# The committed fixture, read from git rather than from the file being rewritten.
BASELINE_GIT_PATH = "app/src/fiche/prototype/hlm-snapshot/snapshot-data.json"

EXPECTED_COMMUNES = 1202
EXPECTED_SUBJECTS = 113
EXPECTED_PAYERS = 32
EXPECTED_TOTAL_LEVY = 2_671_100
EMPTY_SHORTFALL_CODES = {"35150"}  # Lécousse: source cell genuinely empty.


def fail(message: str) -> "NoReturn":
    print(f"ERROR: {message}", file=sys.stderr)
    print("No downloads are performed by this script. Do not run it in CI or tests.", file=sys.stderr)
    raise SystemExit(2)


def read_inputs(fixture_path: Path, csv_path: Path) -> tuple[list[dict], dict[str, dict]]:
    for name, path in (("fixture", fixture_path), ("levy CSV", csv_path)):
        if not path.is_file():
            fail(f"{name} input is absent: {path}")
    communes = json.loads(fixture_path.read_text(encoding="utf-8"))
    with csv_path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    codes = [row["code"] for row in rows]
    duplicates = sorted({code for code in codes if codes.count(code) > 1})
    if duplicates:
        fail(f"levy CSV contains duplicate commune codes: {duplicates}")
    return communes, {row["code"]: row for row in rows}


def derive(communes: list[dict], subjects: dict[str, dict]) -> list[dict]:
    by_code = {commune["code"]: commune for commune in communes}
    if len(by_code) != len(communes):
        fail("fixture contains duplicate commune codes")
    missing = sorted(code for code in subjects if code not in by_code)
    if missing:
        fail(f"{len(missing)} CSV codes do not join the fixture: {missing[:10]}")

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
        joined += 1

    for commune in communes:
        if commune["code"] not in subjects:
            commune["levy"] = None
            commune["shortfall"] = None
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
    parser.add_argument("--baseline", type=Path, default=None,
                        help="committed fixture to compare against; defaults to git HEAD")
    args = parser.parse_args()

    communes, subjects = read_inputs(args.fixture, args.levy_csv)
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
    updated = derive(communes, subjects)
    verify(updated, baseline)
    args.fixture.write_text(
        json.dumps(updated, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    print(f"Wrote {len(updated)} communes with levy/shortfall to {args.fixture}")


if __name__ == "__main__":
    main()
