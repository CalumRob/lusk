"""Published series axes expose public values, not their storage keys (#1204)."""

from types import SimpleNamespace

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


def test_cohort_series_selection_addresses_the_stored_axis_key():
    from api.cohort_reads import _selected_axis_values

    item = SimpleNamespace(coordinates={"duration_minute": ["15"]})
    assert _selected_axis_values(item, "duration_minute",
                                 ["t0000", "t0015"], [0, 15]) == ["t0015"]
    # A legacy descriptor has no second form: its keys are the public values.
    assert _selected_axis_values(item, "duration_minute",
                                 ["15", "30"]) == ["15"]
