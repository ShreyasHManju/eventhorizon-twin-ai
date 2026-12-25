"""Alert generation, persistence, and acknowledgment manager."""
from datetime import datetime, timezone
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.models.db_models import Alert, Location


def ensure_location_row(db: Session, city_profile) -> Location:
    loc = db.query(Location).filter(Location.name == city_profile.name).first()
    if loc is None:
        loc = Location(
            name=city_profile.name,
            state_region=city_profile.state_region,
            country=city_profile.country,
            latitude=city_profile.lat,
            longitude=city_profile.lon,
            elevation_m=city_profile.elevation_m,
            is_default=(city_profile.name == "Bengaluru"),
        )
        db.add(loc)
        db.commit()
        db.refresh(loc)
    return loc


def sync_risk_alerts(db: Session, location_id: int, city_name: str, risk_data: Dict[str, Any]) -> None:
    """Create alerts for HIGH/critical zones without duplicating identical recent alerts."""
    existing_titles = {
        a.title
        for a in db.query(Alert)
        .filter(Alert.location_id == location_id, Alert.is_acknowledged.is_(False))
        .all()
    }
    high_zones = [z for z in risk_data.get("zones", []) if z["risk_level"] == "HIGH"]
    for z in high_zones[:3]:
        title = f"High Flood Risk in {z['zone_name']} ({z['risk_score']}/100)"
        if title not in existing_titles:
            db.add(
                Alert(
                    location_id=location_id,
                    zone_name=z["zone_name"],
                    severity="HIGH",
                    title=title,
                    message=(
                        f"EventHorizon risk score {z['risk_score']}/100 in {z['zone_name']}, {city_name}. "
                        f"Estimated {z['affected_buildings']} buildings and {z['affected_roads']} roads potentially exposed."
                    ),
                    source_module="EventHorizon + Risk Assessment",
                    created_at=datetime.now(timezone.utc),
                )
            )
            existing_titles.add(title)

    # Record a factual initial monitoring audit entry only when real assessment data is available
    if not db.query(Alert).filter(Alert.location_id == location_id).first() and risk_data.get("zones"):
        top_zone = risk_data["zones"][0]
        db.add(
            Alert(
                location_id=location_id,
                zone_name=top_zone["zone_name"],
                severity=top_zone["risk_level"],
                title=f"Monitoring Active: {top_zone['zone_name']} ({top_zone['risk_level']})",
                message=(
                    f"Assessment completed for {city_name}. Peak susceptibility zone {top_zone['zone_name']} "
                    f"scored {top_zone['risk_score']}/100 ({risk_data.get('data_status', 'LIVE DATA')})."
                ),
                source_module="System Orchestrator",
                created_at=datetime.now(timezone.utc),
            )
        )
    db.commit()


def list_alerts(db: Session, city_name: str, location_id: int, limit: int = 30) -> List[Dict[str, Any]]:
    rows = (
        db.query(Alert)
        .filter(Alert.location_id == location_id)
        .order_by(Alert.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "city": city_name,
            "zone_name": r.zone_name,
            "severity": r.severity,
            "title": r.title,
            "message": r.message,
            "source_module": r.source_module,
            "is_acknowledged": r.is_acknowledged,
            "created_at": r.created_at.isoformat() if r.created_at else datetime.now(timezone.utc).isoformat(),
        }
        for r in rows
    ]
