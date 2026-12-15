"""QuotaWatch 纯后端版：FastAPI + SQLite，同源托管前端。

业务数据全部存 SQLite；API Key 相关查询仍由浏览器直连第三方，
Key 不经过本服务、不落库。
"""
from __future__ import annotations

import json
import math
import os
import re
import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import Boolean, Float, Integer, String, Text, create_engine, delete, event, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

APP_VERSION = "2.0.0"
ROOT = Path(__file__).resolve().parent.parent
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
COLLECTIONS = {  # API 集合名 -> (表名, state 键)
    "services": "items",
    "skills": "skills",
    "templates": "templates",
    "usage": "usage",
    "model-prices": "modelPrices",
    "status-pages": "statusPages",
}
STATE_KEYS = list(COLLECTIONS.values())
SETTING_KEYS = {"budget", "sortOption", "language", "theme", "backupReminder", "backupReminderState"}
MAX_RECORDS = 10000
MAX_STRING = 500_000


class Base(DeclarativeBase):
    pass


class Service(Base):
    __tablename__ = "services"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(500), default="")
    plan: Mapped[str] = mapped_column(String(500), default="")
    total_credits: Mapped[float] = mapped_column(Float, default=0)
    remaining_credits: Mapped[float] = mapped_column(Float, default=0)
    unit: Mapped[str] = mapped_column(String(100), default="credits")
    monthly_cost: Mapped[float] = mapped_column(Float, default=0)
    currency: Mapped[str] = mapped_column(String(20), default="CNY")
    expires_at: Mapped[str] = mapped_column(String(50), default="")
    renewal_cycle: Mapped[str] = mapped_column(String(50), default="none")
    last_renewed_at: Mapped[str] = mapped_column(String(50), default="")
    category: Mapped[str] = mapped_column(String(200), default="")
    tags: Mapped[str] = mapped_column(Text, default="[]")  # JSON 数组
    url: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    archived_at: Mapped[str] = mapped_column(String(50), default="")
    extra: Mapped[str] = mapped_column(Text, default="{}")  # 未知字段原样保留
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[str] = mapped_column(String(50), default="")
    updated_at: Mapped[str] = mapped_column(String(50), default="")


def _payload_table(name: str):
    return type(name.title().replace("_", ""), (Base,), {
        "__tablename__": name,
        "id": mapped_column(String(64), primary_key=True),
        "payload": mapped_column(Text, default="{}"),
        "sort_order": mapped_column(Integer, default=0),
        "created_at": mapped_column(String(50), default=""),
        "updated_at": mapped_column(String(50), default=""),
    })


Skill = _payload_table("skills")
Template = _payload_table("templates")
UsageRecord = _payload_table("usage_records")
ModelPrice = _payload_table("model_prices")
StatusPage = _payload_table("status_pages")
MODELS = {"services": Service, "skills": Skill, "templates": Template,
          "usage": UsageRecord, "model-prices": ModelPrice, "status-pages": StatusPage}


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="null")
    updated_at: Mapped[str] = mapped_column(String(50), default="")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _bad(message: str):
    raise HTTPException(status_code=422, detail=message)


def _check_url(value, field: str):
    if value in (None, ""):
        return
    if not isinstance(value, str) or len(value) > 4000:
        _bad(f"{field} 必须是长度受限的字符串")
    parsed = urlparse(value.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username or parsed.password:
        _bad(f"{field} 只支持 http/https 地址（且不能内嵌账号密码）")


def validate_record(record, collection: str) -> dict:
    if not isinstance(record, dict):
        _bad("记录必须是对象")
    if len(json.dumps(record, ensure_ascii=False)) > 1_000_000:
        _bad("单条记录过大")
    record = dict(record)
    rid = record.get("id")
    if rid is None or rid == "":
        record["id"] = uuid.uuid4().hex
    elif not isinstance(rid, str) or not ID_RE.match(rid):
        _bad("记录 id 不合法")
    for key, value in record.items():
        if not isinstance(key, str) or len(key) > 100:
            _bad("字段名不合法")
        if isinstance(value, str) and len(value) > MAX_STRING:
            _bad(f"字段 {key} 过长")
        if isinstance(value, float) and not math.isfinite(value):
            _bad(f"字段 {key} 不是有限数字")
        if isinstance(value, dict):
            _bad(f"字段 {key} 不接受嵌套对象")
        if isinstance(value, list):
            if len(value) > 100 or any(not isinstance(v, (str, int, float, bool)) for v in value):
                _bad(f"字段 {key} 列表不合法")
    if "url" in record:
        _check_url(record["url"], "url")
    if collection == "services":
        for field in ("totalCredits", "remainingCredits", "monthlyCost"):
            value = record.get(field, 0)
            if not isinstance(value, (int, float)) or isinstance(value, bool) or value < 0:
                _bad(f"{field} 必须是非负数字")
        if record.get("renewalCycle", "none") not in ("none", "weekly", "monthly", "quarterly", "halfYearly", "yearly"):
            _bad("renewalCycle 不合法")
    return record


def validate_state(data) -> dict:
    if not isinstance(data, dict):
        _bad("请求体必须是对象")
    state = {}
    for api_name, state_key in COLLECTIONS.items():
        records = data.get(state_key, [])
        if not isinstance(records, list) or len(records) > MAX_RECORDS:
            _bad(f"{state_key} 必须是数组且不超过 {MAX_RECORDS} 条")
        validated = [validate_record(r, api_name) for r in records]
        ids = [r["id"] for r in validated]
        if len(set(ids)) != len(ids):
            _bad(f"{state_key} 存在重复 id")
        state[state_key] = validated
    settings = data.get("settings", {})
    if not isinstance(settings, dict):
        _bad("settings 必须是对象")
    for key, value in settings.items():
        if key not in SETTING_KEYS:
            _bad(f"未知设置项 {key}")
        if len(json.dumps(value, ensure_ascii=False)) > 100_000:
            _bad(f"设置 {key} 过大")
    state["settings"] = settings
    return state


SERVICE_FIELDS = {
    "name": "name", "plan": "plan", "totalCredits": "total_credits",
    "remainingCredits": "remaining_credits", "unit": "unit", "monthlyCost": "monthly_cost",
    "currency": "currency", "expiresAt": "expires_at", "renewalCycle": "renewal_cycle",
    "lastRenewedAt": "last_renewed_at", "category": "category", "url": "url",
    "notes": "notes", "archived": "archived", "archivedAt": "archived_at",
}


def service_to_record(row: Service) -> dict:
    record = {camel: getattr(row, snake) for camel, snake in SERVICE_FIELDS.items()}
    record["id"] = row.id
    try:
        record["tags"] = json.loads(row.tags or "[]")
    except json.JSONDecodeError:
        record["tags"] = []
    try:
        extra = json.loads(row.extra or "{}")
    except json.JSONDecodeError:
        extra = {}
    return {**extra, **record}


def record_to_service(record: dict, order: int, existing: Service | None = None) -> Service:
    row = existing or Service(id=record["id"], created_at=_now())
    for camel, snake in SERVICE_FIELDS.items():
        if camel in record:
            setattr(row, snake, record[camel])
    row.tags = json.dumps(record.get("tags") or [], ensure_ascii=False)
    extra = {k: v for k, v in record.items() if k not in SERVICE_FIELDS and k not in ("id", "tags")}
    row.extra = json.dumps(extra, ensure_ascii=False)
    row.sort_order = order
    row.updated_at = _now()
    return row


def create_app(db_path: str | None = None, token: str | None = None) -> FastAPI:
    path = Path(db_path or os.environ.get("QUOTAWATCH_DB") or ROOT / "data" / "quota-watch.db")
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _pragmas(conn, _record):
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)
    expected_token = token if token is not None else os.environ.get("QUOTAWATCH_TOKEN", "")

    app = FastAPI(title="QuotaWatch", version=APP_VERSION)

    def require_token(request: Request):
        if not expected_token:
            return
        header = request.headers.get("authorization", "")
        supplied = header[7:] if header.lower().startswith("bearer ") else ""
        if not secrets.compare_digest(supplied, expected_token):
            raise HTTPException(status_code=401, detail="需要访问令牌")

    auth = [Depends(require_token)]

    def read_state(session: Session) -> dict:
        state = {}
        for api_name, state_key in COLLECTIONS.items():
            model = MODELS[api_name]
            rows = session.scalars(select(model).order_by(model.sort_order)).all()
            if api_name == "services":
                state[state_key] = [service_to_record(r) for r in rows]
            else:
                state[state_key] = [json.loads(r.payload) for r in rows]
        state["settings"] = {row.key: json.loads(row.value)
                             for row in session.scalars(select(Setting)).all()}
        return state

    def write_state(session: Session, state: dict):
        for api_name, state_key in COLLECTIONS.items():
            model = MODELS[api_name]
            session.execute(delete(model))
            for order, record in enumerate(state[state_key]):
                if api_name == "services":
                    session.add(record_to_service(record, order))
                else:
                    session.add(model(id=record["id"], payload=json.dumps(record, ensure_ascii=False),
                                      sort_order=order, created_at=_now(), updated_at=_now()))
        session.execute(delete(Setting))
        for key, value in state["settings"].items():
            session.add(Setting(key=key, value=json.dumps(value, ensure_ascii=False), updated_at=_now()))
        session.commit()

    @app.get("/api/health")
    def health():
        return {"ok": True, "app": "quota-watch", "version": APP_VERSION,
                "authRequired": bool(expected_token)}

    @app.get("/api/state", dependencies=auth)
    def get_state():
        with SessionLocal() as session:
            return read_state(session)

    @app.put("/api/state", dependencies=auth)
    async def put_state(request: Request):
        state = validate_state(await request.json())
        with SessionLocal() as session:
            write_state(session, state)
        return {"ok": True, "counts": {k: len(state[k]) for k in STATE_KEYS}}

    @app.get("/api/backup", dependencies=auth)
    def export_backup():
        with SessionLocal() as session:
            state = read_state(session)
        settings = state["settings"]
        reminder = settings.get("backupReminderState") or settings.get("backupReminder") or {}
        return {
            "app": "quota-watch", "version": 2, "appVersion": APP_VERSION,
            "exportedAt": _now(),
            **{key: state[key] for key in STATE_KEYS},
            "budget": settings.get("budget"),
            "sortOption": settings.get("sortOption", "urgency"),
            "language": settings.get("language", "zh-CN"),
            "theme": settings.get("theme", "system"),
            "backupReminder": {k: reminder[k] for k in ("enabled", "intervalDays") if k in reminder} or None,
        }

    @app.post("/api/backup/import", dependencies=auth)
    async def import_backup(request: Request):
        data = await request.json()
        if not isinstance(data, dict):
            _bad("备份文件格式不正确")
        with SessionLocal() as session:
            current = read_state(session)
        settings = dict(current["settings"])
        if data.get("budget") is not None:
            settings["budget"] = data["budget"]
        for key in ("sortOption", "language", "theme"):
            if data.get(key) is not None:
                settings[key] = data[key]
        if isinstance(data.get("backupReminder"), dict):
            reminder_state = dict(settings.get("backupReminderState") or {})
            reminder_state.update(data["backupReminder"])
            settings["backupReminderState"] = reminder_state
            settings["backupReminder"] = data["backupReminder"]
        state = validate_state({**{k: data.get(k, []) for k in STATE_KEYS}, "settings": settings})
        with SessionLocal() as session:
            write_state(session, state)
        return {"ok": True, "counts": {k: len(state[k]) for k in STATE_KEYS}}

    # ---- 各集合 REST CRUD ----
    def collection_routes(api_name: str):
        model = MODELS[api_name]

        def to_record(row):
            return service_to_record(row) if api_name == "services" else json.loads(row.payload)

        @app.get(f"/api/{api_name}", dependencies=auth, name=f"list_{api_name}")
        def list_records():
            with SessionLocal() as session:
                rows = session.scalars(select(model).order_by(model.sort_order)).all()
                return [to_record(r) for r in rows]

        @app.post(f"/api/{api_name}", dependencies=auth, status_code=201, name=f"create_{api_name}")
        async def create_record(request: Request):
            record = validate_record(await request.json(), api_name)
            with SessionLocal() as session:
                if session.get(model, record["id"]):
                    raise HTTPException(status_code=409, detail="id 已存在")
                order = session.query(model).count()
                if api_name == "services":
                    session.add(record_to_service(record, order))
                else:
                    session.add(model(id=record["id"], payload=json.dumps(record, ensure_ascii=False),
                                      sort_order=order, created_at=_now(), updated_at=_now()))
                session.commit()
            return record

        @app.put(f"/api/{api_name}/{{record_id}}", dependencies=auth, name=f"update_{api_name}")
        async def update_record(record_id: str, request: Request):
            record = validate_record({**(await request.json()), "id": record_id}, api_name)
            with SessionLocal() as session:
                row = session.get(model, record_id)
                if row is None:
                    raise HTTPException(status_code=404, detail="记录不存在")
                if api_name == "services":
                    record_to_service(record, row.sort_order, existing=row)
                else:
                    row.payload = json.dumps(record, ensure_ascii=False)
                    row.updated_at = _now()
                session.commit()
            return record

        @app.delete(f"/api/{api_name}/{{record_id}}", dependencies=auth, name=f"delete_{api_name}")
        def delete_record(record_id: str):
            with SessionLocal() as session:
                row = session.get(model, record_id)
                if row is None:
                    raise HTTPException(status_code=404, detail="记录不存在")
                session.delete(row)
                session.commit()
            return {"ok": True}

    for name in COLLECTIONS:
        collection_routes(name)

    # ---- 同源托管前端（只暴露白名单文件，不暴露 backend/data）----
    static_files = {"index.html", "app.js", "logic.js", "styles.css",
                    "manifest.webmanifest", "icon.svg", "sw.js"}

    @app.get("/")
    def index():
        return FileResponse(ROOT / "index.html", headers={"Cache-Control": "no-cache"})

    @app.get("/{filename}")
    def static(filename: str):
        if filename not in static_files:
            raise HTTPException(status_code=404, detail="不存在")
        return FileResponse(ROOT / filename, headers={"Cache-Control": "no-cache"})

    @app.exception_handler(json.JSONDecodeError)
    async def bad_json(_request, _exc):
        return JSONResponse(status_code=422, content={"detail": "请求体不是有效 JSON"})

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=os.environ.get("QUOTAWATCH_HOST", "127.0.0.1"),
                port=int(os.environ.get("QUOTAWATCH_PORT", "8000")))
