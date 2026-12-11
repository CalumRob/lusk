#!/usr/bin/env python3
"""Unit tests for the entry-kind hierarchy in build-habitat-produits-fixture.py.

Pure stdlib, no downloads, no pipeline data: run by hand from app/scripts with

    python -m unittest test_build_habitat_produits_entry -v

The builder itself is documentation-first and not wired into CI or the app
test suite; these hand-run cases pin the hierarchy the committed fixture `k`
arrays were built with
(acquisition ORIGINE 2|3 > construction neuve CONSTRUCT >= 2015 > réentrée
stricte CONSTRUCT <= 2014 AND LOCAT == PATRIMOINE AND gap >= 10 > autre).
"""

import csv
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "build_habitat_produits_fixture", HERE / "build-habitat-produits-fixture.py"
)
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class EntryKindHierarchyTest(unittest.TestCase):
    def kind(self, origine, construct, locat, patrimoine):
        return builder.entry_kind(origine, construct, locat, patrimoine)

    def test_acquisition_takes_priority_over_new_build(self):
        # ORIGINE 2/3 wins even when the building was completed since 2015.
        self.assertEqual(self.kind(2, 2020, 2021, 2021), "acquisition")
        self.assertEqual(self.kind(3, 2024, 2024, 2024), "acquisition")

    def test_acquisition_takes_priority_over_reentry_shape(self):
        self.assertEqual(self.kind(2, 1968, 2022, 2022), "acquisition")
        self.assertEqual(self.kind(3, 1968, 2023, 2023), "acquisition")

    def test_new_build_is_broad_construct_since_2015(self):
        # Completed since 2015, whenever the dwelling entered (not CONSTRUCT == LOCAT).
        self.assertEqual(self.kind(1, 2015, 2024, 2024), "neuve")
        self.assertEqual(self.kind(4, 2016, 2016, 2016), "neuve")
        self.assertEqual(self.kind(4, 2024, 2024, 2024), "neuve")

    def test_reentry_strict_gap_and_patrimonie_rules(self):
        # Old building re-entered the social park (LOCAT) long after construction.
        self.assertEqual(self.kind(4, 1968, 2022, 2022), "reentree")
        # Boundary: newest old construction and smallest qualifying gap both count.
        self.assertEqual(self.kind(1, 2014, 2024, 2024), "reentree")
        self.assertEqual(self.kind(1, 2012, 2022, 2022), "reentree")

    def test_reentry_shape_failures_fall_to_autre(self):
        # Gap below 10 years.
        self.assertEqual(self.kind(4, 2013, 2022, 2022), "autre")
        self.assertEqual(self.kind(1, 2014, 2015, 2015), "autre")
        # LOCAT != PATRIMOINE (the park-entry year differs from the year the dwelling entered the landlord's park).
        self.assertEqual(self.kind(4, 1968, 2022, 2015), "autre")
        self.assertEqual(self.kind(4, 2000, 2020, 2000), "autre")
        # Old building, small gap, never re-registered.
        self.assertEqual(self.kind(1, 2010, 2019, 2010), "autre")


def tiny_fixture():
    # One commune, one group with stock; h cohorts 2015-2019 / 2020-2024 per group.
    return {
        "communes": {
            "35238": {
                "g": [0, 0, 0, 0, 0, 0],
                "h": [[0] * 6, [0] * 6, [0] * 6, [0] * 6, [2, 0, 0, 0, 1, 0], [1, 0, 0, 0, 1, 0]],
                "s": [0],
            }
        }
    }


def write_extract(path, rows):
    fields = ["DEPCOM", "FINAN_CODE", "CONV", "LOCAT", "PATRIMOINE", "CONSTRUCT", "ORIGINE"]
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


class AugmentEntryKindsTest(unittest.TestCase):
    ROWS = [
        # plai: new-built.
        {"DEPCOM": "35238", "FINAN_CODE": "10", "CONV": "1", "LOCAT": "2020", "PATRIMOINE": "2020", "CONSTRUCT": "2020", "ORIGINE": "1"},
        # plai: acquired (ORIGINE 3) despite CONSTRUCT since 2015.
        {"DEPCOM": "35238", "FINAN_CODE": "11", "CONV": "1", "LOCAT": "2023", "PATRIMOINE": "2023", "CONSTRUCT": "2019", "ORIGINE": "3"},
        # plai: strict re-entry.
        {"DEPCOM": "35238", "FINAN_CODE": "10", "CONV": "1", "LOCAT": "2022", "PATRIMOINE": "2022", "CONSTRUCT": "1968", "ORIGINE": "4"},
        # pré-77: strict re-entry.
        {"DEPCOM": "35238", "FINAN_CODE": "52", "CONV": "1", "LOCAT": "2022", "PATRIMOINE": "2022", "CONSTRUCT": "1968", "ORIGINE": "4"},
        # pré-77: autre (gap < 10).
        {"DEPCOM": "35238", "FINAN_CODE": "50", "CONV": "1", "LOCAT": "2019", "PATRIMOINE": "2019", "CONSTRUCT": "2013", "ORIGINE": "4"},
    ]

    def run_augment(self, rows):
        with tempfile.TemporaryDirectory() as tmp:
            extract = Path(tmp) / "extract.csv"
            write_extract(extract, rows)
            totals = {kind: 0 for kind in builder.ENTRY_KIND_ORDER}
            for row in rows:
                totals[builder.entry_kind(int(row["ORIGINE"]), int(row["CONSTRUCT"]), int(row["LOCAT"]), int(row["PATRIMOINE"]))] += 1
            original = builder.EXPECTED_KIND_TOTALS
            builder.EXPECTED_KIND_TOTALS = totals
            try:
                return builder.augment_entry_kinds(tiny_fixture(), extract)
            finally:
                builder.EXPECTED_KIND_TOTALS = original

    def test_augment_assigns_k_by_group_and_kind(self):
        fixture = self.run_augment(self.ROWS)
        k = fixture["communes"]["35238"]["k"]
        self.assertEqual(k[builder.GROUPS.index("plai")], [1, 1, 1, 0])
        self.assertEqual(k[builder.GROUPS.index("hlm_avant_1977")], [0, 0, 1, 1])

    def test_augment_fails_loudly_when_k_disagrees_with_h(self):
        rows = self.ROWS[:-1]  # drop the « autre » pré-77 dwelling: h then expects one more
        with self.assertRaises(SystemExit):
            self.run_augment(rows)

    def test_augment_fails_loudly_when_extract_is_absent(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(SystemExit):
                builder.augment_entry_kinds(tiny_fixture(), Path(tmp) / "absent.csv")


class AugmentEntryKindsRejectionTest(unittest.TestCase):
    """Fail-loud branches of augment_entry_kinds, against the REAL regional
    totals (no monkeypatching): tiny synthetic extracts must be rejected."""

    def augment_expecting_exit(self, rows, fields=None):
        with tempfile.TemporaryDirectory() as tmp:
            extract = Path(tmp) / "extract.csv"
            if fields is None:
                write_extract(extract, rows)
            else:
                with extract.open("w", encoding="utf-8", newline="") as handle:
                    writer = csv.DictWriter(handle, fieldnames=fields)
                    writer.writeheader()
                    writer.writerows(rows)
            with self.assertRaises(SystemExit):
                builder.augment_entry_kinds(tiny_fixture(), extract)

    def test_rejects_regional_totals_drift(self):
        # One valid dwelling cannot match the Brittany-wide expected totals.
        self.augment_expecting_exit(AugmentEntryKindsTest.ROWS[:1])

    def test_rejects_extract_missing_a_required_column(self):
        fields = ["DEPCOM", "FINAN_CODE", "CONV", "LOCAT", "PATRIMOINE", "CONSTRUCT"]  # no ORIGINE
        row = {field: "35238" if field == "DEPCOM" else "1" for field in fields}
        row.update({"FINAN_CODE": "10", "LOCAT": "2020", "PATRIMOINE": "2020", "CONSTRUCT": "2020"})
        self.augment_expecting_exit([row], fields=fields)

    def test_rejects_extract_commune_absent_from_fixture(self):
        row = dict(AugmentEntryKindsTest.ROWS[0])
        row["DEPCOM"] = "99999"  # not in tiny_fixture()
        self.augment_expecting_exit([row])


class PreserveEntryKindsTest(unittest.TestCase):
    # Crafted k for tiny_fixture(): plai [1,1,1,0] (recent 3), pré-77 [0,0,1,1] (recent 2).
    SMALL_TOTALS = {"neuve": 1, "acquisition": 1, "reentree": 2, "autre": 1}

    def existing_with_k(self):
        fixture = tiny_fixture()
        row = fixture["communes"]["35238"]
        row["k"] = [[0] * 4 for _ in builder.GROUPS]
        row["k"][builder.GROUPS.index("plai")] = [1, 1, 1, 0]
        row["k"][builder.GROUPS.index("hlm_avant_1977")] = [0, 0, 1, 1]
        return fixture

    def preserve(self, new_fixture, existing):
        original = builder.EXPECTED_KIND_TOTALS
        builder.EXPECTED_KIND_TOTALS = self.SMALL_TOTALS
        try:
            return builder.preserve_entry_kinds(new_fixture, existing)
        finally:
            builder.EXPECTED_KIND_TOTALS = original

    def test_preserves_k_when_h_identical(self):
        result = self.preserve(tiny_fixture(), self.existing_with_k())
        self.assertEqual(result["communes"]["35238"]["k"][builder.GROUPS.index("plai")], [1, 1, 1, 0])

    def test_fails_when_h_drifted(self):
        new_fixture = tiny_fixture()
        new_fixture["communes"]["35238"]["h"][4][0] += 1  # plai 2015-2019 cohort drifts
        with self.assertRaises(SystemExit):
            self.preserve(new_fixture, self.existing_with_k())

    def test_fails_when_committed_fixture_has_no_k(self):
        with self.assertRaises(SystemExit):
            self.preserve(tiny_fixture(), tiny_fixture())

    def test_fails_without_any_committed_fixture(self):
        with self.assertRaises(SystemExit):
            self.preserve(tiny_fixture(), None)

    def test_comparable_includes_k(self):
        fixture = self.existing_with_k()
        fixture["meta"] = {"groups": builder.GROUPS, "cohorts": builder.COHORTS,
                           "years": builder.YEARS, "eraBoundary": 2008}
        compared = builder.comparable(fixture)
        self.assertIn("k", compared["communes"]["35238"])


if __name__ == "__main__":
    unittest.main()
