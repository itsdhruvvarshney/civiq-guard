import csv
import io
from bisect import bisect_left
from datetime import datetime, timezone
from xml.etree import ElementTree

from pydantic import AwareDatetime, BaseModel, Field


class Position(BaseModel):
    timestamp: AwareDatetime
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, gt=0, le=10000)
    speed: float | None = Field(default=None, ge=0, le=350)


def parse(raw: bytes, extension: str) -> list[Position]:
    if extension == ".csv":
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        if not {"timestamp", "latitude", "longitude"}.issubset(reader.fieldnames or []):
            raise ValueError("CSV needs timestamp, latitude, longitude.")
        rows = ({key: value for key, value in row.items() if value} for row in reader)
    elif extension == ".gpx":
        if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
            raise ValueError("GPX must contain plain track points.")
        root = ElementTree.fromstring(raw)
        rows = (
            {
                "timestamp": point.findtext("{*}time"),
                "latitude": point.get("lat"),
                "longitude": point.get("lon"),
            }
            for point in root.findall(".//{*}trkpt")
        )
    else:
        raise ValueError("Choose GPS CSV or GPX.")
    points = [Position.model_validate(row) for row in rows]
    if len(points) < 2 or len(points) > 50000:
        raise ValueError("Supply between 2 and 50,000 GPS points.")
    if any(b.timestamp <= a.timestamp for a, b in zip(points, points[1:])):
        raise ValueError(
            "GPS timestamps must be strictly increasing and include a UTC offset."
        )
    return points


class Track:
    def __init__(self, points: list[Position]):
        self.points = points
        self.times = [p.timestamp.timestamp() for p in points]

    def locate(self, instant: float) -> dict | None:
        index = bisect_left(self.times, instant)
        if index < len(self.times) and self.times[index] == instant:
            point = self.points[index]
            return {
                "latitude": point.latitude,
                "longitude": point.longitude,
                "accuracy_m": point.accuracy,
                "method": "Recorded point",
            }
        if not 0 < index < len(self.times):
            return None
        before, after = self.points[index - 1 : index + 1]
        gap = self.times[index] - self.times[index - 1]
        if gap > 15:
            return None
        fraction = (instant - self.times[index - 1]) / gap
        delta = (after.longitude - before.longitude + 180) % 360 - 180
        return {
            "latitude": before.latitude + (after.latitude - before.latitude) * fraction,
            "longitude": (before.longitude + delta * fraction + 180) % 360 - 180,
            "accuracy_m": max(before.accuracy, after.accuracy)
            if before.accuracy and after.accuracy
            else None,
            "method": "Interpolated",
            "gap_seconds": gap,
        }


def utc_naive(value: datetime) -> datetime:
    return value.astimezone(timezone.utc).replace(tzinfo=None)
