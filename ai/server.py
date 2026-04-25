import os
from datetime import datetime, timezone
from typing import Optional
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from gap_analyzer import GapAnalyzer, SatelliteObservation, GateEvent

API_KEY = os.getenv("MS_API_KEY", "ms-gate-secret-key-2026")

app = FastAPI(title="Mineral Shield API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

analyzers: dict[str, GapAnalyzer] = {}


def get_analyzer(quarry_id: str) -> GapAnalyzer:
    if quarry_id not in analyzers:
        analyzers[quarry_id] = GapAnalyzer(quarry_id)
    return analyzers[quarry_id]


class GateEventPayload(BaseModel):
    event_id:          str
    quarry_id:         str
    gate_id:           str
    weight_kg:         float
    weight_tons:       float
    timestamp:         str
    is_overload:       bool
    material_estimate: str
    checksum:          str
    volume_m3:         Optional[float] = 0.0


class SatellitePayload(BaseModel):
    quarry_id:         str
    observed_at:       str
    displaced_m3:      float
    confidence:        float
    boundary_breach:   bool
    breach_distance_m: Optional[float] = 0.0


@app.get("/health")
def health():
    return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}


@app.post("/api/v1/gate-event", status_code=201)
def receive_gate_event(payload: GateEventPayload, x_api_key: str = Header(...)):
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Noto'g'ri API kalit")
    analyzer = get_analyzer(payload.quarry_id)
    try:
        evt = analyzer.ingest_gate_event(payload.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return {"accepted": True, "volume_m3": evt.volume_m3, "event_id": evt.event_id}


@app.post("/api/v1/satellite-observation", status_code=201)
def receive_satellite(payload: SatellitePayload, x_api_key: str = Header(...)):
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Noto'g'ri API kalit")
    obs = SatelliteObservation(**payload.model_dump())
    get_analyzer(payload.quarry_id).ingest_satellite(obs)
    return {"accepted": True}


@app.get("/api/v1/report/{quarry_id}")
def get_report(quarry_id: str, x_api_key: str = Header(...)):
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Noto'g'ri API kalit")
    if quarry_id not in analyzers:
        raise HTTPException(status_code=404, detail="Karer topilmadi")
    return analyzers[quarry_id].report_to_dict()


@app.get("/api/v1/alerts")
def get_all_alerts(x_api_key: str = Header(...)):
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Noto'g'ri API kalit")
    result = []
    for qid, az in analyzers.items():
        r = az.generate_report()
        if r.alert_level != "NORMAL":
            result.append({"quarry_id": qid, "level": r.alert_level, "gap_m3": r.gap_m3, "anomalies": r.anomalies})
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)
