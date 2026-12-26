"""Geometry validation shared by ingestion and small-area screening."""

import math

from fastapi import HTTPException


def validate(payload: dict):
    features = payload.get("features") if payload.get("type") == "FeatureCollection" else [payload]
    if not isinstance(features, list) or not features:
        raise HTTPException(422, "Include at least one road feature.")
    vertices = 0
    for feature in features:
        if not isinstance(feature, dict) or feature.get("type") != "Feature":
            raise HTTPException(422, "Expected GeoJSON road features.")
        geom = feature.get("geometry")
        if not isinstance(geom, dict) or geom.get("type") not in ("LineString", "MultiLineString"):
            raise HTTPException(422, "Only road LineString and MultiLineString geometry is supported.")
        lines = geom.get("coordinates")
        if geom["type"] == "LineString":
            lines = [lines]
        if not isinstance(lines, list) or not lines:
            raise HTTPException(422, "Missing road lines.")
        for coords in lines:
            if not isinstance(coords, list) or len(coords) < 2:
                raise HTTPException(422, "A road line needs at least two positions.")
            vertices += len(coords)
            if vertices > 50000:
                raise HTTPException(413, "Screen at most 50,000 vertices per import.")
            for point in coords:
                if (
                    not isinstance(point, list)
                    or len(point) not in (2, 3)
                    or any(
                        type(v) not in (float, int) or abs(v) > 1e8 or not math.isfinite(v)
                        for v in point
                    )
                    or abs(point[0]) > 180
                    or abs(point[1]) > 90
                ):
                    raise HTTPException(422, "Use finite WGS84 longitude and latitude pairs.")
