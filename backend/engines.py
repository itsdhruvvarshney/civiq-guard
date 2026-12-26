"""Evidence-first road analysis engines used by the CIVIQ GUARD proof of concept."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import cv2
import numpy as np

RISK_WEIGHTS = {
    "hazard": 0.30,
    "visibility": 0.25,
    "geometry": 0.20,
    "exposure": 0.15,
    "local_evidence": 0.10,
}


def calculate_risk_score(components: dict[str, float]) -> float:
    """Return the configurable 0-100 priority score from the project specification."""
    return round(sum(float(components[key]) * weight for key, weight in RISK_WEIGHTS.items()), 2)


def menger_radius(
    p1: tuple[float, float], p2: tuple[float, float], p3: tuple[float, float]
) -> float | None:
    """Calculate a local curve radius for three metric-coordinate points."""
    a = math.dist(p1, p2)
    b = math.dist(p2, p3)
    c = math.dist(p1, p3)
    twice_area = abs((p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]))
    if twice_area < 1e-6:
        return None
    area = twice_area / 2.0
    return (a * b * c) / (4.0 * area)


def analyse_visibility_video(
    video_path: str | Path, sample_every_seconds: float = 1.0, max_samples: int = 120
) -> dict[str, Any]:
    """Measure photometric indicators on sampled frames; this is not sight-distance certification."""
    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise ValueError(
            "The uploaded file could not be opened as a video. Check its codec and file integrity."
        )
    fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration = frame_count / fps if fps > 0 else None
    step = max(1, int(round(fps * sample_every_seconds))) if fps > 0 else 1
    measurements: list[dict[str, float]] = []
    frame_index = 0
    sampled = 0
    try:
        while sampled < max_samples:
            ok, frame = capture.read()
            if not ok:
                break
            if frame_index % step == 0:
                lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
                hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                luminance = lab[:, :, 0].astype(np.float32)
                brightness = hsv[:, :, 2]
                saturation = hsv[:, :, 1]
                blur_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                measurements.append(
                    {
                        "mean_luminance": float(np.mean(luminance)),
                        "underexposure_ratio": float(np.mean(luminance < 45)),
                        "glare_ratio": float(np.mean((brightness > 245) & (saturation < 65))),
                        "local_contrast": float(np.std(luminance)),
                        "laplacian_variance": blur_variance,
                    }
                )
                sampled += 1
            frame_index += 1
    finally:
        capture.release()
    if not measurements:
        raise ValueError("No readable video frames were found.")
    keys = measurements[0].keys()
    averages = {key: round(float(np.mean([row[key] for row in measurements])), 4) for key in keys}
    # A transparent indicator for comparison within this clip; not a calibrated safety threshold.
    visibility_indicator = round(
        100
        * (
            1
            - min(
                1,
                0.55 * averages["underexposure_ratio"]
                + 0.25 * averages["glare_ratio"]
                + 0.20 * (1 - min(1, averages["local_contrast"] / 60)),
            )
        ),
        1,
    )
    return {
        "engine": "OpenCV photometric screening",
        "sampled_frames": sampled,
        "video": {
            "width": width,
            "height": height,
            "fps": round(fps, 2),
            "duration_seconds": round(duration, 2) if duration is not None else None,
        },
        "metrics": averages,
        "visibility_indicator_0_100": visibility_indicator,
        "interpretation": "Photometric screening indicator only. Not measured visibility distance, stopping sight distance, or a certified road-safety rating.",
        "limitations": [
            "Whole-frame metrics are used until a road-region mask is supplied.",
            "Thresholds need camera-specific calibration and labelled test clips.",
            "Camera exposure, shadows, weather, and headlights can affect the measurements.",
        ],
    }


def screen_geojson_curves(geojson: dict[str, Any]) -> dict[str, Any]:
    """Screen LineString / MultiLineString GeoJSON for candidate bends.

    Coordinates are converted to a local equirectangular metric plane for this small-area
    screening operation. Results are candidates, not surveyed road geometry.
    """
    features = geojson.get("features", []) if geojson.get("type") == "FeatureCollection" else [geojson]
    candidates = []
    processed = 0
    for feature_index, feature in enumerate(features):
        geom = feature.get("geometry") or {}
        lines = []
        if geom.get("type") == "LineString":
            lines = [geom.get("coordinates", [])]
        elif geom.get("type") == "MultiLineString":
            lines = geom.get("coordinates", [])
        for line_index, coords in enumerate(lines):
            if len(coords) < 3:
                continue
            lat0 = math.radians(sum(float(c[1]) for c in coords) / len(coords))
            metric = [(float(c[0]) * 111320 * math.cos(lat0), float(c[1]) * 110540) for c in coords]
            # Each interior vertex is the centre of one triplet.
            for i in range(0, len(metric) - 2):
                radius = menger_radius(metric[i], metric[i + 1], metric[i + 2])
                if radius is None or not math.isfinite(radius):
                    continue
                processed += 1
                if radius < 120:
                    candidates.append(
                        {
                            "feature_index": feature_index,
                            "line_index": line_index,
                            "point_index": i + 1,
                            "estimated_radius_m": round(radius, 1),
                            "classification": "POTENTIAL SHARP CURVE"
                            if radius < 80
                            else "CURVE CANDIDATE",
                            "status": "FIELD SURVEY REQUIRED",
                        }
                    )
    return {
        "processed_triplets": processed,
        "candidate_count": len(candidates),
        "candidates": candidates[:500],
        "notice": "OpenStreetMap/GeoJSON geometry is screening evidence only. Verify road geometry, superelevation, friction, sight distance, and applicable standards in the field.",
    }


def analyse_road_users_with_yolo(
    video_path: str | Path,
    model_path: str | Path,
    sample_every_seconds: float = 0.5,
    confidence: float = 0.25,
    max_samples: int = 240,
) -> dict[str, Any]:
    """Run local YOLO inference with ByteTrack when optional dependencies and weights exist."""
    model_file = Path(model_path)
    if not model_file.exists():
        raise FileNotFoundError(f"YOLO weights not found at {model_file}")
    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise RuntimeError(
            "Optional dependency missing. Install it with: pip install ultralytics"
        ) from exc

    model = YOLO(str(model_file))
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError("The uploaded file could not be opened as a video.")
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
    step = max(1, int(round(fps * sample_every_seconds))) if fps > 0 else 1
    class_counts: dict[str, int] = {}
    unique_track_ids: set[int] = set()
    sampled = 0
    frames_with_detections = 0
    frame_index = 0
    try:
        while sampled < max_samples:
            ok, frame = cap.read()
            if not ok:
                break
            if frame_index % step == 0:
                results = model.track(
                    frame,
                    persist=True,
                    tracker="bytetrack.yaml",
                    conf=confidence,
                    verbose=False,
                )
                sampled += 1
                if results:
                    boxes = results[0].boxes
                    if boxes is not None and len(boxes) > 0:
                        frames_with_detections += 1
                        class_ids = boxes.cls.cpu().numpy().astype(int).tolist()
                        for class_id in class_ids:
                            label = str(model.names.get(class_id, class_id))
                            class_counts[label] = class_counts.get(label, 0) + 1
                        if boxes.id is not None:
                            unique_track_ids.update(
                                int(track_id) for track_id in boxes.id.cpu().numpy().tolist()
                            )
            frame_index += 1
    finally:
        cap.release()
    return {
        "engine": "Ultralytics YOLO + ByteTrack",
        "weights": model_file.name,
        "sampled_frames": sampled,
        "frames_with_detections": frames_with_detections,
        "detection_counts_by_class": dict(sorted(class_counts.items())),
        "unique_track_ids": len(unique_track_ids),
        "unique_track_ids_note": "Track IDs are counted across this clip; an independent audit-run deduplication policy is still required.",
        "confidence_threshold": confidence,
        "tracker": "ByteTrack",
        "notice": "Model detections require validation against labelled Indian-road footage. Detections are not verified near-misses, collision predictions, or exact speed measurements.",
    }
