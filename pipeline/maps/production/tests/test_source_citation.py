"""Pure citation-builder checks over the shared #1514 attribution CSV."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from source_attributions import (  # noqa: E402
    load_source_attributions,
    source_attributions_path,
    source_citation,
)


class SourceCitationTests(unittest.TestCase):
    def test_shared_csv_builds_approved_car_walk_and_bike_footers(self):
        path = source_attributions_path()
        self.assertTrue(path.is_file(), path)
        self.assertIn("osm_reseaux", load_source_attributions(path))
        self.assertEqual(source_citation("car"),
                         "© les contributeurs d’OpenStreetMap · IGN, OCS GE")
        self.assertEqual(source_citation("walk"),
                         "© les contributeurs d’OpenStreetMap · IGN, OCS GE")
        self.assertEqual(
            source_citation("bike"),
            "Geovelo, © les contributeurs d’OpenStreetMap · IGN, OCS GE",
        )

    def test_citation_reads_the_requested_csv_path(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sources_attributions.csv"
            path.write_text(
                '"source_id","attribution","url"\n'
                '"osm_reseaux","Custom OSM","https://example.invalid/osm"\n'
                '"amenagements_cyclables","Custom Geovelo","https://example.invalid/geovelo"\n'
                '"ocsge_artificialisation_fixture","Custom OCS","https://example.invalid/ocsge"\n',
                encoding="utf-8",
            )
            self.assertEqual(source_citation("car", path), "Custom OSM · Custom OCS")
            self.assertEqual(source_citation("bike", path), "Custom Geovelo · Custom OCS")

    def test_missing_csv_names_the_path(self):
        missing = Path("does-not-exist-sources_attributions.csv")
        with self.assertRaises(FileNotFoundError) as error:
            source_citation("car", missing)
        self.assertIn(str(missing), str(error.exception))


if __name__ == "__main__":
    unittest.main()
