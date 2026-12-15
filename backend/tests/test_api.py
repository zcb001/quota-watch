import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from backend.app import create_app  # noqa: E402

SERVICE = {"id": "s1", "name": "Qoder", "plan": "Pro", "totalCredits": 100,
           "remainingCredits": 40, "unit": "credits", "monthlyCost": 50,
           "currency": "CNY", "expiresAt": "2027-01-01", "renewalCycle": "monthly",
           "lastRenewedAt": "", "category": "编程工具", "tags": ["编程"],
           "url": "https://qoder.com", "notes": "", "archived": False, "archivedAt": ""}


@pytest.fixture()
def client(tmp_path):
    return TestClient(create_app(db_path=str(tmp_path / "test.db"), token=""))


def sample_state():
    return {
        "items": [SERVICE],
        "skills": [{"id": "k1", "name": "photo-retouch", "tags": []}],
        "templates": [{"id": "t1", "title": "周报", "content": "总结"}],
        "usage": [{"id": "u1", "model": "gpt-x", "cost": 1.5, "currency": "USD"}],
        "modelPrices": [{"id": "p1", "model": "gpt-x", "inputPricePerMillion": 2}],
        "statusPages": [{"id": "sp1", "name": "OpenAI", "url": "https://status.openai.com"}],
        "settings": {"sortOption": "expiresAsc", "language": "en", "theme": "dark",
                     "budget": {"budget": 200, "alertPercent": 80}},
    }


def test_health_and_index(client):
    assert client.get("/api/health").json()["version"] == "2.0.0"
    assert client.get("/").status_code == 200
    assert client.get("/app.js").status_code == 200
    assert client.get("/backend/app.py").status_code == 404


def test_state_round_trip(client):
    assert client.put("/api/state", json=sample_state()).status_code == 200
    state = client.get("/api/state").json()
    assert state["items"][0]["name"] == "Qoder"
    assert state["items"][0]["tags"] == ["编程"]
    assert state["items"][0]["totalCredits"] == 100
    assert state["skills"][0]["name"] == "photo-retouch"
    assert state["settings"]["language"] == "en"
    # 全量保存覆盖旧数据
    client.put("/api/state", json={"items": [], "settings": {}})
    assert client.get("/api/state").json()["items"] == []


@pytest.mark.parametrize("collection,record", [
    ("services", SERVICE),
    ("skills", {"id": "k1", "name": "s"}),
    ("templates", {"id": "t1", "title": "t", "content": "c"}),
    ("usage", {"id": "u1", "model": "m", "cost": 1}),
    ("model-prices", {"id": "p1", "model": "m"}),
    ("status-pages", {"id": "sp1", "name": "n", "url": "https://example.com"}),
])
def test_collection_crud(client, collection, record):
    assert client.post(f"/api/{collection}", json=record).status_code == 201
    assert client.post(f"/api/{collection}", json=record).status_code == 409
    listed = client.get(f"/api/{collection}").json()
    assert len(listed) == 1 and listed[0]["id"] == record["id"]
    updated = {**record, "name": "改名", "title": "改名", "model": "改名"}
    assert client.put(f"/api/{collection}/{record['id']}", json=updated).status_code == 200
    assert client.delete(f"/api/{collection}/{record['id']}").status_code == 200
    assert client.get(f"/api/{collection}").json() == []
    assert client.delete(f"/api/{collection}/{record['id']}").status_code == 404


def test_backup_export_import(client):
    client.put("/api/state", json=sample_state())
    backup = client.get("/api/backup").json()
    assert backup["app"] == "quota-watch" and backup["appVersion"] == "2.0.0"
    assert backup["items"][0]["name"] == "Qoder"
    assert backup["language"] == "en"
    client.put("/api/state", json={"items": [], "settings": {}})
    assert client.post("/api/backup/import", json=backup).status_code == 200
    state = client.get("/api/state").json()
    assert state["items"][0]["name"] == "Qoder"
    assert state["settings"]["theme"] == "dark"


def test_dirty_data_rejected(client):
    bad_url = {**SERVICE, "url": "javascript:alert(1)"}
    assert client.post("/api/services", json=bad_url).status_code == 422
    assert client.post("/api/services", json={**SERVICE, "totalCredits": -1}).status_code == 422
    assert client.post("/api/services", json={**SERVICE, "id": '"><script>'}).status_code == 422
    assert client.put("/api/state", json={"items": "不是数组"}).status_code == 422
    assert client.put("/api/state", json={"items": [], "settings": {"未知": 1}}).status_code == 422
    assert client.put("/api/state", json={"items": [SERVICE, SERVICE]}).status_code == 422


def test_token_auth(tmp_path):
    client = TestClient(create_app(db_path=str(tmp_path / "auth.db"), token="secret-token"))
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/state").status_code == 401
    assert client.get("/api/state", headers={"Authorization": "Bearer wrong"}).status_code == 401
    ok = client.get("/api/state", headers={"Authorization": "Bearer secret-token"})
    assert ok.status_code == 200
