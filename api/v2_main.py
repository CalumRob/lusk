"""HTTP app for API v2 (#1357 PR2): three cacheable GET routes + health.

Separate entrypoint beside v1 (`uvicorn api.v2_main:app`); v1 files are
untouched. The reader in ``api.v2_reads`` is the one v2 reader — this module
adds only HTTP: routing, ``If-None-Match`` handling and the §6 error envelope.

Contracts (design-1357 as amended by the owner decisions on #1357):

- **Cache (Q5, owner's choice):** ``Cache-Control: public, max-age=300,
  must-revalidate`` plus a strong ETag on ``values``/``targets`` without a
  fingerprint. **#1543 (amending #1366 Q2):** ``values`` accepts
  ``version=<content_hash>`` and ``targets`` accepts
  ``version=<reference_version>``; a matching fingerprint answers
  ``public, max-age=31536000, immutable`` with the same ETag and body, a
  mismatch is the typed 409 ``version_perimee`` (before any cell fetch and
  before ``If-None-Match``), and an absent ``version`` keeps the short policy.
  ``catalogue`` is the entry point that says what is current: it answers
  ``public, no-cache`` (strong ETag kept; unchanged catalogue → 304), so a
  fresh session always revalidates and sees a republish.
- **Values order (§5):** raw multi-value query params → repeated ``set``
  param check (422 ``duplicate_parameter``, handler-level, never
  first/last-wins) → ``validate_filter_pairs`` (a repeated axis is a typed
  422, but enriched with ``declared_axes`` via the reader's ``axis_names``
  — resource resolution *first*, so an unknown resource answers 404 and a
  descriptor mismatch 503 before the 422) → ``resolve_values`` (resource
  404 → descriptor cross-check 503 → set 404s → ``cibles`` duplicate 422 /
  unknown target 404 → unknown axis 422 / unknown key 404 → stale 409) →
  ETag → ``If-None-Match`` ⇒ 304 (empty body, ETag +
  Cache-Control, no Content-Type/Content-Length; only *after* stale
  validation, so a stale resource never 304s) → ``values_body``
  (pre-flight estimate and the authoritative serialized-size check, 413;
  its fetch revalidates inside its own transaction, so a stale reference
  landing there surfaces as the same typed 409) → 200 with ETag +
  Cache-Control.
- **Cibles (#1521, amends #1366 Q1):** ``values`` takes an optional
  repeatable ``cibles`` query parameter naming target keys
  (``type:code``) of the resource's target set. Request order is the
  response order; arrays are sliced to those targets and the body echoes
  the ordered list in ``targets`` (the key is omitted on a whole-resource read).
- **Errors (§6):** every typed ``V2ReadError`` answers its status with
  ``{"detail": {"code", "message", …extra}}`` exactly. Unexpected failures
  answer 503 ``database_unavailable`` with a fixed message — connection
  details and tracebacks never reach the body. A non-finite number reaching
  serialization is the reader taxonomy's integrity case (503
  ``integrity_error``), mirroring ``values_body``.
- **Seam:** ``create_app_v2(pool_factory=…)`` takes a zero-arg callable
  returning the connection pool ``V2Reader`` wraps — the same injection PR1's
  fake pool uses in tests. The default is ``v2_reads.pool`` (``lru_cache``,
  built on first use), so importing this module touches no DB and needs no
  env, exactly like v1's ``api.main``.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

from api import v2_reads
from api.v2_reads import (
    DatabaseUnavailableError,
    V2IntegrityError,
    V2ReadError,
    V2Reader,
)

__all__ = ["CACHE_CONTROL", "CACHE_CONTROL_CATALOGUE",
           "CACHE_CONTROL_IMMUTABLE", "app", "create_app_v2"]

#: Owner decision Q5 on #1357: short-lived unfingerprinted values/targets.
CACHE_CONTROL = "public, max-age=300, must-revalidate"
#: #1543: the catalogue entry point is always revalidated (strong ETag kept).
CACHE_CONTROL_CATALOGUE = "public, no-cache"
#: Owner decision #1543 (amending #1366 Q2): a URL carrying the published
#: fingerprint may be kept for a year; a stale one is refused as 409.
CACHE_CONTROL_IMMUTABLE = "public, max-age=31536000, immutable"


class DuplicateParameterError(V2ReadError):
    """A repeated non-axis query parameter (``set``) — HTTP-layer refusal."""

    status = 422
    code = "duplicate_parameter"


def _error_response(error: V2ReadError) -> JSONResponse:
    return JSONResponse(status_code=error.status,
                        content={"detail": error.detail()})


def _unavailable() -> DatabaseUnavailableError:
    return DatabaseUnavailableError("the v2 database is unavailable")


def _cache_headers(etag: str, cache_control: str) -> dict:
    return {"ETag": etag, "Cache-Control": cache_control}


def _not_modified(etag: str, cache_control: str) -> Response:
    return Response(status_code=304, headers=_cache_headers(etag, cache_control))


def _ok(body: bytes, etag: str, cache_control: str) -> Response:
    return Response(content=body, media_type="application/json",
                    headers=_cache_headers(etag, cache_control))


def _cache_control_for(version: "str | None") -> str:
    """The one policy decision for a values/targets response (#1543)."""
    return CACHE_CONTROL_IMMUTABLE if version is not None else CACHE_CONTROL


def _version_param(raw_pairs) -> "str | None":
    """The single optional ``version`` query parameter (#1543).

    A repeated ``version`` is the handler-level typed 422 ``duplicate_parameter``,
    like ``set`` — never first/last-wins.
    """
    values = [value for name, value in raw_pairs if name == "version"]
    if len(values) > 1:
        raise DuplicateParameterError(
            "duplicate query parameter: 'version'", parameter="version")
    return values[0] if values else None


def create_app_v2(pool_factory=None) -> FastAPI:
    """Build the v2 app around ``pool_factory`` (default: the lazy singleton).

    ``pool_factory`` is called once per request to obtain the pool the reader
    runs against; it is never called at import or app-creation time, and
    ``/api/v2/health`` does not call it at all.
    """
    if pool_factory is None:
        pool_factory = v2_reads.pool

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        yield
        # Close only a lazily-built singleton pool (v1's pattern), and only
        # if it was actually created — never create one just to close it.
        cache_info = getattr(pool_factory, "cache_info", None)
        if cache_info is not None and cache_info().currsize:
            try:
                pool_factory().close()
            finally:
                pool_factory.cache_clear()

    app = FastAPI(title="Lusk read API v2", lifespan=lifespan)

    def make_reader() -> V2Reader:
        try:
            connections = pool_factory()
        except V2ReadError:
            raise
        except Exception as exc:
            raise _unavailable() from exc
        return V2Reader(connections)

    @app.exception_handler(V2ReadError)
    async def v2_read_error_handler(_request: Request, error: V2ReadError):
        return _error_response(error)

    def serialize(payload, resource_hint: str) -> bytes:
        try:
            return v2_reads.serialize_body(payload)
        except ValueError as exc:
            raise V2IntegrityError(
                f"non-finite number in the serialized body of {resource_hint}") from exc

    # HEAD is registered explicitly beside GET (one handler each, identical
    # headers): current FastAPI/Starlette does not add HEAD to a GET route.
    @app.api_route("/api/v2/health", methods=["GET", "HEAD"])
    def health() -> dict:
        return {"status": "ok"}

    @app.api_route("/api/v2/catalogue", methods=["GET", "HEAD"])
    def catalogue(request: Request):
        try:
            payload = make_reader().catalogue()
            etag = v2_reads.etag_catalogue(payload["reference_version"],
                                           payload["resources"])
            if v2_reads.if_none_match_matches(
                    request.headers.get("if-none-match"), etag):
                return _not_modified(etag, CACHE_CONTROL_CATALOGUE)
            return _ok(serialize(payload, "the catalogue"), etag,
                       CACHE_CONTROL_CATALOGUE)
        except Exception as exc:
            # Typed reader errors are mapped by the registered handler.
            if isinstance(exc, V2ReadError):
                raise
            return _error_response(_unavailable())

    @app.api_route("/api/v2/targets/{set_id}", methods=["GET", "HEAD"])
    def targets(set_id: str, request: Request):
        try:
            version = _version_param(request.query_params.multi_items())
            payload = make_reader().targets(set_id, version=version)
            etag = v2_reads.etag_targets(payload["set_id"],
                                         payload["reference_version"],
                                         payload["members"])
            cache_control = _cache_control_for(version)
            if v2_reads.if_none_match_matches(
                    request.headers.get("if-none-match"), etag):
                return _not_modified(etag, cache_control)
            return _ok(serialize(payload, f"target set {set_id!r}"), etag,
                       cache_control)
        except Exception as exc:
            if isinstance(exc, V2ReadError):
                raise
            return _error_response(_unavailable())

    @app.api_route("/api/v2/values/{resource_id}", methods=["GET", "HEAD"])
    def values(resource_id: str, request: Request):
        try:
            raw_pairs = list(request.query_params.multi_items())
            set_values = [value for name, value in raw_pairs if name == "set"]
            if len(set_values) > 1:
                raise DuplicateParameterError(
                    "duplicate query parameter: 'set'", parameter="set")
            target_set = set_values[0] if set_values else None
            # Optional `cibles` (#1521): the one documented form is REPEATABLE
            # (`?cibles=commune:35238&cibles=commune:29001`), never
            # comma-separated; request order is preserved into the body.
            cibles = [value for name, value in raw_pairs if name == "cibles"]
            # Optional `version` (#1543): the resource's published content hash.
            version = _version_param(raw_pairs)
            axis_pairs = [(name, value) for name, value in raw_pairs
                          if name not in ("set", "cibles", "version")]

            reader = make_reader()
            prepared = reader.resolve_values(
                resource_id, target_set=target_set, cibles=cibles or None,
                filter_pairs=axis_pairs, version=version)
            cache_control = _cache_control_for(version)
            if v2_reads.if_none_match_matches(
                    request.headers.get("if-none-match"), prepared.etag):
                return _not_modified(prepared.etag, cache_control)
            body = reader.values_body(prepared)
            return _ok(body, prepared.etag, cache_control)
        except Exception as exc:
            if isinstance(exc, V2ReadError):
                raise
            return _error_response(_unavailable())

    return app


app = create_app_v2()
