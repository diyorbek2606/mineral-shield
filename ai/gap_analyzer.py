import json
import hashlib
import math
from datetime import datetime, timezone
from dataclasses import dataclass, field, asdict
from typing import Optional
from pathlib import Path

try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    HAS_NUMPY = False

DENSITY_KG_M3 = {
    "shag'al":        1600,
    "shag'al_taxmin": 1600,
    "ohak":           2700,
    "ohak_yoki_tuproq_taxmin": 2200,
    "tuproq":         1800,
    "noaniq":         1700,
    "unknown":        1700,
}

OVERLOAD_LIMIT_KG   = 25_000
ALERT_GAP_THRESHOLD = 0.30


@dataclass
class GateEvent:
    event_id:          str
    quarry_id:         str
    gate_id:           str
    weight_kg:         float
    weight_tons:       float
    timestamp:         str
    is_overload:       bool
    material_estimate: str
    checksum:          str
    volume_m3:         float = 0.0

    def __post_init__(self):
        if self.volume_m3 == 0.0:
            density = DENSITY_KG_M3.get(self.material_estimate, 1700)
            self.volume_m3 = round(self.weight_kg / density, 3)

    def verify_checksum(self) -> bool:
        raw  = int(self.weight_kg * 100) ^ 0xDEAD
        expected = format(raw & 0xFFFFFFFF, '08X')
        return self.checksum.upper() == expected


@dataclass
class SatelliteObservation:
    quarry_id:       str
    observed_at:     str
    displaced_m3:    float
    confidence:      float
    boundary_breach: bool
    breach_distance_m: float = 0.0
    coordinates:     Optional[dict] = None


@dataclass
class GapReport:
    quarry_id:         str
    period_start:      str
    period_end:        str
    satellite_total_m3: float
    gate_total_m3:     float
    gap_m3:            float
    gap_ratio:         float
    alert_level:       str
    events_count:      int
    overload_count:    int
    boundary_breaches: int
    anomalies:         list = field(default_factory=list)
    generated_at:      str  = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class GapAnalyzer:
    def __init__(self, quarry_id: str):
        self.quarry_id     = quarry_id
        self.gate_events:  list[GateEvent]           = []
        self.observations: list[SatelliteObservation] = []

    def ingest_gate_event(self, payload: dict) -> GateEvent:
        if not payload.get("checksum"):
            raise ValueError("Checksum yo'q — ma'lumot buzilgan bo'lishi mumkin")
        evt = GateEvent(**{k: payload[k] for k in GateEvent.__dataclass_fields__ if k in payload})
        if not evt.verify_checksum():
            raise ValueError(f"Checksum mos emas: {payload['checksum']}")
        self.gate_events.append(evt)
        return evt

    def ingest_satellite(self, obs: SatelliteObservation):
        self.observations.append(obs)

    def gate_total_m3(self) -> float:
        return round(sum(e.volume_m3 for e in self.gate_events), 3)

    def satellite_total_m3(self) -> float:
        return round(sum(o.displaced_m3 for o in self.observations), 3)

    def detect_anomalies(self) -> list[dict]:
        found = []

        weights = [e.weight_kg for e in self.gate_events]
        if len(weights) >= 4:
            mean_w = sum(weights) / len(weights)
            if HAS_NUMPY:
                std_w = float(np.std(weights))
            else:
                variance = sum((w - mean_w) ** 2 for w in weights) / len(weights)
                std_w = math.sqrt(variance)
            for e in self.gate_events:
                if abs(e.weight_kg - mean_w) > 3 * std_w:
                    found.append({
                        "type":     "weight_outlier",
                        "event_id": e.event_id,
                        "weight_kg": e.weight_kg,
                        "detail":   f"O'rtachadan 3σ uzoq: mean={mean_w:.0f}kg, std={std_w:.0f}kg",
                    })

        for e in self.gate_events:
            if e.is_overload:
                found.append({
                    "type":     "overload",
                    "event_id": e.event_id,
                    "weight_kg": e.weight_kg,
                    "detail":   f"Ruxsat etilgan limitdan ({OVERLOAD_LIMIT_KG/1000:.0f}t) oshib ketdi",
                })

        for obs in self.observations:
            if obs.boundary_breach:
                found.append({
                    "type":         "boundary_breach",
                    "observed_at":  obs.observed_at,
                    "distance_m":   obs.breach_distance_m,
                    "confidence":   obs.confidence,
                    "detail":       f"Litsenziya chegarasidan {obs.breach_distance_m:.0f}m tashqarida qazish aniqlandi",
                })

        timestamps = sorted(
            datetime.fromisoformat(e.timestamp.replace('Z', '+00:00'))
            for e in self.gate_events
        )
        night_count = sum(1 for t in timestamps if t.hour < 6 or t.hour >= 22)
        if night_count >= 3:
            found.append({
                "type":   "night_activity",
                "count":  night_count,
                "detail": f"Kechasi (22:00–06:00) {night_count} ta mashina harakati qayd etildi",
            })

        return found

    def generate_report(self) -> GapReport:
        sat_total  = self.satellite_total_m3()
        gate_total = self.gate_total_m3()
        gap        = round(sat_total - gate_total, 3)
        ratio      = round(gap / sat_total, 4) if sat_total > 0 else 0.0

        if ratio > 0.6:
            level = "KRITIK"
        elif ratio > ALERT_GAP_THRESHOLD:
            level = "OGOHLANTIRISH"
        else:
            level = "NORMAL"

        timestamps = [e.timestamp for e in self.gate_events]
        start = min(timestamps) if timestamps else datetime.now(timezone.utc).isoformat()
        end   = max(timestamps) if timestamps else start

        return GapReport(
            quarry_id=self.quarry_id,
            period_start=start,
            period_end=end,
            satellite_total_m3=sat_total,
            gate_total_m3=gate_total,
            gap_m3=gap,
            gap_ratio=ratio,
            alert_level=level,
            events_count=len(self.gate_events),
            overload_count=sum(1 for e in self.gate_events if e.is_overload),
            boundary_breaches=sum(1 for o in self.observations if o.boundary_breach),
            anomalies=self.detect_anomalies(),
        )

    def report_to_dict(self) -> dict:
        return asdict(self.generate_report())

    def save_report(self, path: str = "gap_report.json"):
        data = self.report_to_dict()
        Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2))
        return data


def demo_run():
    analyzer = GapAnalyzer("A14")

    events_raw = [
        {"event_id":"GATE-A14-01-1001-1","quarry_id":"A14","gate_id":"GATE-A14-01","weight_kg":18500,"weight_tons":18.5,"timestamp":"2026-04-25T08:10:00+05:00","is_overload":False,"material_estimate":"shag'al","checksum":format((int(18500*100)^0xDEAD)&0xFFFFFFFF,'08X')},
        {"event_id":"GATE-A14-01-1002-2","quarry_id":"A14","gate_id":"GATE-A14-01","weight_kg":34200,"weight_tons":34.2,"timestamp":"2026-04-25T10:03:00+05:00","is_overload":True, "material_estimate":"ohak","checksum":format((int(34200*100)^0xDEAD)&0xFFFFFFFF,'08X')},
        {"event_id":"GATE-A14-01-1003-3","quarry_id":"A14","gate_id":"GATE-A14-01","weight_kg":9000, "weight_tons":9.0, "timestamp":"2026-04-25T02:30:00+05:00","is_overload":False,"material_estimate":"tuproq","checksum":format((int(9000*100)^0xDEAD)&0xFFFFFFFF,'08X')},
        {"event_id":"GATE-A14-01-1004-4","quarry_id":"A14","gate_id":"GATE-A14-01","weight_kg":21000,"weight_tons":21.0,"timestamp":"2026-04-25T14:20:00+05:00","is_overload":False,"material_estimate":"shag'al","checksum":format((int(21000*100)^0xDEAD)&0xFFFFFFFF,'08X')},
    ]

    for raw in events_raw:
        try:
            analyzer.ingest_gate_event(raw)
        except ValueError as e:
            print(f"[ERR] {e}")

    analyzer.ingest_satellite(SatelliteObservation(
        quarry_id="A14", observed_at="2026-04-25T07:00:00+05:00",
        displaced_m3=1000.0, confidence=0.91,
        boundary_breach=True, breach_distance_m=340,
        coordinates={"lat": 41.4712, "lng": 69.5834},
    ))
    analyzer.ingest_satellite(SatelliteObservation(
        quarry_id="A14", observed_at="2026-04-25T19:00:00+05:00",
        displaced_m3=620.0, confidence=0.87,
        boundary_breach=False,
    ))

    report = analyzer.generate_report()
    print(f"\n{'='*52}")
    print(f"  MINERAL SHIELD — GAP ANALYSIS HISOBOTI")
    print(f"{'='*52}")
    print(f"  Karer:           {report.quarry_id}")
    print(f"  Yo'ldosh (jami): {report.satellite_total_m3} m³")
    print(f"  Darvoza (jami):  {report.gate_total_m3} m³")
    print(f"  Gap:             {report.gap_m3} m³  ({report.gap_ratio*100:.1f}%)")
    print(f"  Daraja:          {report.alert_level}")
    print(f"  Ortiqcha yuk:    {report.overload_count} marta")
    print(f"  Chegara buzildi: {report.boundary_breaches} marta")
    print(f"\n  Anomaliyalar ({len(report.anomalies)} ta):")
    for a in report.anomalies:
        print(f"    [{a['type']}] {a['detail']}")
    print(f"{'='*52}\n")

    analyzer.save_report("gap_report.json")
    print("  Hisobot gap_report.json ga saqlandi.")


if __name__ == "__main__":
    demo_run()
