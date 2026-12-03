import pytest
from starlette.websockets import WebSocketDisconnect

from tests.conftest import place, sign_in


def set_status(client, order, status):
    return client.post(f"/staff/orders/{order['public_id']}/status", json={"status": status})


def test_staff_sees_new_orders(staff, item):
    order = place(staff, item("Tea").id, table=7)
    listed = staff.get("/staff/orders").json()
    assert [o["public_id"] for o in listed] == [order["public_id"]]
    assert listed[0]["table_number"] == 7
    assert listed[0]["total_cents"] == 2000
    assert listed[0]["lines"][0]["name"] == "Tea"
    assert listed[0]["created_at"]


@pytest.mark.parametrize("path", [
    ["accepted", "served"],
    ["rejected"],
])
def test_allowed_transitions(staff, item, path):
    order = place(staff, item("Tea").id)
    for status in path:
        r = set_status(staff, order, status)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == status
    assert staff.get(f"/orders/{order['public_id']}").json()["status"] == path[-1]


@pytest.mark.parametrize("path, bad", [
    ([], "served"),                    # new cannot be served directly
    ([], "new"),
    (["rejected"], "accepted"),
    (["rejected"], "served"),
    (["accepted"], "rejected"),
    (["accepted"], "accepted"),
    (["accepted", "served"], "accepted"),
])
def test_forbidden_transitions(staff, item, path, bad):
    order = place(staff, item("Tea").id)
    for status in path:
        assert set_status(staff, order, status).status_code == 200
    r = set_status(staff, order, bad)
    assert r.status_code == 409


def test_unknown_status_value(staff, item):
    order = place(staff, item("Tea").id)
    assert set_status(staff, order, "cooking").status_code == 422


def test_staff_feed_receives_new_order_and_changes(staff, item):
    with staff.websocket_connect("/ws/staff") as ws:
        assert ws.receive_json() == {"type": "ready"}
        order = place(staff, item("Tea").id, key="live-feed-1")
        msg = ws.receive_json()
        assert msg["type"] == "order"
        assert msg["order"]["public_id"] == order["public_id"]
        assert msg["order"]["status"] == "new"

        set_status(staff, order, "accepted")
        assert ws.receive_json()["order"]["status"] == "accepted"


def test_staff_feed_requires_sign_in(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/staff") as ws:
            ws.receive_json()


def test_staff_feed_rejects_foreign_origin(staff):
    with pytest.raises(WebSocketDisconnect):
        with staff.websocket_connect("/ws/staff", headers={"Origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_customer_feed_sees_staff_change(client, item):
    order = place(client, item("Tea").id)
    with client.websocket_connect(f"/ws/orders/{order['public_id']}") as ws:
        first = ws.receive_json()
        assert first["order"]["status"] == "new"
        sign_in(client, "staff1")
        set_status(client, order, "accepted")
        assert ws.receive_json()["order"]["status"] == "accepted"


def test_customer_feed_unknown_order(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/orders/not-real") as ws:
            ws.receive_json()
