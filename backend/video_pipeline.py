"""Sample local clips and derive photometric and track-based screening evidence."""

from collections import Counter
from datetime import datetime, timedelta, timezone
from math import isfinite
from pathlib import Path

import cv2
import numpy as np

TARGETS = {
    "person",
    "motorcycle",
    "car",
    "bus",
    "truck",
    "cow",
    "horse",
    "sheep",
    "bicycle",
}
VULNERABLE = {"person", "bicycle", "motorcycle"}
ANIMALS = {"cow", "horse", "sheep"}


def photometry(frame):
    luma = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)[:, :, 0]
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    dark = float(np.mean(luma < 45))
    glare = float(np.mean((hsv[:, :, 2] > 245) & (hsv[:, :, 1] < 65)))
    patches = [
        part
        for band in np.array_split(luma, 4, axis=0)
        for part in np.array_split(band, 4, axis=1)
        if part.size
    ]
    contrast = float(np.mean([patch.std() for patch in patches]))
    score = 100 * (
        1 - min(1, 0.55 * dark + 0.25 * glare + 0.2 * (1 - min(1, contrast / 60)))
    )
    return {
        "luminance": round(float(luma.mean()), 2),
        "underexposure": round(dark, 4),
        "glare": round(glare, 4),
        "contrast": round(contrast, 2),
        "blur": round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2),
        "visibility": round(score, 1),
    }


def detections(model, frame):
    boxes = model.track(
        frame, persist=True, tracker="bytetrack.yaml", conf=0.3, verbose=False
    )[0].boxes
    if boxes is None:
        return []
    return [
        {
            "label": model.names[int(label)],
            "track": int(track) if track >= 0 else None,
            "confidence": round(float(score), 3),
            "box": list(map(int, coords)),
        }
        for label, track, score, coords in zip(
            boxes.cls.cpu().tolist(),
            boxes.id.cpu().tolist() if boxes.id is not None else [-1] * len(boxes),
            boxes.conf.cpu().tolist(),
            boxes.xyxy.cpu().tolist(),
        )
        if isfinite(label)
        and model.names.get(int(label)) in TARGETS
        and isfinite(track)
        and isfinite(score)
        and 0 <= score <= 1
        and len(coords) == 4
        and all(isfinite(value) for value in coords)
        and coords[0] < coords[2]
        and coords[1] < coords[3]
    ]


def candidate(tracks, shape, pair_history):
    height, width = shape[:2]
    roi = [
        (t, (t["box"][0] + t["box"][2]) / (2 * width), t["box"][3] / height)
        for t in tracks
    ]
    roi = [(t, x, y) for t, x, y in roi if 0.2 <= x <= 0.8 and 0.55 <= y <= 0.98]
    active = {}
    flag = False
    for i, (a, x, y) in enumerate(roi):
        for b, u, v in roi[i + 1 :]:
            if a["track"] is None or b["track"] is None or a["track"] == b["track"]:
                continue
            distance = float(np.hypot(x - u, y - v))
            key = tuple(sorted([a["track"], b["track"]]))
            previous = pair_history.get(key, (0, distance))
            count = previous[0] + 1
            active[key] = count, distance
            flag |= count >= 3 and (
                distance < 0.075 or (previous[1] - distance > 0.025 and distance < 0.14)
            )
    return roi, active, flag


def analyse(
    path: Path,
    fps: int,
    capture: datetime,
    track,
    model_path: Path | None,
    redact: bool,
    evidence_dir: Path,
    progress,
    cutoff: int = 55,
):
    model = None
    if model_path:
        from ultralytics import YOLO

        model = YOLO(str(model_path))
    video = cv2.VideoCapture(str(path))
    base_fps = float(video.get(cv2.CAP_PROP_FPS))
    frames = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    if not video.isOpened() or not np.isfinite(base_fps) or base_fps <= 0:
        video.release()
        raise ValueError("Video codec or frame rate is unreadable.")
    frame_number, sampled = 0, 0
    pairs, saved = {}, []
    sums, counts = Counter(), Counter()
    track_ids = set()
    next_sample = 0.0
    last_candidate = -100
    try:
        while sampled < 6000:
            ok, image = video.read()
            if not ok:
                break
            offset = frame_number / base_fps
            frame_number += 1
            if offset + 1e-8 < next_sample:
                continue
            next_sample = (int(offset * fps + 1e-7) + 1) / fps
            sampled += 1
            image = (
                cv2.resize(
                    image, (960, max(1, round(image.shape[0] * 960 / image.shape[1])))
                )
                if image.shape[1] > 960
                else image
            )
            stats = photometry(image)
            sums.update(stats)
            objects = detections(model, image) if model else []
            counts.update(t["label"] for t in objects)
            track_ids.update(t["track"] for t in objects if t["track"] is not None)
            roi, pairs, possible = candidate(objects, image.shape, pairs)
            labels = {obj["label"] for obj, _, _ in roi}
            stats.update(
                roi_occupancy=len(roi),
                vulnerable=len(labels & VULNERABLE),
                animals=len(labels & ANIMALS),
            )
            instant = capture + timedelta(seconds=offset)
            ist_hour = (instant + timedelta(hours=5, minutes=30)).hour
            finding = (
                "POTENTIAL CONFLICT CANDIDATE"
                if possible
                else "Night photometric concern"
                if not 6 <= ist_hour < 18 and stats["visibility"] < cutoff
                else "Sampled evidence"
            )
            flagged = finding != "Sampled evidence" and offset - last_candidate >= 2
            if len(saved) < 150 and (
                flagged or sampled == 1 or sampled % (5 * fps) == 0
            ):
                if flagged:
                    last_candidate = offset
                else:
                    finding = "Sampled evidence"
                location = track.locate(
                    instant.replace(tzinfo=timezone.utc).timestamp()
                )
                output = image.copy()
                if redact:
                    tiny = cv2.resize(
                        output,
                        (max(1, output.shape[1] // 26), max(1, output.shape[0] // 26)),
                    )
                    output = cv2.resize(
                        tiny,
                        (output.shape[1], output.shape[0]),
                        interpolation=cv2.INTER_NEAREST,
                    )
                for obj in objects:
                    x, y, u, v = obj["box"]
                    cv2.rectangle(output, (x, y), (u, v), (220, 160, 30), 2)
                    cv2.putText(
                        output,
                        f"{obj['label']} #{obj['track']}",
                        (x, max(15, y - 3)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.45,
                        (220, 190, 60),
                        1,
                    )
                filename = f"{sampled}.jpg"
                if not cv2.imwrite(str(evidence_dir / filename), output):
                    raise OSError("Evidence image could not be stored.")
                saved.append(
                    dict(
                        timestamp=instant,
                        offset_seconds=round(offset, 3),
                        metrics=stats,
                        positioning=location,
                        tracks=objects,
                        finding=finding,
                        confidence=max(
                            (t["confidence"] for t in objects), default=0.65
                        ),
                        disk_name=filename,
                        engine="OpenCV + YOLOv8n / ByteTrack" if model else "OpenCV",
                    )
                )
            if sampled % 20 == 0:
                progress(min(98, round(100 * frame_number / max(1, frames))))
    finally:
        video.release()
    if not sampled:
        raise ValueError("Clip contains no readable frames.")
    return saved, {
        "sampled_frames": sampled,
        "duration_seconds": round(frame_number / base_fps, 2),
        "detection_count": sum(counts.values()),
        "classes": dict(counts),
        "track_count": len(track_ids),
        "metrics": {key: round(v / sampled, 3) for key, v in sums.items()},
        "inference": "COMPLETED" if model else "MODEL_UNAVAILABLE",
        "sample_fps": min(fps, base_fps),
        "sample_capped": sampled == 6000,
        "source": "VIDEO_INFERENCE",
    }
