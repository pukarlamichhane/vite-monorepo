from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import re
import socket
import time
from collections import deque
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Literal
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field

TOKEN = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


class PlaybookNode(BaseModel):
    id: str
    type: str
    label: str
    config: dict[str, Any] = Field(default_factory=dict)
    position: dict[str, float] | None = None


class PlaybookEdge(BaseModel):
    id: str
    source: str
    target: str
    sourceHandle: str | None = None
    targetHandle: str | None = None


class Playbook(BaseModel):
    version: int = 1
    nodes: list[PlaybookNode]
    edges: list[PlaybookEdge]


class ExecuteRequest(BaseModel):
    task_id: str
    incident_id: str
    client: str
    playbook: Playbook
    context: dict[str, Any] = Field(default_factory=dict)


class Step(BaseModel):
    node_id: str
    label: str
    type: str
    status: Literal["success", "failed", "skipped"]
    started_at: str
    finished_at: str
    duration_ms: int
    output: Any = None
    error: str | None = None


class ExecuteResponse(BaseModel):
    status: Literal["success", "failed"]
    started_at: str
    finished_at: str
    duration_ms: int
    steps: list[Step]
    context: dict[str, Any]
    error: str | None = None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    return value.isoformat(timespec="milliseconds")


def _resolve_path(context: dict[str, Any], expression: str) -> Any:
    current: Any = context
    for raw_part in expression.split("."):
        part = raw_part.strip()
        if not part:
            continue
        if isinstance(current, dict):
            if part not in current:
                return None
            current = current[part]
            continue
        if isinstance(current, list):
            try:
                current = current[int(part)]
            except (ValueError, IndexError):
                return None
            continue
        return None
    return current


def resolve_value(value: Any, context: dict[str, Any]) -> Any:
    if isinstance(value, str):
        matches = list(TOKEN.finditer(value))
        if len(matches) == 1 and matches[0].span() == (0, len(value)):
            return _resolve_path(context, matches[0].group(1))
        return TOKEN.sub(lambda match: str(_resolve_path(context, match.group(1)) if _resolve_path(context, match.group(1)) is not None else ""), value)
    if isinstance(value, dict):
        return {key: resolve_value(entry, context) for key, entry in value.items()}
    if isinstance(value, list):
        return [resolve_value(entry, context) for entry in value]
    return value


def _coerce(value: Any) -> Any:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value
    if value is None:
        return ""
    text = str(value).strip()
    try:
        return float(text) if "." in text else int(text)
    except ValueError:
        return text


def evaluate_condition(left: Any, operator: str, right: Any) -> bool:
    op = (operator or "eq").lower()
    a = _coerce(left)
    b = _coerce(right)
    if op in ("eq", "equals", "=="):
        return a == b
    if op in ("neq", "not_equals", "!="):
        return a != b
    if op in ("gt", ">"):
        return a > b
    if op in ("gte", ">="):
        return a >= b
    if op in ("lt", "<"):
        return a < b
    if op in ("lte", "<="):
        return a <= b
    if op == "contains":
        if isinstance(left, list):
            return right in left
        return str(right) in str(left or "")
    if op == "not_contains":
        return str(right) not in str(left or "")
    if op == "in":
        if isinstance(right, list):
            return left in right
        return str(left) in str(right or "")
    if op == "matches":
        try:
            return re.search(str(right), str(left or "")) is not None
        except re.error as error:
            raise ValueError(f"Invalid regular expression: {error}") from error
    raise ValueError(f"Unsupported operator: {operator}")


def _assert_safe_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only http and https URLs are allowed")
    host = parsed.hostname
    if not host:
        raise ValueError("URL host is missing")
    if os.getenv("ALLOW_PRIVATE_URLS", "false").lower() == "true":
        return
    if host == "localhost" or host.endswith(".local"):
        raise ValueError("Localhost targets are blocked")
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as error:
        raise ValueError(f"Host could not be resolved: {error}") from error
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if (
            address.is_private
            or address.is_loopback
            or address.is_link_local
            or address.is_multicast
            or address.is_reserved
        ):
            raise ValueError("Private network targets are blocked")


def _classify_indicator(indicator: str) -> str:
    text = indicator.strip()
    if not text:
        return "unknown"
    try:
        address = ipaddress.ip_address(text)
        return "ip-private" if address.is_private else "ip-public"
    except ValueError:
        pass
    if "@" in text and "." in text:
        return "email"
    if text.startswith(("http://", "https://")):
        return "url"
    if re.fullmatch(r"[0-9a-fA-F]{32}|[0-9a-fA-F]{40}|[0-9a-fA-F]{64}", text):
        return "hash"
    if "." in text and " " not in text:
        return "domain"
    return "string"


def _verdict(kind: str, indicator: str) -> str:
    lowered = indicator.lower()
    if kind == "ip-private":
        return "internal"
    if kind in ("domain", "url") and any(
        marker in lowered for marker in (".xyz", ".top", ".click", ".example", "login-", "-portal")
    ):
        return "suspicious"
    if kind == "hash":
        return "unknown"
    if kind == "email":
        return "unknown"
    return "benign" if kind == "ip-public" else "unknown"


async def execute_node(node: PlaybookNode, context: dict[str, Any]) -> Any:
    config = node.config or {}

    if node.type == "trigger":
        return {
            "triggered": True,
            "source": config.get("source", "manual"),
            "incident": context.get("incident"),
        }

    if node.type == "condition":
        left = resolve_value(config.get("left", ""), context)
        right = resolve_value(config.get("right", ""), context)
        operator = str(config.get("operator", "eq"))
        result = evaluate_condition(left, operator, right)
        return {"result": result, "left": left, "operator": operator, "right": right}

    if node.type == "transform":
        settings = resolve_value(config.get("set", {}), context)
        if not isinstance(settings, dict):
            raise ValueError("Transform node requires an object in 'set'")
        variables = context.get("variables")
        merged = {**(variables if isinstance(variables, dict) else {}), **settings}
        context["variables"] = merged
        return {"set": settings, "variables": merged}

    if node.type == "delay":
        raw = resolve_value(config.get("seconds", 1), context)
        try:
            seconds = float(raw)
        except (TypeError, ValueError):
            seconds = 1.0
        seconds = max(0.0, min(seconds, 30.0))
        await asyncio.sleep(seconds)
        return {"waited_seconds": seconds}

    if node.type == "notify":
        channel = str(resolve_value(config.get("channel", "soc-queue"), context) or "soc-queue")
        message = str(resolve_value(config.get("message", node.label), context) or node.label)
        return {"sent": True, "channel": channel, "message": message}

    if node.type == "enrich":
        indicator = resolve_value(config.get("target", ""), context)
        text = "" if indicator is None else str(indicator)
        kind = _classify_indicator(text)
        return {
            "indicator": text,
            "kind": kind,
            "verdict": _verdict(kind, text),
            "provider": str(config.get("provider", "internal-enrichment")),
            "reputation": "unknown",
        }

    if node.type == "http":
        url = resolve_value(config.get("url", ""), context)
        if not isinstance(url, str) or not url:
            raise ValueError("HTTP node requires a URL")
        _assert_safe_url(url)
        method = str(config.get("method", "POST")).upper()
        headers = resolve_value(config.get("headers", {}), context) or {}
        body = resolve_value(config.get("body", {}), context)
        try:
            timeout = min(max(float(config.get("timeout", 8)), 1.0), 15.0)
        except (TypeError, ValueError):
            timeout = 8.0
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
            response = await client.request(
                method,
                url,
                headers={str(key): str(value) for key, value in headers.items()},
                json=body if not isinstance(body, str) else None,
                content=body.encode() if isinstance(body, str) else None,
            )
        text = response.text[:4000]
        return {
            "status_code": response.status_code,
            "ok": response.is_success,
            "body": text,
            "url": url,
        }

    raise ValueError(f"Unsupported node type: {node.type}")


async def execute(payload: ExecuteRequest) -> ExecuteResponse:
    started = _now()
    nodes = {node.id: node for node in payload.playbook.nodes}
    outgoing: dict[str, list[PlaybookEdge]] = {}
    for edge in payload.playbook.edges:
        outgoing.setdefault(edge.source, []).append(edge)

    start_node = next((node for node in payload.playbook.nodes if node.type == "trigger"), None)
    if start_node is None:
        start_node = payload.playbook.nodes[0]

    context = deepcopy(payload.context)
    context.setdefault("variables", {})
    context.setdefault("nodes", {})

    queue: deque[PlaybookNode] = deque([start_node])
    visited: set[str] = set()
    steps: list[Step] = []
    failed = False
    failure: str | None = None

    while queue and len(steps) < 100:
        node = queue.popleft()
        if node.id in visited:
            continue
        visited.add(node.id)

        node_started = _now()
        try:
            output = await execute_node(node, context)
            step_status: Literal["success", "failed", "skipped"] = "success"
            error: str | None = None
            context["nodes"][node.id] = output
        except Exception as exc:  # noqa: BLE001 - node failures must be reported, not crash the run
            output = None
            step_status = "failed"
            error = str(exc)
            context["nodes"][node.id] = {"error": error}
            failed = True
            failure = f"{node.label}: {error}"

        node_finished = _now()
        steps.append(
            Step(
                node_id=node.id,
                label=node.label,
                type=node.type,
                status=step_status,
                started_at=_iso(node_started),
                finished_at=_iso(node_finished),
                duration_ms=max(0, int((node_finished - node_started).total_seconds() * 1000)),
                output=output,
                error=error,
            )
        )

        if failed:
            break

        next_edges = outgoing.get(node.id, [])
        if node.type == "condition" and isinstance(output, dict):
            branch = "true" if output.get("result") else "false"
            labelled = [edge for edge in next_edges if (edge.sourceHandle or "").lower() == branch]
            unlabelled = [edge for edge in next_edges if not edge.sourceHandle]
            next_edges = labelled or unlabelled

        for edge in next_edges:
            target = nodes.get(edge.target)
            if target is not None and target.id not in visited:
                queue.append(target)

    finished = _now()
    return ExecuteResponse(
        status="failed" if failed else "success",
        started_at=_iso(started),
        finished_at=_iso(finished),
        duration_ms=max(0, int((finished - started).total_seconds() * 1000)),
        steps=steps,
        context=context,
        error=failure,
    )
