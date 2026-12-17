from datetime import timedelta

from sqlalchemy import select

from app.models import TableCall
from app.realtime import hub
from tests.conftest import sign_in

CALLS = "/shops/shop1/tables/4/calls"


def test_customer_calls_waiter_and_staff_see_it(client, staff, monkeypatch):
    sent = []
    monkeypatch.setattr(hub, "publish", lambda channel, msg: sent.append((channel, msg)))
    r = client.post(CALLS, json={"kind": "waiter"})
    assert r.status_code == 201
    call = r.json()
    assert call["table_number"] == 4 and call["kind"] == "waiter" and call["done"] is False
    assert sent[0][1] == {"type": "call", "call": call}
    assert staff.get("/staff/calls").json() == [call]
    assert client.get(CALLS).json() == [call]


def test_tapping_again_does_not_ring_twice(client, monkeypatch):
    sent = []
    monkeypatch.setattr(hub, "publish", lambda channel, msg: sent.append(msg))
    first = client.post(CALLS, json={"kind": "bill"})
    again = client.post(CALLS, json={"kind": "bill"})
    assert again.status_code == 200 and again.json() == first.json()
    assert len(sent) == 1
    assert client.post(CALLS, json={"kind": "waiter"}).status_code == 201  # a different request


def test_staff_mark_done(client, staff):
    call = client.post(CALLS, json={"kind": "bill"}).json()
    r = staff.post(f"/staff/calls/{call['id']}/done")
    assert r.status_code == 200 and r.json()["done"] is True
    assert staff.get("/staff/calls").json() == []
    assert client.get(CALLS).json() == []
    assert client.post(CALLS, json={"kind": "bill"}).status_code == 201  # may ask again later


def test_old_unhandled_call_expires(client, db, staff):
    call = client.post(CALLS, json={"kind": "waiter"}).json()
    row = db.get(TableCall, call["id"])
    row.created_at = row.created_at - timedelta(minutes=31)
    db.commit()
    assert staff.get("/staff/calls").json() == []
    assert client.post(CALLS, json={"kind": "waiter"}).status_code == 201


def test_bad_requests(client):
    assert client.post(CALLS, json={"kind": "dance"}).status_code == 422
    assert client.post("/shops/shop1/tables/999/calls", json={"kind": "waiter"}).status_code == 404
    assert client.post("/shops/nope/tables/1/calls", json={"kind": "waiter"}).status_code == 404


def test_staff_only_and_own_shop(client, db):
    from app.models import Shop, Table

    other = Shop(slug="shop2", name="Other")
    db.add_all([other, Table(shop=other, number=1)])
    db.commit()
    theirs = client.post("/shops/shop2/tables/1/calls", json={"kind": "waiter"}).json()
    assert client.get("/staff/calls").status_code == 401
    assert client.post(f"/staff/calls/{theirs['id']}/done").status_code == 401
    sign_in(client, "staff1")
    assert client.get("/staff/calls").json() == []  # shop2's call is not shown to shop1
    assert client.post(f"/staff/calls/{theirs['id']}/done").status_code == 404
    assert db.scalar(select(TableCall)).done_at is None
