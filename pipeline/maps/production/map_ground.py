"""Shared map-ground pipeline ported from the validated map builders.

This module owns the approved selected-CS ground, geographic context, outside
land treatment, network-free boundary layers, map-space raster masks and QGIS
layer rendering. It deliberately does not know about network families or plate
typography.
"""
from __future__ import annotations

import qgis_runtime  # noqa: F401 - must precede any qgis/pyarrow import (see qgis_runtime.py)
import re
import json
import os
import tempfile
from hashlib import sha256
from typing import Mapping
from uuid import uuid4
from time import perf_counter
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from qgis.PyQt.QtCore import QSize, Qt
from qgis.PyQt.QtGui import QColor, QImage, QPainter, QPainterPath
from qgis.core import (
    Qgis,
    QgsCategorizedSymbolRenderer,
    QgsCoordinateReferenceSystem,
    QgsCoordinateTransform,
    QgsFeature,
    QgsFeatureRequest,
    QgsFillSymbol,
    QgsGeometry,
    QgsLineSymbol,
    QgsMapRendererSequentialJob,
    QgsMapSettings,
    QgsProject,
    QgsRectangle,
    QgsRendererCategory,
    QgsRuleBasedRenderer,
    QgsSingleSymbolRenderer,
    QgsVectorLayer,
    QgsWkbTypes,
)


MAP_CRS = QgsCoordinateReferenceSystem("EPSG:2154")
PAPER = "#F8FBFB"
BOUNDARY = "#57726F"
BOUNDARY_LINE = "#52605E"
OUTSIDE_MASK = "#8A908C"
OUTSIDE_MASK_OPACITY = 0.42
BOUNDARY_WIDTH_MM = "0.45"
FRONTIER_WIDTH_MM = "0.35"
MAP_FRAME_MARGIN_RATIO = 0.08
TEXTURE_OPACITY = 0.50
GREEN_OPACITY = 0.45
INLINE_SHADOW_BLUR_RADIUS_PX = 6
INLINE_SHADOW_SIGMA_PX = 3.0
INLINE_SHADOW_OFFSET_Y_PX = 2
INLINE_SHADOW_OPACITY = 0.25
# Bump when the corresponding algorithms change (profile-specific cache contract).
SHARED_GROUND_RENDER_VERSION = 1
INLINE_MASK_RENDER_VERSION = 1
TEXTURE_FILENAME = "qgis-hub-paper-texture-cc0.jpg"
CONTEXT_SOURCE = "ADMINEXPRESS-COG.2026:commune"


def _canonical_wkb(geometry: QgsGeometry) -> bytes:
    canonical = QgsGeometry(geometry)
    canonical.normalize()
    return bytes(canonical.asWkb())
OCSGE_YEAR_PATTERN = re.compile(r"(?:^|_)artif_(\d{4})_(\d{2})\.gpkg$")


@dataclass(frozen=True)
class PreparedGround:
    """Map-ready shared layers for one territory and one render size."""

    ground: QImage
    boundaries: QImage
    territory_border: QImage
    outside_land: QgsGeometry
    land_mask: np.ndarray | None
    extent: QgsRectangle


@dataclass(frozen=True)
class SharedGround:
    """One-run official land context and OCS-GE providers shared by all maps."""

    context_layer: QgsVectorLayer
    context_geometry: QgsGeometry
    ocsge_layers: tuple[QgsVectorLayer, ...]
    texture: QImage
    context_provenance: dict = field(default_factory=dict, repr=False, compare=False)
    context_geometries: tuple[QgsGeometry, ...] = field(default_factory=tuple, repr=False, compare=False)
    _frontiers: dict[bytes, QgsGeometry] = field(default_factory=dict, repr=False, compare=False)
    _frontier_cache_root: Path | None = field(default=None, repr=False, compare=False)
    _stage_report: list | None = field(default=None, repr=False, compare=False)
    _refresh: bool = field(default=False, repr=False, compare=False)

    def frontier_for(self, region: QgsGeometry) -> QgsGeometry:
        """Reuse exact, context-dependent frontier geometry within this run."""
        key = _canonical_wkb(region)
        if key not in self._frontiers:
            started = perf_counter()
            runtime = f"frontier-v1|qgis={Qgis.QGIS_VERSION}"
            digest = sha256(key + _canonical_wkb(self.context_geometry) + runtime.encode()).hexdigest()
            cached = (self._read_frontier(digest)
                if self._frontier_cache_root and not self._refresh else None)
            decision = "reused" if cached is not None else "built"
            if cached is None:
                print("[maps] preparing shared land frontier geometry", flush=True)
                cached = _frontier_geometry(region, self.context_geometry)
                if self._frontier_cache_root:
                    self._write_frontier(digest, cached)
                print(f"[maps] shared land frontier prepared once: {perf_counter()-started:.1f}s", flush=True)
            if self._stage_report is not None:
                self._stage_report.append({"stage": "context-frontier", "profile": "shared-ground",
                    "identity": digest, "decision": decision, "seconds": round(perf_counter()-started, 3)})
            self._frontiers[key] = cached
        return QgsGeometry(self._frontiers[key])

    def _read_frontier(self, identity: str) -> QgsGeometry | None:
        directory = self._frontier_cache_root / identity
        try:
            output_root = directory.parents[2].resolve()
            if not directory.parent.resolve().is_relative_to(output_root):
                return None
            if directory.resolve().parent != directory.parent.resolve():
                return None
            manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
            generation = manifest.get("generation") if isinstance(manifest, dict) else None
            if (manifest.get("schema") != 1 or manifest.get("identity") != identity
                    or not isinstance(generation, str) or len(generation) != 32
                    or any(ch not in "0123456789abcdef" for ch in generation)):
                return None
            folder = directory / generation
            path = folder / "frontier.wkb"
            if folder.resolve().parent != directory.resolve() or path.resolve().parent != folder.resolve():
                return None
            data = path.read_bytes()
            if sha256(data).hexdigest() != manifest.get("sha256"):
                return None
            geometry = QgsGeometry()
            geometry.fromWkb(data)
            if geometry.isNull() or (not geometry.isEmpty()
                    and geometry.type() != QgsWkbTypes.LineGeometry):
                return None
            return geometry
        except (OSError, ValueError, TypeError, AttributeError):
            return None

    def _write_frontier(self, identity: str, geometry: QgsGeometry) -> None:
        directory = self._frontier_cache_root / identity
        directory.mkdir(parents=True, exist_ok=True)
        generation = uuid4().hex
        staging = Path(tempfile.mkdtemp(prefix=".frontier-", dir=directory))
        try:
            data = bytes(geometry.asWkb())
            (staging / "frontier.wkb").write_bytes(data)
            os.replace(staging, directory / generation)
            manifest = {"schema": 1, "identity": identity, "generation": generation,
                "sha256": sha256(data).hexdigest()}
            fd, temporary = tempfile.mkstemp(prefix=".manifest-", suffix=".tmp", dir=directory)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as stream:
                    json.dump(manifest, stream, sort_keys=True)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(temporary, directory / "manifest.json")
            finally:
                if os.path.exists(temporary):
                    os.unlink(temporary)
        finally:
            if staging.exists():
                import shutil
                shutil.rmtree(staging, ignore_errors=True)


def _palette_data(palette_file: str | Path | None = None) -> dict:
    path = Path(palette_file) if palette_file else Path(__file__).with_name("network-palette.json")
    return json.loads(path.read_text(encoding="utf-8"))


def _class_expression(classes: list[str]) -> str:
    quoted = ", ".join("'" + code.replace("'", "''") + "'" for code in classes)
    return f'"code_cs" IN ({quoted})'


def palette_rules(palette_file: str | Path | None = None) -> tuple[tuple[str, str, str, float], ...]:
    """Bind the prototype's class rules to the tracked, used-class palette."""
    classes = _palette_data(palette_file)["classes"]
    groups = (
        ("woodland", "CS2.1.1"),
        ("only-where-US6.3", "CS2.2 · US6.3"),
        ("neutral-water", "Water"),
    )
    rules = []
    for treatment, label in groups:
        selected = [(code, spec) for code, spec in classes.items() if spec["treatment"] == treatment]
        if not selected:
            raise RuntimeError(f"Approved OCS-GE palette has no {treatment} class")
        colours = {spec["approved_colour"] for _, spec in selected}
        opacities = {float(spec.get("opacity", 1.0)) for _, spec in selected}
        if len(colours) != 1 or len(opacities) != 1:
            raise RuntimeError(f"Palette treatment {treatment} has inconsistent style values")
        expression = _class_expression([code for code, _ in selected])
        if treatment == "only-where-US6.3":
            expression = f"({expression} AND \"code_us\" = 'US6.3')"
        rules.append((expression, label, colours.pop(), opacities.pop()))
    return tuple(rules)


def sea_colour(palette_file: str | Path | None = None) -> str:
    for spec in _palette_data(palette_file)["classes"].values():
        if spec["treatment"] == "neutral-water":
            return spec["approved_colour"]
    raise RuntimeError("Approved OCS-GE palette has no neutral-water treatment")


def inspection_ground_renderer(palette_file: str | Path | None = None) -> QgsRuleBasedRenderer:
    """Render only selected woodland/grass and neutral water classes."""
    root = QgsRuleBasedRenderer.Rule(None)
    for expression, label, colour, opacity in palette_rules(palette_file):
        rule = QgsRuleBasedRenderer.Rule(
            QgsFillSymbol.createSimple({"color": colour, "outline_style": "no"})
        )
        rule.setFilterExpression(expression)
        rule.setLabel(label)
        rule.setDescription(label)
        rule.symbol().setOpacity(opacity)
        root.appendChild(rule)
    return QgsRuleBasedRenderer(root)


def pixels(image: QImage) -> np.ndarray:
    pointer = image.bits()
    pointer.setsize(image.sizeInBytes())
    return np.frombuffer(pointer, dtype=np.uint8).reshape(
        image.height(), image.bytesPerLine() // 4, 4
    )[:, : image.width(), :]


def render_layers(
    project: QgsProject,
    extent: QgsRectangle,
    layers: list[QgsVectorLayer],
    background: QColor,
    size: int,
) -> QImage:
    """Render selected QGIS layers at the prototype's physical output DPI."""
    started = perf_counter()
    settings = QgsMapSettings()
    settings.setDestinationCrs(MAP_CRS)
    settings.setExtent(extent)
    settings.setOutputSize(QSize(size, size))
    settings.setOutputDpi(96 * size / 1600)
    settings.setBackgroundColor(background)
    settings.setFlag(QgsMapSettings.Antialiasing, True)
    settings.setLayers(layers)
    job = QgsMapRendererSequentialJob(settings)
    job.start()
    job.waitForFinished()
    image = job.renderedImage().convertToFormat(QImage.Format.Format_RGBA8888)
    if image.isNull():
        raise RuntimeError("QGIS did not render the requested map-ground layers")
    layer_names = ", ".join(layer.name() for layer in layers)
    print(
        f"[maps] QGIS raster {size}² {layer_names}: {perf_counter()-started:.1f}s",
        flush=True,
    )
    return image


def paper_texture(ground: QImage, texture: QImage, geometry: QgsGeometry, extent: QgsRectangle) -> None:
    """Apply the accepted grayscale QGIS Hub grain through the territory clip."""
    edge = min(texture.width(), texture.height())
    scaled = texture.copy(
        (texture.width() - edge) // 2,
        (texture.height() - edge) // 2,
        edge,
        edge,
    ).scaled(ground.size(), Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)
    gray = scaled.convertToFormat(QImage.Format.Format_Grayscale8).convertToFormat(
        QImage.Format.Format_RGBA8888
    )
    painter = QPainter(ground)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setClipPath(geometry_pixel_path(geometry, extent, ground.width(), ground.height()))
    painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_Multiply)
    painter.setOpacity(TEXTURE_OPACITY)
    painter.drawImage(0, 0, gray)
    painter.end()


def geometry_pixel_path(
    geometry: QgsGeometry,
    extent: QgsRectangle,
    width_px: int,
    height_px: int,
) -> QPainterPath:
    """Port of the builder's hole-aware EPSG:2154-to-pixel path conversion."""
    geometry = QgsGeometry(geometry)
    path = QPainterPath()
    path.setFillRule(Qt.FillRule.OddEvenFill)

    def pixel_x(x: float) -> float:
        return (x - extent.xMinimum()) / extent.width() * width_px

    def pixel_y(y: float) -> float:
        return (extent.yMaximum() - y) / extent.height() * height_px

    if geometry.type() == Qgis.GeometryType.Unknown:
        for part in geometry.asGeometryCollection():
            path.addPath(geometry_pixel_path(part, extent, width_px, height_px))
        return path
    if geometry.type() != Qgis.GeometryType.Polygon:
        return path

    geometry.convertToMultiType()
    for polygon in geometry.asMultiPolygon():
        for ring in polygon:
            if not ring:
                continue
            path.moveTo(pixel_x(ring[0].x()), pixel_y(ring[0].y()))
            for point in ring[1:]:
                path.lineTo(pixel_x(point.x()), pixel_y(point.y()))
            path.closeSubpath()
    return path


def geometry_mask(geometry: QgsGeometry, extent: QgsRectangle, size: int) -> np.ndarray:
    # Most commune frames are entirely inland. GEOS coverage predicates avoid
    # converting the whole shared coastline (~1.2 million vertices) to a Qt
    # path for a mask that is uniformly one or zero. Pad by one pixel so land
    # just outside the frame can still contribute the original antialiasing.
    coverage_frame = QgsRectangle(extent)
    coverage_frame.grow(max(extent.width(), extent.height()) / size)
    coverage_geometry = QgsGeometry.fromRect(coverage_frame)
    # GEOS union semantics differ from Qt's odd-even fill for overlapping
    # polygon parts/collections. Only valid polygonal inputs may use the full
    # coverage shortcut; everything else keeps the old defined raster result.
    if (geometry.type() == Qgis.GeometryType.Polygon and
            geometry.contains(coverage_geometry) and geometry.isGeosValid()):
        return np.ones((size, size), dtype=np.float32)
    if geometry.disjoint(coverage_geometry):
        return np.zeros((size, size), dtype=np.float32)
    # Partial coverage (coasts, islands, holes) retains the exact rasterizer.
    mask = QImage(size, size, QImage.Format.Format_RGBA8888)
    mask.fill(Qt.GlobalColor.transparent)
    painter = QPainter(mask)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setPen(Qt.PenStyle.NoPen)
    painter.setBrush(QColor("white"))
    painter.drawPath(geometry_pixel_path(geometry, extent, size, size))
    painter.end()
    return pixels(mask)[:, :, 3].astype(np.float32) / 255.0


def desaturate_outside_image(
    image: QImage,
    outside_geometry: QgsGeometry,
    extent: QgsRectangle,
    width_px: int,
    height_px: int,
) -> QImage:
    """Apply the prototype's contextual grayscale pass to outside land only."""
    if image.isNull():
        raise RuntimeError("Could not read map image for contextual desaturation")
    grayscale = image.convertToFormat(QImage.Format.Format_Grayscale8).convertToFormat(
        QImage.Format.Format_ARGB32
    )
    painter = QPainter(image)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setClipPath(geometry_pixel_path(outside_geometry, extent, width_px, height_px))
    painter.drawImage(0, 0, grayscale)
    painter.end()
    return image


def make_memory_layer(
    name: str,
    fill: bool,
    outline_colour: str | None = BOUNDARY_LINE,
    outline_width: str = BOUNDARY_WIDTH_MM,
    outline_style: str = "solid",
) -> QgsVectorLayer:
    layer = QgsVectorLayer("MultiPolygon?crs=EPSG:2154", name, "memory")
    if fill:
        symbol = QgsFillSymbol.createSimple({"color": OUTSIDE_MASK, "outline_style": "no"})
        symbol.setOpacity(OUTSIDE_MASK_OPACITY)
    else:
        parameters = {"color": "#00000000"}
        if outline_colour is None:
            parameters["outline_style"] = "no"
        else:
            parameters.update(
                {
                    "outline_color": outline_colour,
                    "outline_width": outline_width,
                    "outline_style": outline_style,
                }
            )
        symbol = QgsFillSymbol.createSimple(parameters)
    layer.setRenderer(QgsSingleSymbolRenderer(symbol))
    return layer


def make_frontier_layer() -> QgsVectorLayer:
    layer = QgsVectorLayer("MultiLineString?crs=EPSG:2154", "Bretagne · frontière terrestre", "memory")
    symbol = QgsLineSymbol.createSimple(
        {
            "color": BOUNDARY_LINE,
            "width": FRONTIER_WIDTH_MM,
            "line_style": "dash",
            "capstyle": "round",
            "joinstyle": "round",
        }
    )
    layer.setRenderer(QgsSingleSymbolRenderer(symbol))
    return layer


def replace_memory_geometry(layer: QgsVectorLayer, geometry: QgsGeometry, allow_empty: bool = False) -> None:
    geometry = QgsGeometry(geometry)
    provider = layer.dataProvider()
    provider.deleteFeatures([feature.id() for feature in layer.getFeatures()])
    if geometry.isEmpty():
        if allow_empty:
            layer.updateExtents()
            return
        raise RuntimeError(f"Cannot render an empty geometry in {layer.name()}")
    geometry.convertToMultiType()
    feature = QgsFeature(layer.fields())
    feature.setGeometry(geometry)
    if not provider.addFeature(feature):
        raise RuntimeError(f"Could not update memory layer {layer.name()}")
    layer.updateExtents()


def extracted_ocsge_dir(raw_dir: Path) -> Path:
    """OCS-GE extraction dir beside the cache (#1381).

    Mirrors the R helper `dossier_extrait_cache()` (pipeline/R/download.R):
    extractions live in `<parent-of-raw>/extracted/`, OUTSIDE the ACL-locked
    raw tree — never `raw_dir / "extracted"`."""
    return Path(raw_dir).parent / "extracted" / "ocsge"


def discover_ocsge_sources(raw_dir: Path) -> list[tuple[str, Path, str]]:
    """Select each Breton department's latest non-corrective OCS-GE state."""
    candidates: dict[str, list[tuple[int, Path, str]]] = {}
    for path in extracted_ocsge_dir(raw_dir).rglob("*.gpkg"):
        if "_PATCHCORRECTIF_" in str(path):
            continue
        match = OCSGE_YEAR_PATTERN.search(path.name)
        if match is None:
            continue
        year, department = match.groups()
        candidates.setdefault(department, []).append((int(year), path, path.stem))
    missing = {"22", "29", "35", "56"} - set(candidates)
    if missing:
        raise RuntimeError("Missing OCS-GE sources for departments: " + ", ".join(sorted(missing)))
    return [
        (department, path, layer_name)
        for department in ("22", "29", "35", "56")
        for _, path, layer_name in [max(candidates[department], key=lambda item: item[0])]
    ]


def add_ocsge_layers(project: QgsProject, raw_dir: Path) -> list[QgsVectorLayer]:
    layers = []
    palette_file = Path(__file__).with_name("network-palette.json")
    renderer = inspection_ground_renderer(palette_file)
    for department, path, layer_name in discover_ocsge_sources(raw_dir):
        layer = QgsVectorLayer(f"{path}|layername={layer_name}", f"OCS-GE · {department}", "ogr")
        if not layer.isValid():
            raise RuntimeError(f"Could not load OCS-GE ground {department}: {path}")
        layer.setRenderer(renderer.clone())
        layer.setOpacity(1.0)
        project.addMapLayer(layer)
        layers.append(layer)
    return layers


def add_context_land(
    project: QgsProject,
    bbox: QgsRectangle,
    communes: QgsVectorLayer,
    *, cache_root: str | Path | None = None, refresh: bool = False,
    stage_report: list | None = None,
) -> tuple[QgsVectorLayer, QgsGeometry, tuple[QgsGeometry, ...]]:
    """Build the official commune context from the local Admin Express source."""
    fingerprint_started = perf_counter()
    source_to_map = QgsCoordinateTransform(communes.crs(), MAP_CRS, project.transformContext())
    map_to_source = QgsCoordinateTransform(MAP_CRS, communes.crs(), project.transformContext())
    bbox_geometry = QgsGeometry.fromRect(bbox)
    geometries = []
    request = QgsFeatureRequest()
    request.setFilterRect(map_to_source.transformBoundingBox(bbox))
    for feature in communes.getFeatures(request):
        geometry = QgsGeometry(feature.geometry())
        geometry.transform(source_to_map)
        if geometry.intersects(bbox_geometry):
            clipped = geometry.intersection(bbox_geometry)
            if not clipped.isEmpty():
                geometries.append(clipped)
    if not geometries:
        raise RuntimeError("Could not build land context for the selected map extent")
    # Hash canonical, effective geometry records, not a whole-source file stat/hash.
    geometries.sort(key=_canonical_wkb)
    records = [_canonical_wkb(geometry) for geometry in geometries]
    signature = sha256()
    signature.update(json.dumps({"source": CONTEXT_SOURCE,
        "crs": MAP_CRS.authid(), "bbox": [bbox.xMinimum(), bbox.yMinimum(),
        bbox.xMaximum(), bbox.yMaximum()], "version": 1}, separators=(",", ":")).encode())
    for record in records:
        signature.update(len(record).to_bytes(8, "big"))
        signature.update(record)
    identity = signature.hexdigest()
    if stage_report is not None:
        stage_report.append({"stage": "context-scope-fingerprint", "profile": "shared",
            "identity": identity, "decision": "validated", "seconds": round(perf_counter() - fingerprint_started, 3)})
    stage_started = perf_counter()
    cache_path = Path(cache_root) / identity if cache_root is not None else None
    land_geometry = None
    decision = "built"
    if cache_path is not None and not refresh:
        land_geometry = _read_context_cache(cache_path, identity)
        if land_geometry is not None:
            decision = "reused"
    if land_geometry is None:
        land_geometry = QgsGeometry.unaryUnion(geometries)
        if cache_path is not None:
            _write_context_cache(cache_path, identity, land_geometry)
    if land_geometry.isEmpty():
        raise RuntimeError("Land context geometry is empty")
    layer = QgsVectorLayer("MultiPolygon?crs=EPSG:2154", "Contexte · terres", "memory")
    feature = QgsFeature(layer.fields())
    feature.setGeometry(land_geometry)
    if not layer.dataProvider().addFeature(feature):
        raise RuntimeError("Could not add the land context geometry")
    layer.updateExtents()
    layer.setRenderer(
        QgsSingleSymbolRenderer(QgsFillSymbol.createSimple({"color": PAPER, "outline_style": "no"}))
    )
    project.addMapLayer(layer)
    if stage_report is not None:
        stage_report.append({"stage": "context-land-union", "profile": "shared",
            "identity": identity, "decision": decision,
            "seconds": round(perf_counter() - stage_started, 3)})
    return layer, land_geometry, tuple(geometries)


def _read_context_cache(directory: Path, identity: str) -> QgsGeometry | None:
    try:
        output_root = directory.parents[2].resolve()
        if not directory.parent.resolve().is_relative_to(output_root):
            return None
        if directory.resolve().parent != directory.parent.resolve():
            return None
        manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
        if (not isinstance(manifest, dict) or manifest.get("schema") != 1
                or manifest.get("identity") != identity or manifest.get("artifact") != "context.wkb"
                or not isinstance(manifest.get("generation"), str)
                or len(manifest["generation"]) != 32
                or any(ch not in "0123456789abcdef" for ch in manifest["generation"])):
            return None
        generation = directory / manifest["generation"]
        if generation.resolve().parent != directory.resolve():
            return None
        path = generation / "context.wkb"
        if path.resolve().parent != generation.resolve() or not path.is_file():
            return None
        data = path.read_bytes()
        if sha256(data).hexdigest() != manifest.get("sha256"):
            return None
        geometry = QgsGeometry()
        geometry.fromWkb(data)
        if geometry.isNull() or geometry.isEmpty() or geometry.type() != QgsWkbTypes.PolygonGeometry:
            return None
        raw_bbox = manifest["bbox"]
        if (not isinstance(raw_bbox, list) or len(raw_bbox) != 4
                or any(not isinstance(value, (int, float)) for value in raw_bbox)):
            return None
        bbox = QgsRectangle(*raw_bbox)
        if bbox.isEmpty():
            return None
        if not bbox.contains(geometry.boundingBox()):
            return None
        return geometry
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return None


def _write_context_cache(directory: Path, identity: str, geometry: QgsGeometry) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    generation = uuid4().hex
    staging = Path(tempfile.mkdtemp(prefix=".context-", dir=directory))
    try:
        artifact = staging / "context.wkb"
        data = bytes(geometry.asWkb())
        artifact.write_bytes(data)
        os.replace(staging, directory / generation)
        manifest = {"schema": 1, "identity": identity, "generation": generation,
            "artifact": artifact.name, "sha256": sha256(data).hexdigest(),
            "bbox": [geometry.boundingBox().xMinimum(), geometry.boundingBox().yMinimum(),
                     geometry.boundingBox().xMaximum(), geometry.boundingBox().yMaximum()]}
        fd, temporary = tempfile.mkstemp(prefix=".manifest-", suffix=".tmp", dir=directory)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                json.dump(manifest, stream, sort_keys=True)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, directory / "manifest.json")
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    finally:
        if staging.exists():
            import shutil
            shutil.rmtree(staging, ignore_errors=True)


def prepare_shared_ground(
    project: QgsProject,
    raw_dir: str | Path,
    combined_extent: QgsRectangle,
    assets_dir: str | Path,
    include_ocsge: bool = True,
    *, cache_root: str | Path | None = None, refresh: bool = False,
    stage_report: list | None = None, context_loader=None,
    context_cache_root: str | Path | None = None,
) -> SharedGround:
    """Load local commune context and OCS-GE sources once for a production run."""
    project.setCrs(MAP_CRS)
    started = perf_counter()
    _context_manifest = None
    if include_ocsge:
        # Only inspection frames require the complete official context source.
        # Inline-only maps stay local and scoped; unrelated distant inspection
        # coverage must not become an input prerequisite for their products.
        from mainland_context import load_context
        context_loader = context_loader or load_context
        official_context_root = (Path(context_cache_root) if context_cache_root is not None else
            Path(cache_root).parent / "official-context" if cache_root is not None else
            Path(raw_dir).parent / ".cache" / "official-context")
        commune_path, _context_manifest = context_loader(official_context_root,
            (combined_extent.xMinimum(), combined_extent.yMinimum(), combined_extent.xMaximum(), combined_extent.yMaximum()),
        )
        communes = QgsVectorLayer(str(commune_path), "Admin Express COG 2026 · validated context", "ogr")
    else:
        commune_path = Path(raw_dir) / "communes_limites.geojson"
        communes = QgsVectorLayer(str(commune_path), "Admin Express COG · inline local context", "ogr")
    if not communes.isValid():
        raise RuntimeError(f"Could not load official commune context: {commune_path}")
    if _context_manifest is not None and communes.crs().authid() != MAP_CRS.authid():
        raise RuntimeError(f"Official context CRS is {communes.crs().authid()}, expected {MAP_CRS.authid()}")
    if _context_manifest is not None:
        required_fields = {"cleabs", "code_insee", "nom_officiel"}
        if not required_fields.issubset({field.name() for field in communes.fields()}):
            raise RuntimeError("Official context schema is missing required stable-ID/commune fields")
        stable_ids = set()
        for feature in communes.getFeatures():
            stable_id = feature["cleabs"]
            geometry = feature.geometry()
            if not stable_id or stable_id in stable_ids:
                raise RuntimeError("Official context contains a missing or duplicate cleabs ID")
            stable_ids.add(stable_id)
            if geometry.isNull() or geometry.isEmpty() or geometry.type() != QgsWkbTypes.PolygonGeometry:
                raise RuntimeError(f"Official context feature {stable_id} has invalid polygon geometry")
            if not geometry.isGeosValid():
                raise RuntimeError(f"Official context feature {stable_id} has topologically invalid geometry")
    context_layer, context_geometry, context_geometries = add_context_land(project, combined_extent, communes,
        cache_root=cache_root, refresh=refresh, stage_report=stage_report)
    if stage_report is not None and _context_manifest is not None:
        stage_report.append({"stage": "official-mainland-context-source", "profile": "shared",
            "decision": "validated", "edition": _context_manifest["edition"],
            "product": _context_manifest["product"], "bbox": _context_manifest["bbox"],
            "crs": _context_manifest["crs"], "matched": _context_manifest["matched"],
            "returned": _context_manifest["returned"], "unique_ids": _context_manifest["unique_ids"],
            "sha256": _context_manifest["sha256"]})
    print(f"[maps] shared local land context prepared once: {perf_counter()-started:.1f}s", flush=True)
    started = perf_counter()
    ocsge_layers = tuple(add_ocsge_layers(project, Path(raw_dir))) if include_ocsge else ()
    print(f"[maps] opened {len(ocsge_layers)} OCS-GE layers once: {perf_counter()-started:.1f}s", flush=True)
    texture_path = Path(assets_dir) / "texture" / TEXTURE_FILENAME
    texture = QImage(str(texture_path))
    if texture.isNull():
        raise RuntimeError(f"Could not load approved paper texture: {texture_path}")
    frontier_root = Path(cache_root).parent / "frontier" if cache_root is not None else None
    return SharedGround(context_layer, context_geometry, ocsge_layers, texture, _context_manifest,
        context_geometries=context_geometries,
        _frontier_cache_root=frontier_root, _stage_report=stage_report, _refresh=refresh)


def _polygon_only(geometry: QgsGeometry) -> QgsGeometry:
    polygon = QgsGeometry(geometry)
    if polygon.wkbType() == QgsWkbTypes.GeometryCollection:
        if not polygon.convertGeometryCollectionToSubclass(QgsWkbTypes.PolygonGeometry):
            raise RuntimeError("Could not extract outside-land polygons")
    if not polygon.isEmpty() and not polygon.isMultipart():
        polygon.convertToMultiType()
    return polygon


def _frontier_geometry(region: QgsGeometry, land: QgsGeometry) -> QgsGeometry:
    outside_land = land.difference(region)
    if outside_land.isEmpty():
        return QgsGeometry()
    outside_land.convertToMultiType()
    rings = [ring for part in outside_land.asMultiPolygon() for ring in part if len(ring) >= 2]
    outside_boundary = QgsGeometry.fromMultiPolylineXY(rings) if rings else QgsGeometry()
    return outside_boundary.intersection(region.buffer(25, 8))


def prepare_ground(
    project: QgsProject,
    feature: dict,
    size: int,
    shared: SharedGround,
    include_ocsge: bool = True,
    ground_settings: Mapping | None = None,
    include_land_mask: bool = True,
) -> PreparedGround:
    """Render ground/context/borders; the inspection-only land mask is optional.

    The default preserves all existing callers. Inline consumers that never
    desaturate inspection furniture can explicitly omit the unused mask.
    """
    extent = QgsRectangle(feature["extent"])
    geometry = QgsGeometry(feature["analytical_geometry"])
    if geometry.isEmpty() or extent.isEmpty():
        raise ValueError("Map-ready feature has empty analytical geometry or extent")
    context_land_layer, context_geometry = shared.context_layer, shared.context_geometry
    territory_kind = feature["territory"]["kind"]
    territory_geometry = QgsGeometry(feature.get("geometry", geometry))
    territory_extends_beyond_analytical_perimeter = not territory_geometry.isGeosEqual(geometry)
    boundary = make_memory_layer("Territoire · limite", fill=False)
    outside_mask = make_memory_layer("Contexte · hors territoire", fill=True)
    outside_ground = make_memory_layer("Contexte · papier hors territoire", fill=True)
    outside_ground.renderer().symbol().setColor(QColor(PAPER))
    outside_ground.renderer().symbol().setOpacity(1.0)
    frontier = make_frontier_layer()

    if territory_kind != "region":
        replace_memory_geometry(boundary, territory_geometry, allow_empty=True)
    region_geometry = feature.get("region_geometry")
    if region_geometry is not None:
        replace_memory_geometry(frontier, shared.frontier_for(region_geometry), allow_empty=True)

    outside = QgsGeometry.fromRect(extent).difference(geometry)
    outside_land = outside.intersection(context_geometry)
    outside_polygon = _polygon_only(outside_land)
    replace_memory_geometry(outside_ground, outside_polygon, allow_empty=True)
    replace_memory_geometry(outside_mask, outside_polygon, allow_empty=True)

    temporary_layers = (boundary, outside_mask, outside_ground, frontier)
    for layer in temporary_layers:
        project.addMapLayer(layer)
    try:
        ground_settings = ground_settings or {}
        expected_surface = "ocsge-selected-cs" if include_ocsge else "paper-only"
        surface_key = "inspection_surface" if include_ocsge else "inline_surface"
        if ground_settings.get(surface_key, expected_surface) != expected_surface:
            raise ValueError(f"Unsupported {surface_key} ground setting: {ground_settings.get(surface_key)!r}")
        water_setting = ground_settings.get("water", "sea-colour")
        water_colour = sea_colour() if water_setting == "sea-colour" else str(water_setting)
        background = QColor(water_colour)
        if not background.isValid():
            raise ValueError(f"Invalid ground water colour: {water_colour!r}")
        ground = render_layers(
            project,
            extent,
            [outside_ground, *(shared.ocsge_layers if include_ocsge else ()), context_land_layer],
            background,
            size,
        )
        paper_texture(ground, shared.texture, geometry, extent)

        boundaries = render_layers(
            project, extent, [frontier, boundary, outside_mask], QColor(0, 0, 0, 0), size
        )
        if territory_kind == "region":
            border_layers = [frontier]
        elif territory_extends_beyond_analytical_perimeter:
            border_layers = [frontier, boundary]
        else:
            border_layers = [boundary]
        territory_border = render_layers(
            project, extent, border_layers, QColor(0, 0, 0, 0), size
        )
        land_mask = geometry_mask(context_geometry, extent, size) if include_land_mask else None
        return PreparedGround(ground, boundaries, territory_border, outside_land, land_mask, extent)
    finally:
        for layer in temporary_layers:
            if project.mapLayer(layer.id()) is not None:
                project.removeMapLayer(layer.id())


def apply_inline_mask(
    ground: QImage,
    border: QImage,
    analytical_geometry: QgsGeometry,
    extent: QgsRectangle,
) -> QImage:
    """Clip a separately rendered inline map to its analytical polygon."""
    from qgis.PyQt.QtGui import QPainter

    size = ground.width()
    mask = QImage(size, size, QImage.Format.Format_RGBA8888)
    mask.fill(Qt.GlobalColor.transparent)
    painter = QPainter(mask)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setPen(Qt.PenStyle.NoPen)
    painter.setBrush(QColor("white"))
    painter.drawPath(geometry_pixel_path(analytical_geometry, extent, size, size))
    painter.end()
    result = ground.copy().convertToFormat(QImage.Format.Format_RGBA8888)
    painter = QPainter(result)
    painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_DestinationIn)
    painter.drawImage(0, 0, mask)
    painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)
    painter.drawImage(0, 0, border)
    painter.end()
    # Reapply the analytic mask after adding the border so no antialiased stroke
    # can leak beyond the approved inline cutout.
    painter = QPainter(result)
    painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_DestinationIn)
    painter.drawImage(0, 0, mask)
    painter.end()
    return result


def apply_inline_shadow(image: QImage, settings: Mapping | None = None) -> QImage:
    """Add the approved low-opacity paper-cutout shadow without filling its exterior."""
    rgba = image.convertToFormat(QImage.Format.Format_RGBA8888)
    alpha = pixels(rgba)[:, :, 3].astype(np.float32) / 255.0
    settings = settings or {"blur_radius_px": INLINE_SHADOW_BLUR_RADIUS_PX,
        "sigma_px": INLINE_SHADOW_SIGMA_PX, "offset_px": {"y": INLINE_SHADOW_OFFSET_Y_PX},
        "opacity": INLINE_SHADOW_OPACITY}
    radius = int(settings["blur_radius_px"])
    sigma = float(settings["sigma_px"])
    offset = int(settings["offset_px"]["y"])
    opacity = float(settings["opacity"])
    if radius < 0 or sigma <= 0 or offset < 0 or not 0 <= opacity <= 1:
        raise ValueError("Inline shadow settings are outside their valid ranges")
    offsets = np.arange(-radius, radius + 1)
    kernel = np.exp(-(offsets ** 2) / (2 * sigma ** 2))
    kernel /= kernel.sum()
    blurred = np.apply_along_axis(lambda line: np.convolve(line, kernel, mode="same"), 1, alpha)
    blurred = np.apply_along_axis(lambda line: np.convolve(line, kernel, mode="same"), 0, blurred)
    shifted = np.zeros_like(blurred)
    if offset:
        shifted[offset:] = blurred[:-offset]
    else:
        shifted[:] = blurred

    result = QImage(rgba.size(), QImage.Format.Format_RGBA8888)
    result.fill(Qt.GlobalColor.transparent)
    pixels(result)[:, :, 3] = np.rint(shifted * opacity * 255).astype(np.uint8)
    painter = QPainter(result)
    painter.drawImage(0, 0, rgba)
    painter.end()
    return result
