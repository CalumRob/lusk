/**
 * The API's one read row, as the app's transport boundary reads it (#1228 T1).
 *
 * Every semantic read answers with one `result` container. For the `facts` and
 * cohort intents it is a list of Cellule rows in one schema (`api/read_rows.py`):
 * `territory`, `cellule` (the resource's declared coordinate values), `value`,
 * `status`, `label`, `unit`, `observation_period`, `availability`,
 * `completeness`, `denominator_semantics`, `support_count`, `denominator_count`,
 * `state_role`, `missing_reason`, `anchor_count`, `anchor`, `relation`, `rider`,
 * `sources`. The comparison intent answers with its one comparison result.
 *
 * This module is the only place that knows that layout. Feature adapters ask it
 * for rows, for one coordinate value, and for a row's provenance; none of them
 * branches on a storage shape.
 */

type Row = Record<string, unknown>

export function isRecord(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}


/** The one row list of a read body, or a refusal naming the offending field. */

/** One declared coordinate value of a row (never a storage axis name). */

/** A row's provenance in the shared source/vintage vocabulary. */


/**
 * Group rows by their territory, in the published cohort order when the
 * envelope carries one. A member with no row keeps an empty group: absence is
 * a reading, not a missing key (ADR-0050 decision 2 / T2 keeps the wording).
 */

/** A territory's reading availability, derived from its rows and its membership. */

/** A territory-level reading value carried by every one of its rows. */
