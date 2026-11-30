"""Published series axes expose public values, not their storage keys (#1204)."""

from api.series_axis import PublishedSeriesAxis


def test_duration_axis_publishes_its_minutes_and_addresses_its_stored_keys():
    axis = PublishedSeriesAxis(["t0000", "t0015", "t0360"], [0, 15, 360])
    assert axis.public == ("0", "15", "360")
    assert axis.storage_keys(("0", "360")) == ("t0000", "t0360")


def test_axis_without_a_second_form_is_its_own_public_value():
    axis = PublishedSeriesAxis(["2024", "2025"])
    assert axis.public == ("2024", "2025")
    assert axis.storage_keys(("2025",)) == ("2025",)


def test_a_value_outside_the_published_axis_keeps_its_own_form():
    axis = PublishedSeriesAxis(["t0000"], [0])
    assert axis.storage_keys(("5",)) == ("5",)
