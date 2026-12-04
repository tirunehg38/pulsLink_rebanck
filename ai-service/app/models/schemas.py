from datetime import datetime
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field, field_validator

VALID_BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
VALID_BLOOD_COMPONENTS = ["whole_blood", "red_blood_cells", "platelets", "plasma", "cryoprecipitate"]
VALID_URGENCIES = ["low", "medium", "high", "critical"]

class HistoricalEmergencyRequest(BaseModel):
    alert_id: Optional[str] = None
    blood_type: str
    blood_component: str = "whole_blood"
    units_needed: int = Field(gt=0, description="Number of units requested")
    urgency: Optional[str] = "medium"
    created_at: str = Field(description="ISO 8601 creation timestamp")

    @field_validator("blood_type")
    @classmethod
    def validate_blood_type(cls, v: str) -> str:
        clean = v.strip().upper()
        if clean not in VALID_BLOOD_TYPES:
            raise ValueError(f"Invalid blood type: {v}. Must be one of {VALID_BLOOD_TYPES}")
        return clean

    @field_validator("blood_component")
    @classmethod
    def validate_blood_component(cls, v: str) -> str:
        clean = v.strip().lower()
        if clean not in VALID_BLOOD_COMPONENTS:
            clean = "whole_blood"
        return clean

class InventoryItem(BaseModel):
    blood_type: str
    blood_component: str = "whole_blood"
    units_available: int = Field(ge=0, default=0)

    @field_validator("blood_type")
    @classmethod
    def validate_blood_type(cls, v: str) -> str:
        clean = v.strip().upper()
        if clean not in VALID_BLOOD_TYPES:
            raise ValueError(f"Invalid blood type: {v}")
        return clean

class ExpectedIncomingItem(BaseModel):
    blood_type: str
    blood_component: str = "whole_blood"
    units_expected: int = Field(ge=0, default=0)

class StockReservationItem(BaseModel):
    blood_type: str
    blood_component: str = "whole_blood"
    units_reserved: int = Field(ge=0, default=0)

class PredictionRequest(BaseModel):
    hospital_id: str
    forecast_days: int = Field(default=7, description="Forecast period in days: 7 or 14")
    historical_requests: List[HistoricalEmergencyRequest] = Field(default_factory=list)
    inventory: List[InventoryItem] = Field(default_factory=list)
    expected_incoming: List[ExpectedIncomingItem] = Field(default_factory=list)
    stock_reservations: List[StockReservationItem] = Field(default_factory=list)

    @field_validator("forecast_days")
    @classmethod
    def validate_forecast_days(cls, v: int) -> int:
        if v not in (7, 14):
            raise ValueError("forecast_days must be either 7 or 14.")
        return v

class DailyForecast(BaseModel):
    day_offset: int
    date: str
    predicted_units: float

class UncertaintyInterval(BaseModel):
    lower: float
    upper: float
    standard_error: float
    confidence_level: float = 0.95

class ModelEvaluationMetric(BaseModel):
    mae: float
    rmse: float
    sample_count: int

class ModelInfo(BaseModel):
    model_type: str
    baseline_model: str
    is_ml_used: bool
    chronological_validation: Optional[Dict[str, Any]] = None

class ShortageRiskInfo(BaseModel):
    risk_level: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    risk_score: float = Field(ge=0.0, le=1.0)
    usable_inventory: int
    expected_incoming: int
    stock_reservations: int
    net_available: int
    projected_shortage: int
    status_label: str

class GroupComponentForecast(BaseModel):
    blood_type: str
    blood_component: str
    forecast_days: int
    predicted_demand: float
    seven_day_predicted_demand: float
    fourteen_day_predicted_demand: float
    daily_forecasts: List[DailyForecast]
    data_sufficiency: Literal["sufficient", "insufficient"]
    sufficiency_reason: Optional[str] = None
    historical_sample_count: int
    uncertainty: UncertaintyInterval
    shortage_risk: ShortageRiskInfo
    model_info: ModelInfo
    recommended_actions: List[str]

class HospitalDemandPredictionResponse(BaseModel):
    hospital_id: str
    forecast_days: int
    generated_at: str
    seven_day_total_predicted_demand: float
    fourteen_day_total_predicted_demand: float
    overall_shortage_risk: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    overall_risk_score: float
    data_sufficiency: Literal["sufficient", "insufficient"]
    group_forecasts: List[GroupComponentForecast]
    global_recommendations: List[str]
    advisory_disclaimer: str = (
        "Recommendations and forecasts are advisory decision-support estimates. "
        "Hospital clinical staff make all final medical triage and dispatch decisions."
    )

# ─────────────────────────────────────────────────────────────────────────────
# Regional Intelligence & Inter-Hospital Dispatch Optimization Schemas
# ─────────────────────────────────────────────────────────────────────────────

class HospitalAlertInput(BaseModel):
    alert_id: Optional[str] = None
    blood_type: str
    blood_component: str = "whole_blood"
    units_needed: int = Field(ge=0, default=0)
    units_fulfilled: int = Field(ge=0, default=0)
    urgency: Optional[str] = "medium"
    status: Optional[str] = "pending"
    created_at: Optional[str] = None

class EligibleDonorNodeInput(BaseModel):
    donor_id: str
    blood_type: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None

class HospitalNodeInput(BaseModel):
    id: str
    name: str
    facility_type: str = "hospital"
    parent_facility_id: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    verified: bool = True
    status: str = "active"
    inventory: List[InventoryItem] = Field(default_factory=list)
    expiring_soon_units: Dict[str, int] = Field(default_factory=dict)
    scheduled_voluntary_units: Dict[str, int] = Field(default_factory=dict)
    active_alerts: List[HospitalAlertInput] = Field(default_factory=list)
    historical_requests: List[HistoricalEmergencyRequest] = Field(default_factory=list)

class RegionalIntelligenceRequest(BaseModel):
    region_name: str = "Bahir Dar"
    hospitals: List[HospitalNodeInput] = Field(default_factory=list)
    eligible_donors: List[EligibleDonorNodeInput] = Field(default_factory=list)
    forecast_horizons: List[int] = Field(default=[1, 3, 7])
    minimum_safety_reserve: int = Field(default=2, ge=0)

class HospitalBloodDemandForecast(BaseModel):
    hospital_id: str
    hospital_name: str
    blood_type: str
    blood_component: str = "whole_blood"
    current_stock: int
    predicted_demand_24h: float
    predicted_demand_3d: float
    predicted_demand_7d: float
    predicted_shortage_24h: int
    predicted_shortage_3d: int
    predicted_shortage_7d: int
    estimated_time_to_shortage_hours: Optional[float] = None
    risk_level: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    risk_score: float = Field(ge=0.0, le=1.0)
    confidence: Literal["high", "medium", "low"]
    data_sufficiency: Literal["sufficient", "insufficient"]
    ai_explanation: str
    recommended_action: str

class SmartTransferRecommendation(BaseModel):
    id: str
    destination_hospital_id: str
    destination_hospital_name: str
    source_hospital_id: str
    source_hospital_name: str
    blood_type: str
    blood_component: str = "whole_blood"
    recommended_units: int = Field(gt=0)
    distance_km: float
    estimated_travel_minutes: int
    source_available_before: int
    source_remaining_after: int
    urgency: Literal["low", "medium", "high", "critical"] = "medium"
    priority_rank: int
    rationale: str
    is_external_or_donor_needed: bool = False
    is_expiry_rescue: bool = False

class DonorMobilizationCampaign(BaseModel):
    id: str
    target_facility_id: str
    target_facility_name: str
    target_facility_type: str = "mini_blood_bank"
    blood_type: str
    projected_shortage_units: int = Field(gt=0)
    recommended_donors_count: int = Field(ge=0)
    candidate_donor_ids: List[str] = Field(default_factory=list)
    nearest_donor_distance_km: Optional[float] = None
    urgency: Literal["low", "medium", "high", "critical"] = "high"
    rationale: str
    status: str = "recommended"

class RegionalOverviewKPIs(BaseModel):
    total_hospitals_analyzed: int
    critical_shortage_count: int
    high_risk_facilities_count: int
    predicted_regional_demand_24h: float
    predicted_regional_demand_3d: float
    predicted_regional_demand_7d: float
    total_available_units: int
    net_regional_status: Literal["SURPLUS", "BALANCED", "DEFICIT", "CRITICAL_DEFICIT"]
    regional_shortage_score: float = Field(ge=0.0, le=100.0)
    critical_blood_types: List[str] = Field(default_factory=list)
    recommended_transfers_count: int = 0
    donor_campaigns_count: int = 0
    expiry_rescue_transfers_count: int = 0

class RegionalIntelligenceResponse(BaseModel):
    generated_at: str
    region_name: str
    overview: RegionalOverviewKPIs
    hospital_predictions: List[HospitalBloodDemandForecast]
    transfer_recommendations: List[SmartTransferRecommendation]
    donor_mobilization_campaigns: List[DonorMobilizationCampaign] = Field(default_factory=list)
    advisory_disclaimer: str = (
        "AI Regional Intelligence provides decision support for network administrators. "
        "All blood transfers require administrative review and verification before physical dispatch."
    )
