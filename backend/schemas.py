from pydantic import BaseModel, Field

class InterventionUpdate(BaseModel):
    status: str | None = None
    quantity: int | None = Field(default=None, ge=0, le=10000)
    unit_cost_inr: float | None = Field(default=None, ge=0, le=100000000)

class SOSCreate(BaseModel):
    segment_id: str | None = None
    severity: str = "HIGH"
    location_label: str = "Location not verified"
    details: str = "Manual SOS test event"

class IncidentUpdate(BaseModel):
    status: str

class RiskComponents(BaseModel):
    hazard: float = Field(ge=0, le=100)
    visibility: float = Field(ge=0, le=100)
    geometry: float = Field(ge=0, le=100)
    exposure: float = Field(ge=0, le=100)
    local_evidence: float = Field(ge=0, le=100)
    confidence: float = Field(ge=0, le=100)
