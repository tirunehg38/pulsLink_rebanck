import math
from typing import Dict, Any, List

class RiskCalculator:
    """
    Evaluates blood stock shortage risk and generates clinical advisory recommendations.
    Incorporates predicted demand, usable on-hand inventory, in-flight incoming units,
    and committed stock reservations.
    """

    @staticmethod
    def calculate_shortage_risk(
        predicted_demand: float,
        usable_inventory: int,
        expected_incoming: int = 0,
        stock_reservations: int = 0,
        blood_type: str = "O+",
        blood_component: str = "whole_blood",
        forecast_days: int = 7
    ) -> Dict[str, Any]:
        """
        Computes shortage risk metrics and contextual advisory guidance.
        """
        net_available = usable_inventory + expected_incoming - stock_reservations
        projected_shortage = max(0, int(math.ceil(predicted_demand - net_available)))

        # Determine risk classification and normalized score
        if net_available <= 0 and predicted_demand > 0:
            risk_level = "CRITICAL"
            risk_score = round(min(1.0, 0.85 + (predicted_demand / 30.0) * 0.15), 2)
            status_label = "Severe stockout: Net available units exhausted with active forecast demand."
        elif net_available < predicted_demand:
            deficit_ratio = (predicted_demand - net_available) / max(1.0, predicted_demand)
            if deficit_ratio >= 0.5:
                risk_level = "CRITICAL"
                risk_score = round(min(0.95, 0.75 + deficit_ratio * 0.20), 2)
                status_label = f"Critical projected deficit: {projected_shortage} units short over {forecast_days} days."
            else:
                risk_level = "HIGH"
                risk_score = round(min(0.74, 0.50 + deficit_ratio * 0.24), 2)
                status_label = f"Projected shortage: {projected_shortage} units short over {forecast_days} days."
        else:
            # Net available covers predicted demand
            if usable_inventory <= 2 and predicted_demand > 0:
                risk_level = "MEDIUM"
                risk_score = 0.45
                status_label = "Low physical on-hand inventory (<= 2 units); pipeline replenishment required."
            else:
                buffer_ratio = (net_available - predicted_demand) / max(1.0, predicted_demand)
                if buffer_ratio < 0.25 and predicted_demand > 0:
                    risk_level = "MEDIUM"
                    risk_score = 0.35
                    status_label = f"Tight supply buffer (<25% reserve margin) for {forecast_days}-day horizon."
                else:
                    risk_level = "LOW"
                    risk_score = max(0.05, round(0.20 - min(0.15, buffer_ratio * 0.05), 2))
                    status_label = f"Adequate inventory buffer satisfies projected {forecast_days}-day demand."

        # Generate advisory clinical recommendations
        recommendations: List[str] = []
        is_universal_donor = blood_type in ("O-", "O+")
        comp_display = blood_component.replace("_", " ").title()

        if risk_level == "CRITICAL":
            recommendations.append(
                f"Urgent: Broadcast emergency dispatch for {blood_type} {comp_display} to registered donors within 15 km."
            )
            recommendations.append(
                f"Request expedited inter-hospital blood transfer from regional medical centers with surplus {blood_type}."
            )
            if is_universal_donor:
                recommendations.append(
                    "O-negative critical alert: Reserve universal red cells strictly for trauma resuscitations without cross-match."
                )
        elif risk_level == "HIGH":
            recommendations.append(
                f"Schedule targeted donor recruitment drive for {blood_type} {comp_display} to cover projected {projected_shortage} unit deficit."
            )
            recommendations.append(
                "Review elective surgical schedules requiring type-specific blood reservations."
            )
        elif risk_level == "MEDIUM":
            recommendations.append(
                f"Monitor incoming verified donation appointments for {blood_type}; stock buffer is lean."
            )
        else:
            recommendations.append(
                f"Maintain standard rotation and storage monitoring for {blood_type} {comp_display}."
            )

        if blood_component == "platelets":
            recommendations.append(
                "Platelet shelf-life is 5 days: Stagger donor appointments to avoid component expiration."
            )

        return {
            "risk_level": risk_level,
            "risk_score": risk_score,
            "usable_inventory": usable_inventory,
            "expected_incoming": expected_incoming,
            "stock_reservations": stock_reservations,
            "net_available": net_available,
            "projected_shortage": projected_shortage,
            "status_label": status_label,
            "recommended_actions": recommendations
        }
