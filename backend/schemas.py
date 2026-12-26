from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class InterventionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    status: str | None = None
    quantity: int | None = Field(default=None, ge=0, le=10000)
    unit_cost_inr: float | None = Field(default=None, ge=0, le=100000000)


class SOSCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    segment_id: str | None = None
    severity: Literal["HIGH", "MEDIUM", "LOW"] = "HIGH"
    location_label: str = Field(default="Location not verified", max_length=180)
    details: str = Field(default="Manual SOS test event", min_length=1, max_length=1200)


class IncidentUpdate(BaseModel):
    model_config=ConfigDict(extra="forbid")
    status: str


class RiskComponents(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    hazard: float = Field(ge=0, le=100)
    visibility: float = Field(ge=0, le=100)
    geometry: float = Field(ge=0, le=100)
    exposure: float = Field(ge=0, le=100)
    local_evidence: float = Field(ge=0, le=100)
    confidence: float = Field(ge=0, le=100)
