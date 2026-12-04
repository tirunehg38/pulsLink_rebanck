import math
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Tuple, Optional, Any
import pandas as pd
import numpy as np

from app.models.schemas import (
    VALID_BLOOD_TYPES,
    RegionalIntelligenceRequest,
    RegionalIntelligenceResponse,
    RegionalOverviewKPIs,
    HospitalBloodDemandForecast,
    SmartTransferRecommendation,
    DonorMobilizationCampaign,
    HospitalNodeInput,
    HistoricalEmergencyRequest
)
from app.services.baseline_forecaster import BaselineForecaster

# Canonical Red Blood Cell ABO/Rh Compatibility Matrix
BLOOD_COMPATIBILITY: Dict[str, List[str]] = {
    "O-": ["O-"],
    "O+": ["O-", "O+"],
    "A-": ["O-", "A-"],
    "A+": ["O-", "O+", "A-", "A+"],
    "B-": ["O-", "B-"],
    "B+": ["O-", "O+", "B-", "B+"],
    "AB-": ["O-", "A-", "B-", "AB-"],
    "AB+": ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"]
}

# Fallback Bahir Dar coordinates (City Center near Lake Tana)
DEFAULT_BAHIR_DAR_LAT = 11.5936
DEFAULT_BAHIR_DAR_LON = 37.3908

def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates geodetic distance in kilometers between two GPS coordinates."""
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(R * c, 2)

class RegionalIntelligenceService:
    """
    Regional Blood Network Intelligence & Optimization Engine.
    Processes multi-facility real-time data, forecasts demand across 24h, 3d, and 7d horizons,
    computes Regional Shortage Scores, and formulates prioritized inter-hospital blood transfers.
    """

    @classmethod
    def analyze_region(cls, request: RegionalIntelligenceRequest) -> RegionalIntelligenceResponse:
        now_utc = datetime.now(timezone.utc)
        now_iso = now_utc.isoformat()
        hospitals = request.hospitals
        min_reserve = request.minimum_safety_reserve

        # 1. Structure fast lookups for each hospital: inventory, historical requests, unfulfilled alerts
        hospital_map: Dict[str, HospitalNodeInput] = {h.id: h for h in hospitals}

        # Map: hospital_id -> (blood_type) -> units_available
        inventory_lookup: Dict[str, Dict[str, int]] = {}
        # Map: hospital_id -> (blood_type) -> unfulfilled units
        unfulfilled_lookup: Dict[str, Dict[str, int]] = {}

        for h in hospitals:
            inventory_lookup[h.id] = {bt: 0 for bt in VALID_BLOOD_TYPES}
            unfulfilled_lookup[h.id] = {bt: 0 for bt in VALID_BLOOD_TYPES}

            for item in h.inventory:
                bt = item.blood_type.strip().upper()
                if bt in inventory_lookup[h.id]:
                    inventory_lookup[h.id][bt] += item.units_available

            for alert in h.active_alerts:
                if (alert.status or "pending").lower() in ("pending", "matching"):
                    bt = alert.blood_type.strip().upper()
                    if bt in unfulfilled_lookup[h.id]:
                        remaining = max(0, alert.units_needed - alert.units_fulfilled)
                        unfulfilled_lookup[h.id][bt] += remaining

        # 2. Compute Demand Forecasts for every Hospital and Blood Group
        all_forecasts: List[HospitalBloodDemandForecast] = []
        # Store 24h demand per hospital and blood type for source safety checks: (h_id, bt) -> demand_24h
        hospital_bt_demand_24h: Dict[Tuple[str, str], float] = {}

        total_reg_demand_24h = 0.0
        total_reg_demand_3d = 0.0
        total_reg_demand_7d = 0.0
        total_reg_available_units = 0
        critical_shortage_count = 0
        high_risk_facility_ids = set()
        critical_blood_types_set = set()

        for h in hospitals:
            for item in h.inventory:
                total_reg_available_units += item.units_available

            # Group historical requests by blood type
            hist_by_bt: Dict[str, List[HistoricalEmergencyRequest]] = {bt: [] for bt in VALID_BLOOD_TYPES}
            for req in h.historical_requests:
                clean_bt = req.blood_type.strip().upper()
                if clean_bt in hist_by_bt:
                    hist_by_bt[clean_bt].append(req)

            for bt in VALID_BLOOD_TYPES:
                reqs = hist_by_bt[bt]
                curr_stock = inventory_lookup[h.id].get(bt, 0)
                unfulfilled_units = unfulfilled_lookup[h.id].get(bt, 0)

                # Fit baseline forecaster on daily request series
                daily_counts: Dict[str, float] = {}
                for r in reqs:
                    try:
                        d_str = r.created_at[:10]
                    except Exception:
                        d_str = now_iso[:10]
                    daily_counts[d_str] = daily_counts.get(d_str, 0.0) + float(r.units_needed)

                series = pd.Series(daily_counts.values()) if daily_counts else pd.Series(dtype=float)
                forecaster = BaselineForecaster(window=7, alpha=0.35)
                forecaster.fit(series)

                sample_count = len(reqs)
                data_sufficiency = "sufficient" if sample_count >= 4 else "insufficient"
                confidence = "high" if sample_count >= 10 else ("medium" if sample_count >= 4 else "low")

                base_daily = forecaster.daily_mean

                # Factor in current unfulfilled emergency spike into 24h demand
                d_24h = round(base_daily + unfulfilled_units, 1)
                d_3d = round(base_daily * 3.0 + unfulfilled_units, 1)
                d_7d = round(base_daily * 7.0 + unfulfilled_units, 1)

                hospital_bt_demand_24h[(h.id, bt)] = d_24h

                total_reg_demand_24h += d_24h
                total_reg_demand_3d += d_3d
                total_reg_demand_7d += d_7d

                # Factor scheduled voluntary donor appointments into 3d/7d supply buffer (75% conservative realization)
                scheduled_vol = float(h.scheduled_voluntary_units.get(bt, 0) or 0) * 0.75
                effective_stock_3d = curr_stock + scheduled_vol
                effective_stock_7d = curr_stock + scheduled_vol

                # Shortage calculations
                shortage_24h = max(0, int(math.ceil(d_24h - curr_stock)))
                shortage_3d = max(0, int(math.ceil(d_3d - effective_stock_3d)))
                shortage_7d = max(0, int(math.ceil(d_7d - effective_stock_7d)))

                # Time until shortage (hours)
                time_to_shortage: Optional[float] = None
                if curr_stock == 0 and d_24h > 0:
                    time_to_shortage = 0.0
                elif d_24h > 0:
                    time_to_shortage = round(min(168.0, (curr_stock / d_24h) * 24.0), 1)

                # Risk categorization
                if (curr_stock == 0 and d_24h > 0) or shortage_24h > 0:
                    risk_level = "CRITICAL"
                    risk_score = round(min(1.0, 0.85 + (shortage_24h / max(1.0, d_24h)) * 0.15), 2)
                    critical_shortage_count += 1
                    high_risk_facility_ids.add(h.id)
                    critical_blood_types_set.add(bt)
                elif shortage_3d > 0:
                    risk_level = "HIGH"
                    risk_score = round(min(0.84, 0.60 + (shortage_3d / max(1.0, d_3d)) * 0.24), 2)
                    high_risk_facility_ids.add(h.id)
                elif shortage_7d > 0 or (curr_stock <= 2 and d_7d > 0):
                    risk_level = "MEDIUM"
                    risk_score = 0.45
                else:
                    risk_level = "LOW"
                    risk_score = 0.15

                # AI clinical explanation
                if risk_level == "CRITICAL":
                    explanation = (
                        f"Critical stockout alert at {h.name} for {bt}: Physical inventory is {curr_stock} units "
                        f"against {d_24h} units projected demand in the next 24 hours "
                        f"({unfulfilled_units} unfulfilled urgent units). Estimated stockout in "
                        f"{time_to_shortage if time_to_shortage is not None else 0}h."
                    )
                    action = f"Execute immediate inter-hospital transfer for {bt} or trigger emergency donor alert."
                elif risk_level == "HIGH":
                    explanation = (
                        f"Projected shortage at {h.name} for {bt}: Current stock of {curr_stock} units will be depleted "
                        f"within 3 days by projected demand of {d_3d} units ({shortage_3d} units projected deficit)."
                    )
                    action = f"Request inter-facility transfer and stage standby donors for {bt}."
                elif risk_level == "MEDIUM":
                    explanation = (
                        f"Lean reserve buffer at {h.name} for {bt}: Current stock ({curr_stock} units) covers 24-hour demand "
                        f"but remains vulnerable to unexpected trauma influx before day 7."
                    )
                    action = f"Monitor consumption rates and review scheduled elective procedures for {bt}."
                else:
                    explanation = (
                        f"Optimal inventory buffer at {h.name} for {bt}: {curr_stock} units on hand satisfies "
                        f"projected 7-day demand of {d_7d} units with adequate safety margin."
                    )
                    action = f"Maintain standard cold-chain storage and routine inventory tracking."

                all_forecasts.append(
                    HospitalBloodDemandForecast(
                        hospital_id=h.id,
                        hospital_name=h.name,
                        blood_type=bt,
                        blood_component="whole_blood",
                        current_stock=curr_stock,
                        predicted_demand_24h=d_24h,
                        predicted_demand_3d=d_3d,
                        predicted_demand_7d=d_7d,
                        predicted_shortage_24h=shortage_24h,
                        predicted_shortage_3d=shortage_3d,
                        predicted_shortage_7d=shortage_7d,
                        estimated_time_to_shortage_hours=time_to_shortage,
                        risk_level=risk_level,
                        risk_score=risk_score,
                        confidence=confidence,
                        data_sufficiency=data_sufficiency,
                        ai_explanation=explanation,
                        recommended_action=action
                    )
                )

        # 3. Smart Source Recommendation Engine
        # Find verified facilities with surplus compatible blood to cover critical/high shortages
        transfer_recommendations: List[SmartTransferRecommendation] = []
        rec_priority_counter = 1

        # Track simulated source inventory during recommendation generation to prevent double-allocation
        simulated_source_stock: Dict[Tuple[str, str], int] = {}
        for h in hospitals:
            for bt in VALID_BLOOD_TYPES:
                simulated_source_stock[(h.id, bt)] = inventory_lookup[h.id].get(bt, 0)

        # Process critical shortages first, then high shortages
        shortage_items = [
            f for f in all_forecasts 
            if f.risk_level in ("CRITICAL", "HIGH") and (f.predicted_shortage_24h > 0 or f.predicted_shortage_3d > 0)
        ]
        # Sort by urgency: highest shortage first
        shortage_items.sort(key=lambda x: (0 if x.risk_level == "CRITICAL" else 1, -x.predicted_shortage_24h, -x.predicted_shortage_3d))

        for target in shortage_items:
            dest_h = hospital_map[target.hospital_id]
            dest_lat = dest_h.latitude or DEFAULT_BAHIR_DAR_LAT
            dest_lon = dest_h.longitude or DEFAULT_BAHIR_DAR_LON
            target_bt = target.blood_type
            units_needed = target.predicted_shortage_24h if target.predicted_shortage_24h > 0 else min(target.predicted_shortage_3d, 4)

            compatible_types = BLOOD_COMPATIBILITY.get(target_bt, [target_bt])

            # Candidate source search
            candidates: List[Dict[str, Any]] = []

            for src_h in hospitals:
                if src_h.id == dest_h.id:
                    continue
                if not src_h.verified or (src_h.status or "active").lower() == "suspended":
                    continue

                src_lat = src_h.latitude or DEFAULT_BAHIR_DAR_LAT
                src_lon = src_h.longitude or DEFAULT_BAHIR_DAR_LON
                dist_km = haversine_distance_km(dest_lat, dest_lon, src_lat, src_lon)
                travel_mins = max(6, int(round((dist_km / 35.0) * 60 + 5)))

                # Check compatible blood types available at source
                for cand_bt in compatible_types:
                    curr_src_avail = simulated_source_stock.get((src_h.id, cand_bt), 0)
                    src_demand_24h = hospital_bt_demand_24h.get((src_h.id, cand_bt), 0.0)

                    # Source must retain minimum safety reserve (2 units) + its own 24h demand
                    protected_reserve = min_reserve + int(math.ceil(src_demand_24h))
                    transferable_units = max(0, curr_src_avail - protected_reserve)

                    if transferable_units > 0:
                        # Match priority score (exact match, hierarchy, FIFO expiry rescue, surplus, proximity)
                        is_exact_match = (cand_bt == target_bt)
                        match_score = 100 if is_exact_match else 75
                        hierarchy_bonus = 0
                        if dest_h.parent_facility_id and src_h.id == dest_h.parent_facility_id:
                            hierarchy_bonus = 25
                        elif src_h.facility_type == "central_blood_bank":
                            hierarchy_bonus = 15
                        elif src_h.facility_type == "mini_blood_bank":
                            hierarchy_bonus = 10
                        expiring_units = int((src_h.expiring_soon_units or {}).get(cand_bt, 0) or 0)
                        is_expiry_rescue = expiring_units > 0
                        expiry_bonus = 20 if is_expiry_rescue else 0
                        surplus_score = min(30, transferable_units * 4)
                        dist_penalty = min(50, dist_km * 2.5)
                        total_score = match_score + hierarchy_bonus + expiry_bonus + surplus_score - dist_penalty

                        candidates.append({
                            "source_h": src_h,
                            "cand_bt": cand_bt,
                            "transferable": transferable_units,
                            "curr_src_avail": curr_src_avail,
                            "dist_km": dist_km,
                            "travel_mins": travel_mins,
                            "is_exact": is_exact_match,
                            "is_expiry_rescue": is_expiry_rescue,
                            "expiring_units": expiring_units,
                            "score": total_score
                        })

            if candidates:
                # Pick top ranked candidate
                candidates.sort(key=lambda c: -c["score"])
                best = candidates[0]
                rec_units = min(units_needed, best["transferable"])

                # Deduct from simulated source stock
                simulated_source_stock[(best["source_h"].id, best["cand_bt"])] -= rec_units
                remaining_after = simulated_source_stock[(best["source_h"].id, best["cand_bt"])]

                match_desc = "identical match" if best["is_exact"] else f"compatible substitute ({best['cand_bt']} for {target_bt})"
                expiry_note = (
                    f" FIFO expiry-rescue priority: {best['expiring_units']} unit(s) expire within 7 days."
                    if best["is_expiry_rescue"]
                    else ""
                )
                rationale = (
                    f"{best['source_h'].name} holds verified surplus of {best['curr_src_avail']} units of {best['cand_bt']} ({match_desc}). "
                    f"After transferring {rec_units} unit(s), {best['source_h'].name} retains {remaining_after} units "
                    f"(exceeding local safety buffer of {min_reserve} units). Road transit is estimated at {best['travel_mins']} mins ({best['dist_km']} km).{expiry_note}"
                )

                transfer_recommendations.append(
                    SmartTransferRecommendation(
                        id=str(uuid.uuid4()),
                        destination_hospital_id=dest_h.id,
                        destination_hospital_name=dest_h.name,
                        source_hospital_id=best["source_h"].id,
                        source_hospital_name=best["source_h"].name,
                        blood_type=best["cand_bt"],
                        blood_component="whole_blood",
                        recommended_units=rec_units,
                        distance_km=best["dist_km"],
                        estimated_travel_minutes=best["travel_mins"],
                        source_available_before=best["curr_src_avail"],
                        source_remaining_after=remaining_after,
                        urgency="critical" if target.risk_level == "CRITICAL" else "high",
                        priority_rank=rec_priority_counter,
                        rationale=rationale,
                        is_external_or_donor_needed=False,
                        is_expiry_rescue=best["is_expiry_rescue"]
                    )
                )
                rec_priority_counter += 1
            else:
                # No network facility currently holds surplus above safety threshold: target Central Blood Bank / Standby Donors
                central_node = next((h for h in hospitals if h.facility_type == "central_blood_bank" and h.id != dest_h.id), None)
                ext_source_id = central_node.id if central_node else "amhara-regional-blood-bank"
                ext_source_name = (
                    f"{central_node.name} / Standby Donors"
                    if central_node
                    else "Amhara Regional Blood Bank / Standby Donors"
                )
                ext_dist = (
                    haversine_distance_km(
                        dest_lat,
                        dest_lon,
                        central_node.latitude or DEFAULT_BAHIR_DAR_LAT,
                        central_node.longitude or DEFAULT_BAHIR_DAR_LON
                    )
                    if central_node
                    else 5.0
                )
                ext_mins = max(6, int(round((ext_dist / 35.0) * 60 + 5))) if central_node else 15
                transfer_recommendations.append(
                    SmartTransferRecommendation(
                        id=str(uuid.uuid4()),
                        destination_hospital_id=dest_h.id,
                        destination_hospital_name=dest_h.name,
                        source_hospital_id=ext_source_id,
                        source_hospital_name=ext_source_name,
                        blood_type=target_bt,
                        blood_component="whole_blood",
                        recommended_units=units_needed,
                        distance_km=ext_dist,
                        estimated_travel_minutes=ext_mins,
                        source_available_before=simulated_source_stock.get((ext_source_id, target_bt), 0) if central_node else 0,
                        source_remaining_after=0,
                        urgency="critical" if target.risk_level == "CRITICAL" else "high",
                        priority_rank=rec_priority_counter,
                        rationale=(
                            f"No registered network facility currently holds surplus {target_bt} units above the required "
                            f"{min_reserve}-unit safety threshold. Immediate action required: Broadcast targeted emergency "
                            f"dispatch to eligible verified {target_bt} donors or mobilize central blood bank reserves."
                        ),
                        is_external_or_donor_needed=True
                    )
                )
                rec_priority_counter += 1

        # 3b. Proactive Voluntary Donor Mobilization Campaigns
        # Targets Central & Mini Blood Banks (or parent Mini Banks for hospitals with external shortages)
        donor_campaigns: List[DonorMobilizationCampaign] = []
        eligible_donors = request.eligible_donors or []
        seen_campaign_keys = set()

        for target in shortage_items:
            dest_h = hospital_map[target.hospital_id]
            # Mobilize donors to the collection hub itself if it's a blood bank, otherwise its parent Mini/Central Bank
            campaign_hub = dest_h
            if dest_h.facility_type == "hospital" and dest_h.parent_facility_id and dest_h.parent_facility_id in hospital_map:
                campaign_hub = hospital_map[dest_h.parent_facility_id]

            key = (campaign_hub.id, target.blood_type)
            if key in seen_campaign_keys:
                continue

            # Check whether this shortage was already fully satisfied by an internal hospital transfer
            internal_covered = any(
                r.destination_hospital_id == target.hospital_id
                and r.blood_type in BLOOD_COMPATIBILITY.get(target.blood_type, [target.blood_type])
                and not r.is_external_or_donor_needed
                for r in transfer_recommendations
            )
            if internal_covered and campaign_hub.facility_type == "hospital":
                continue

            compatible = set(BLOOD_COMPATIBILITY.get(target.blood_type, [target.blood_type]))
            hub_lat = campaign_hub.latitude or DEFAULT_BAHIR_DAR_LAT
            hub_lon = campaign_hub.longitude or DEFAULT_BAHIR_DAR_LON

            matched_donors = []
            for d in eligible_donors:
                d_bt = d.blood_type.strip().upper()
                if d_bt not in compatible:
                    continue
                if d.latitude is not None and d.longitude is not None:
                    dist_km = haversine_distance_km(hub_lat, hub_lon, d.latitude, d.longitude)
                else:
                    dist_km = 5.0
                if dist_km <= 25.0:
                    matched_donors.append((0 if d_bt == target.blood_type else 1, dist_km, d.donor_id))

            matched_donors.sort(key=lambda item: (item[0], item[1]))
            if matched_donors or campaign_hub.facility_type in ("central_blood_bank", "mini_blood_bank"):
                seen_campaign_keys.add(key)
                top_donors = matched_donors[: max(5, target.predicted_shortage_3d * 2)]
                nearest_km = round(top_donors[0][1], 1) if top_donors else None
                shortage_qty = max(1, target.predicted_shortage_3d or target.predicted_shortage_24h)
                donor_campaigns.append(
                    DonorMobilizationCampaign(
                        id=str(uuid.uuid4()),
                        target_facility_id=campaign_hub.id,
                        target_facility_name=campaign_hub.name,
                        target_facility_type=campaign_hub.facility_type,
                        blood_type=target.blood_type,
                        projected_shortage_units=shortage_qty,
                        recommended_donors_count=len(top_donors),
                        candidate_donor_ids=[item[2] for item in top_donors],
                        nearest_donor_distance_km=nearest_km,
                        urgency="critical" if target.risk_level == "CRITICAL" else "high",
                        rationale=(
                            f"Proactive mobilization for {campaign_hub.name}: projected {shortage_qty}-unit {target.blood_type} deficit "
                            f"within 72h. Identified {len(top_donors)} eligible, cooled-down donor(s) within 25 km"
                            + (f" (nearest {nearest_km} km away)." if nearest_km is not None else ".")
                        )
                    )
                )

        # 4. Regional Overview KPIs & Regional Shortage Score
        total_analyzed = len(hospitals)
        high_risk_facilities_count = len(high_risk_facility_ids)

        # Net status calculation
        if total_reg_available_units < total_reg_demand_24h and total_reg_demand_24h > 0:
            net_status = "CRITICAL_DEFICIT"
        elif total_reg_available_units < total_reg_demand_3d:
            net_status = "DEFICIT"
        elif total_reg_available_units < total_reg_demand_7d:
            net_status = "BALANCED"
        else:
            net_status = "SURPLUS"

        # Regional Shortage Score (0.0 to 100.0)
        # Weighted metric combining proportion of high-risk facilities, demand-supply deficit, and critical alerts
        facility_risk_ratio = high_risk_facilities_count / max(1, total_analyzed)
        supply_ratio = min(2.0, total_reg_demand_3d / max(1.0, float(total_reg_available_units)))
        normalized_supply_deficit = min(1.0, max(0.0, supply_ratio - 0.5))

        shortage_score = round(
            min(100.0, (facility_risk_ratio * 45.0) + (normalized_supply_deficit * 40.0) + min(15.0, critical_shortage_count * 3.0)),
            1
        )

        overview_kpis = RegionalOverviewKPIs(
            total_hospitals_analyzed=total_analyzed,
            critical_shortage_count=critical_shortage_count,
            high_risk_facilities_count=high_risk_facilities_count,
            predicted_regional_demand_24h=round(total_reg_demand_24h, 1),
            predicted_regional_demand_3d=round(total_reg_demand_3d, 1),
            predicted_regional_demand_7d=round(total_reg_demand_7d, 1),
            total_available_units=total_reg_available_units,
            net_regional_status=net_status,
            regional_shortage_score=shortage_score,
            critical_blood_types=sorted(list(critical_blood_types_set)),
            recommended_transfers_count=len(transfer_recommendations),
            donor_campaigns_count=len(donor_campaigns),
            expiry_rescue_transfers_count=sum(1 for r in transfer_recommendations if r.is_expiry_rescue)
        )

        return RegionalIntelligenceResponse(
            generated_at=now_iso,
            region_name=request.region_name,
            overview=overview_kpis,
            hospital_predictions=all_forecasts,
            transfer_recommendations=transfer_recommendations,
            donor_mobilization_campaigns=donor_campaigns
        )
