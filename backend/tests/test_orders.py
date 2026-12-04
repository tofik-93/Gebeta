import pytest


def order_body(lines, key="key-0001"):
    return {"client_key": key, "lines": lines}


def test_quote_is_calculated_by_server(client, item):
    coffee, tea = item("Coffee (Buna)"), item("Tea")
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": coffee.id, "quantity": 2},
        {"item_id": tea.id, "quantity": 3},
    ]})
    body = r.json()
    assert body["total_cents"] == 2 * 3000 + 3 * 2000
    assert [line["line_total_cents"] for line in body["lines"]] == [6000, 6000]
    assert body["can_order"] is True


def test_quote_flags_sold_out_and_missing(client, item):
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": item("Sambusa").id, "quantity": 1},
        {"item_id": 99999, "quantity": 1},
    ]}).json()
    assert r["lines"][0]["available"] is False
    assert r["missing_item_ids"] == [99999]
    assert r["can_order"] is False


def test_empty_quote(client):
    r = client.post("/shops/shop1/cart/quote", json={"lines": []}).json()
    assert r == {"lines": [], "total_cents": 0, "missing_item_ids": [], "can_order": False}


@pytest.mark.parametrize("quantity", [0, 21, -1, 1.5, "2"])
def test_quantity_must_be_whole_number_1_to_20(client, item, quantity):
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": item("Tea").id, "quantity": quantity},
    ]})
    assert r.status_code == 422


def test_duplicate_lines_rejected(client, item):
    tea = item("Tea").id
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": tea, "quantity": 1}, {"item_id": tea, "quantity": 1},
    ]})
    assert r.status_code == 422


def test_place_order_and_read_status(client, item):
    r = client.post("/shops/shop1/tables/5/orders", json=order_body([
        {"item_id": item("Macchiato").id, "quantity": 2},
    ]))
    assert r.status_code == 201
    order = r.json()
    assert order["status"] == "new"
    assert order["table_number"] == 5
    assert order["total_cents"] == 8000
    assert len(order["public_id"]) >= 20

    status = client.get(f"/orders/{order['public_id']}").json()
    assert status == order


def test_empty_cart_rejected(client):
    r = client.post("/shops/shop1/tables/5/orders", json=order_body([]))
    assert r.status_code == 422


def test_pressing_twice_creates_one_order(client, db, item):
    from sqlalchemy import func, select
    from app.models import Order

    body = order_body([{"item_id": item("Tea").id, "quantity": 1}], key="double-tap-1")
    first = client.post("/shops/shop1/tables/5/orders", json=body).json()
    second = client.post("/shops/shop1/tables/5/orders", json=body).json()
    assert first["public_id"] == second["public_id"]
    assert db.scalar(select(func.count()).select_from(Order)) == 1


def test_sold_out_item_rejected(client, item):
    r = client.post("/shops/shop1/tables/5/orders", json=order_body([
        {"item_id": item("Sambusa").id, "quantity": 1},
    ]))
    assert r.status_code == 409
    assert "Sambusa" in r.json()["detail"]


def test_item_from_other_shop_rejected(client, db, item):
    from app.models import Category, Item, Shop

    other = Shop(slug="shop2", name="Other")
    cat = Category(shop=other, name="Drinks")
    db.add_all([other, cat])
    db.flush()
    foreign = Item(shop_id=other.id, category=cat, name="Juice", price_cents=5000)
    db.add(foreign)
    db.commit()
    r = client.post("/shops/shop1/tables/5/orders", json=order_body([
        {"item_id": foreign.id, "quantity": 1},
    ]))
    assert r.status_code == 409


def test_unknown_table_rejected(client, item):
    r = client.post("/shops/shop1/tables/99/orders", json=order_body([
        {"item_id": item("Tea").id, "quantity": 1},
    ]))
    assert r.status_code == 404


def test_order_keeps_price_after_menu_change(client, db, item):
    tea = item("Tea")
    order = client.post("/shops/shop1/tables/5/orders", json=order_body([
        {"item_id": tea.id, "quantity": 2},
    ])).json()
    tea.price_cents = 9900
    tea.name = "Black tea"
    db.commit()
    saved = client.get(f"/orders/{order['public_id']}").json()
    assert saved["total_cents"] == 4000
    assert saved["lines"][0]["name"] == "Tea"
    assert saved["lines"][0]["unit_price_cents"] == 2000


def test_unknown_order_link(client):
    assert client.get("/orders/not-a-real-id").status_code == 404


def test_order_time_is_utc(client, item):
    order = client.post("/shops/shop1/tables/5/orders", json=order_body([
        {"item_id": item("Tea").id, "quantity": 1},
    ])).json()
    assert order["created_at"].endswith("Z") or order["created_at"].endswith("+00:00")


def test_item_note_reaches_staff_and_status_page(staff, item):
    r = staff.post("/shops/shop1/tables/2/orders", json=order_body([
        {"item_id": item("Coffee (Buna)").id, "quantity": 1, "note": "  no   sugar\n"},
        {"item_id": item("Tea").id, "quantity": 1},
    ]))
    assert r.status_code == 201
    order = r.json()
    assert [line["note"] for line in order["lines"]] == ["no sugar", None]
    assert staff.get(f"/orders/{order['public_id']}").json()["lines"][0]["note"] == "no sugar"
    listed = next(o for o in staff.get("/staff/orders").json() if o["public_id"] == order["public_id"])
    assert listed["lines"][0]["note"] == "no sugar"


def test_quote_echoes_cleaned_note(client, item):
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": item("Tea").id, "quantity": 1, "note": "   "},
    ]}).json()
    assert r["lines"][0]["note"] is None


def test_note_length_limited(client, item):
    r = client.post("/shops/shop1/cart/quote", json={"lines": [
        {"item_id": item("Tea").id, "quantity": 1, "note": "x" * 141},
    ]})
    assert r.status_code == 422
