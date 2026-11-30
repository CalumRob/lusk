"""The one translation between a published series axis and its public values.

``series_dataset_descriptor.axis_values`` holds the keys a series is stored
under. A ``duration_minute`` axis stores ``tNNNN`` keys while the public minute
values are published positionally in ``axis_numeric_values`` (migration 015
validates that the two arrays agree). Every other axis kind stores its public
value directly, and a legacy ``series_descriptor`` row has no second form.

Requests name the public value; only a storage lookup needs the key. The
request grammar, the reader's published-domain check and discovery therefore
all speak ``public``, and recurring points are addressed through
``storage_keys``.
"""


class PublishedSeriesAxis:
    """One published series axis in both forms: public values and stored keys."""

    def __init__(self, axis_values=(), axis_numeric_values=None):
        self.keys = tuple(str(value) for value in axis_values or ())
        self.public = (tuple(str(value) for value in axis_numeric_values)
                       if axis_numeric_values else self.keys)
        self._keys_by_public = dict(zip(self.public, self.keys))

    def storage_key(self, value):
        """The descriptor key a public request value addresses."""
        return self._keys_by_public.get(str(value), str(value))

    def storage_keys(self, values):
        """The descriptor keys a coordinate selection addresses."""
        return tuple(self.storage_key(value) for value in values)
