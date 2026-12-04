import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.config import AI_SERVICE_SECRET_KEY
from app.services.regional_intelligence import RegionalIntelligenceService, haversine_distance_km
from app.models.schemas import RegionalIntelligenceRequest, HospitalNodeInput, InventoryItem, HospitalAlertInput, EligibleDonorNodeInput

client = TestClient(app)

def test_haversine_distance_km():
    # Felege Hiwot Hospital (~11.5936, 37.3908) to Gambi Hospital (~11.5850, 37.3820)
    dist = haversine_distance_km(11.5936, 37.3908, 11.5850, 37.3820)
    assert 0.5 <= dist <= 2.5

def test_regional_intelligence_analysis_and_transfers():
    # Setup test hospitals:
    # Hospital 1: Felege Hiwot - Critical Shortage of B+ (0 units stock, 1 urgent alert of 4 units)
    # Hospital 2: Gambi Hospital - Surplus of B+ (10 units stock, 0 alerts)
    # Hospital 3: Tibebe Ghion - Has O- (6 units)

    h1 = HospitalNodeInput(
        id="hosp-1-felege",
        name="Felege Hiwot Hospital",
        latitude=11.5936,
        longitude=37.3908,
        verified=True,
        status="active",
        inventory=[
            InventoryItem(blood_type="B+", units_available=0),
            InventoryItem(blood_type="O+", units_available=5)
        ],
        active_alerts=[
            HospitalAlertInput(
                alert_id="alert-1",
                blood_type="B+",
                units_needed=4,
                units_fulfilled=0,
                urgency="critical",
                status="matching"
            )
        ],
        historical_requests=[]
    )

    h2 = HospitalNodeInput(
        id="hosp-2-gambi",
        name="Gambi Hospital",
        latitude=11.5850,
        longitude=37.3820,
        verified=True,
        status="active",
        inventory=[
            InventoryItem(blood_type="B+", units_available=10),
            InventoryItem(blood_type="A+", units_available=4)
        ],
        active_alerts=[],
        historical_requests=[]
    )

    req = RegionalIntelligenceRequest(
        region_name="Bahir Dar",
        hospitals=[h1, h2],
        minimum_safety_reserve=2
    )

    response = RegionalIntelligenceService.analyze_region(req)

    assert response.region_name == "Bahir Dar"
    assert response.overview.total_hospitals_analyzed == 2
    assert response.overview.critical_shortage_count >= 1
    assert "B+" in response.overview.critical_blood_types

    # Find Felege Hiwot B+ prediction
    felege_b_pos = next(
        f for f in response.hospital_predictions 
        if f.hospital_id == "hosp-1-felege" and f.blood_type == "B+"
    )
    assert felege_b_pos.risk_level == "CRITICAL"
    assert felege_b_pos.current_stock == 0
    assert felege_b_pos.predicted_shortage_24h >= 4
    assert felege_b_pos.estimated_time_to_shortage_hours == 0.0

    # Verify Transfer Recommendation: Gambi Hospital should be recommended to transfer B+ to Felege Hiwot
    assert len(response.transfer_recommendations) >= 1
    rec = response.transfer_recommendations[0]
    assert rec.destination_hospital_id == "hosp-1-felege"
    assert rec.source_hospital_id == "hosp-2-gambi"
    assert rec.blood_type == "B+"
    assert rec.recommended_units == 4
    # Gambi had 10 units, transfers 4 -> retains 6 units (safe above 2)
    assert rec.source_remaining_after == 6
    assert rec.is_external_or_donor_needed is False
    assert rec.distance_km > 0
    assert rec.estimated_travel_minutes >= 5

def test_external_donor_fallback_when_no_surplus():
    # Hospital with critical shortage but NO other hospital has compatible blood
    h1 = HospitalNodeInput(
        id="hosp-1-alone",
        name="Rural Health Center",
        latitude=11.60,
        longitude=37.40,
        verified=True,
        inventory=[InventoryItem(blood_type="AB-", units_available=0)],
        active_alerts=[
            HospitalAlertInput(alert_id="a1", blood_type="AB-", units_needed=2, units_fulfilled=0)
        ]
    )

    req = RegionalIntelligenceRequest(
        region_name="Bahir Dar",
        hospitals=[h1],
        minimum_safety_reserve=2
    )

    response = RegionalIntelligenceService.analyze_region(req)
    assert len(response.transfer_recommendations) >= 1
    rec = response.transfer_recommendations[0]
    assert rec.is_external_or_donor_needed is True
    assert "Amhara Regional Blood Bank" in rec.source_hospital_name

def test_api_endpoint_regional_intelligence():
    headers = {"X-AI-Service-Key": AI_SERVICE_SECRET_KEY}
    payload = {
        "region_name": "Bahir Dar",
        "hospitals": [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "name": "St. Paul Bahir Dar",
                "latitude": 11.59,
                "longitude": 37.39,
                "verified": True,
                "status": "active",
                "inventory": [
                    {"blood_type": "O+", "units_available": 8},
                    {"blood_type": "A-", "units_available": 0}
                ],
                "active_alerts": [
                    {"blood_type": "A-", "units_needed": 3, "units_fulfilled": 0, "urgency": "critical"}
                ],
                "historical_requests": []
            }
        ]
    }

    res = client.post("/api/predict/regional-intelligence", json=payload, headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["region_name"] == "Bahir Dar"
    assert "overview" in data
    assert "hospital_predictions" in data
    assert "transfer_recommendations" in data
    assert data["overview"]["total_hospitals_analyzed"] == 1


def test_hierarchy_prioritizes_parent_mini_bank_and_central_bank():
    central = HospitalNodeInput(
        id="central-bank-1",
        name="Amhara Central Blood Bank",
        facility_type="central_blood_bank",
        latitude=11.5936,
        longitude=37.3908,
        verified=True,
        inventory=[InventoryItem(blood_type="O-", units_available=10)]
    )
    mini = HospitalNodeInput(
        id="mini-bank-1",
        name="North Mini Blood Bank",
        facility_type="mini_blood_bank",
        parent_facility_id="central-bank-1",
        latitude=11.5960,
        longitude=37.3930,
        verified=True,
        inventory=[InventoryItem(blood_type="O-", units_available=10)]
    )
    hosp = HospitalNodeInput(
        id="hosp-child-1",
        name="Child Clinic",
        facility_type="hospital",
        parent_facility_id="mini-bank-1",
        latitude=11.5936,
        longitude=37.3908,
        verified=True,
        inventory=[InventoryItem(blood_type="O-", units_available=0)],
        active_alerts=[HospitalAlertInput(alert_id="a-1", blood_type="O-", units_needed=3, units_fulfilled=0, urgency="critical")]
    )
    req = RegionalIntelligenceRequest(region_name="Bahir Dar", hospitals=[central, mini, hosp], minimum_safety_reserve=2)
    res = RegionalIntelligenceService.analyze_region(req)
    assert len(res.transfer_recommendations) >= 1
    rec = res.transfer_recommendations[0]
    assert rec.source_hospital_id == "mini-bank-1"
    assert rec.destination_hospital_id == "hosp-child-1"
    assert rec.is_external_or_donor_needed is False


def test_expiry_rescue_and_proactive_donor_mobilization():
    mini_expiring = HospitalNodeInput(
        id="mini-expiring",
        name="South Mini Blood Bank",
        facility_type="mini_blood_bank",
        latitude=11.5900,
        longitude=37.3900,
        verified=True,
        inventory=[InventoryItem(blood_type="A+", units_available=8)],
        expiring_soon_units={"A+": 3}
    )
    mini_surplus_fresh = HospitalNodeInput(
        id="mini-fresh",
        name="East Mini Blood Bank",
        facility_type="mini_blood_bank",
        latitude=11.5900,
        longitude=37.3900,
        verified=True,
        inventory=[InventoryItem(blood_type="A+", units_available=8)],
        expiring_soon_units={}
    )
    hosp_need = HospitalNodeInput(
        id="hosp-need",
        name="Addis Alem Hospital",
        facility_type="hospital",
        latitude=11.5936,
        longitude=37.3908,
        verified=True,
        inventory=[InventoryItem(blood_type="A+", units_available=0), InventoryItem(blood_type="O-", units_available=0)],
        active_alerts=[
            HospitalAlertInput(alert_id="a-aplus", blood_type="A+", units_needed=2, units_fulfilled=0, urgency="high"),
            HospitalAlertInput(alert_id="a-oneg", blood_type="O-", units_needed=3, units_fulfilled=0, urgency="critical")
        ]
    )
    donors = [
        EligibleDonorNodeInput(donor_id="donor-1", blood_type="O-", latitude=11.5940, longitude=37.3910),
        EligibleDonorNodeInput(donor_id="donor-2", blood_type="O-", latitude=11.6100, longitude=37.4100)
    ]

    req = RegionalIntelligenceRequest(
        region_name="Bahir Dar",
        hospitals=[mini_expiring, mini_surplus_fresh, hosp_need],
        eligible_donors=donors,
        minimum_safety_reserve=2
    )
    res = RegionalIntelligenceService.analyze_region(req)

    # A+ transfer should prioritize the mini bank with expiring units (FIFO wastage prevention)
    a_transfer = next(r for r in res.transfer_recommendations if r.blood_type == "A+")
    assert a_transfer.source_hospital_id == "mini-expiring"
    assert a_transfer.is_expiry_rescue is True
    assert res.overview.expiry_rescue_transfers_count >= 1

    # O- has no surplus anywhere -> should generate proactive donor mobilization campaign with matched O- donors
    oneg_campaign = next(c for c in res.donor_mobilization_campaigns if c.blood_type == "O-")
    assert oneg_campaign.recommended_donors_count == 2
    assert "donor-1" in oneg_campaign.candidate_donor_ids
    assert res.overview.donor_campaigns_count >= 1
