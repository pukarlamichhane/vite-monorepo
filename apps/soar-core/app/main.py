from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .executor import ExecuteRequest, ExecuteResponse, execute

app = FastAPI(title="SOAR Flow Core", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174", "http://localhost:4020"],
    allow_methods=["*"],
    allow_headers=["*"],
)

NODE_LIBRARY = [
    {
        "type": "trigger",
        "label": "Trigger",
        "description": "Entry point for a manual or automated run.",
        "fields": [{"name": "source", "label": "Source", "kind": "text", "placeholder": "manual"}],
    },
    {
        "type": "condition",
        "label": "Condition",
        "description": "Branch on a value with true / false outputs.",
        "fields": [
            {"name": "left", "label": "Left", "kind": "text", "placeholder": "{{incident.severity}}"},
            {
                "name": "operator",
                "label": "Operator",
                "kind": "select",
                "options": ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in", "matches"],
            },
            {"name": "right", "label": "Right", "kind": "text", "placeholder": "critical"},
        ],
    },
    {
        "type": "enrich",
        "label": "Enrich indicator",
        "description": "Classify an IP, domain, hash or email and attach a verdict.",
        "fields": [
            {"name": "target", "label": "Indicator", "kind": "text", "placeholder": "{{variables.ioc}}"},
            {"name": "provider", "label": "Provider", "kind": "text", "placeholder": "internal-enrichment"},
        ],
    },
    {
        "type": "transform",
        "label": "Set variables",
        "description": "Merge rendered values into the run variables.",
        "fields": [{"name": "set", "label": "Variables", "kind": "json", "placeholder": '{"key": "value"}'}],
    },
    {
        "type": "http",
        "label": "HTTP request",
        "description": "Call an allow-listed external service. Private networks are blocked.",
        "fields": [
            {"name": "url", "label": "URL", "kind": "text", "placeholder": "https://api.example.com/hook"},
            {"name": "method", "label": "Method", "kind": "select", "options": ["GET", "POST", "PUT", "PATCH"]},
            {"name": "headers", "label": "Headers", "kind": "json", "placeholder": '{"Authorization": "Bearer …"}'},
            {"name": "body", "label": "Body", "kind": "json", "placeholder": '{"incident": "{{incident.id}}"}'},
        ],
    },
    {
        "type": "delay",
        "label": "Wait",
        "description": "Pause the run for up to 30 seconds.",
        "fields": [{"name": "seconds", "label": "Seconds", "kind": "number", "placeholder": "5"}],
    },
    {
        "type": "notify",
        "label": "Notify",
        "description": "Send a message to a SOC channel.",
        "fields": [
            {"name": "channel", "label": "Channel", "kind": "text", "placeholder": "soc-queue"},
            {"name": "message", "label": "Message", "kind": "textarea", "placeholder": "Case {{incident.title}}"},
        ],
    },
]


@app.get("/health")
async def health() -> dict[str, object]:
    return {"ok": True, "service": "soar-core", "version": app.version}


@app.get("/nodes")
async def nodes() -> dict[str, object]:
    return {"items": NODE_LIBRARY}


@app.post("/execute", response_model=ExecuteResponse)
async def run(payload: ExecuteRequest) -> ExecuteResponse:
    return await execute(payload)
