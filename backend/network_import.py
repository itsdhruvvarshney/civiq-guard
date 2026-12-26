"""Turn operator-supplied, attributed road linework into auditable segments."""

from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .assessments import recalculate
from .database import DEMO, get_db
from .gis import validate
from .models import Segment

router = APIRouter()


class RoadImport(BaseModel):
    corridor: str = Field(min_length=2, max_length=100)
    category: str = Field(min_length=2, max_length=50)
    attribution: str = Field(min_length=3, max_length=180)
    geometry: dict


@router.post("/geometry/roads", status_code=201)
def register(payload: RoadImport, db: Session = Depends(get_db)):
    if DEMO:
        raise HTTPException(403, "Use a private workspace to register reference roads.")
    geometry = payload.geometry
    validate(geometry)
    features = geometry.get("features", [geometry])
    if len(features) > 200:
        raise HTTPException(422, "Register up to 200 road features per batch.")
    from math import cos, hypot, radians

    segments = []
    chainage = 0
    for item in features:
        geom = item["geometry"]
        lines = (
            [geom["coordinates"]]
            if geom["type"] == "LineString"
            else geom["coordinates"]
        )
        for coords in lines:
            points = [p[:2] for p in coords]
            length = sum(
                hypot((x - u) * 111.32 * cos(radians(y)), (y - v) * 110.54)
                for (x, y), (u, v) in zip(points, points[1:])
            )
            if length <= 0:
                raise HTTPException(422, "Every segment needs non-zero length.")
            name = (
                (item.get("properties") or {}).get("name")
                if isinstance(item.get("properties"), dict)
                else None
            )
            row = Segment(
                id="REF-" + uuid4().hex[:20],
                run_id=db.info["run"],
                source="OPEN_MAP_REFERENCE",
                road=str(name or payload.corridor)[:120],
                corridor=payload.corridor,
                category=payload.category,
                coordinates=points,
                km_start=round(chainage, 3),
                km_end=round(chainage + length, 3),
                length_km=round(length, 3),
                risk_score=0,
                risk_level="UNASSESSED",
                confidence=0,
                geometry_status=payload.attribution + " · field survey required",
            )
            chainage += length
            db.add(row)
            db.flush()
            recalculate(db, row)
            segments.append(row.id)
    db.commit()
    return {"segments": segments}
