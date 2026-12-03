from datetime import UTC, date, datetime

import pytest

from app.models import Order, OrderLine, OrderStatus, Shop, Table
from app.sales import day_bounds_utc
from tests.conftest import sign_in


@pytest.fixture
def owner(client):
    sign_in(client, "owner1")
    return client


def add_order(db, when_utc: datetime, total: int, status=OrderStatus.served, shop_slug="shop1"):
    shop = db.query(Shop).filter_by(slug=shop_slug).one()
    table = db.query(Table).filter_by(shop_id=shop.id).first()
    order = Order(shop_id=shop.id, table_id=table.id, client_key=f"k{when_utc.timestamp()}{total}{status.value}",
                  status=status, total_cents=total, created_at=when_utc,
                  lines=[OrderLine(name="Tea", unit_price_cents=total, quantity=1)])
    db.add(order)
    db.commit()
    return order


def test_day_bounds_are_addis_midnight():
    start, end = day_bounds_utc(date(2026, 12, 4))
    assert start == datetime(2026, 12, 3, 21, 0, tzinfo=UTC)
    assert end == datetime(2026, 12, 4, 21, 0, tzinfo=UTC)


def test_counts_served_orders_of_the_ethiopian_day(owner, db):
    # 4 Dec in Addis runs from 3 Dec 21:00 UTC to 4 Dec 21:00 UTC.
    add_order(db, datetime(2026, 12, 3, 20, 59, tzinfo=UTC), 1000)   # 23:59 on 3 Dec: previous day
    add_order(db, datetime(2026, 12, 3, 21, 0, tzinfo=UTC), 2000)    # 00:00 on 4 Dec: counts
    add_order(db, datetime(2026, 12, 4, 9, 30, tzinfo=UTC), 3050)    # counts
    add_order(db, datetime(2026, 12, 4, 20, 59, tzinfo=UTC), 4000)   # 23:59 on 4 Dec: counts
    add_order(db, datetime(2026, 12, 4, 21, 0, tzinfo=UTC), 5000)    # 00:00 on 5 Dec: next day
    for status in (OrderStatus.new, OrderStatus.accepted, OrderStatus.rejected):
        add_order(db, datetime(2026, 12, 4, 10, 0, tzinfo=UTC), 9900, status=status)  # not served

    r = owner.get("/owner/sales?day=2026-12-04").json()
    assert r["day"] == "2026-12-04"
    assert r["order_count"] == 3
    assert r["total_cents"] == 2000 + 3050 + 4000
    # The total equals the sum of the served orders listed.
    assert r["total_cents"] == sum(o["total_cents"] for o in r["orders"])
    assert all(o["status"] == "served" for o in r["orders"])

    assert owner.get("/owner/sales?day=2026-12-03").json()["total_cents"] == 1000
    assert owner.get("/owner/sales?day=2026-12-05").json()["total_cents"] == 5000


def test_empty_day(owner):
    r = owner.get("/owner/sales?day=2020-01-01").json()
    assert r == {"day": "2020-01-01", "order_count": 0, "total_cents": 0, "orders": []}


def test_defaults_to_today_and_follows_real_orders(owner, item):
    from tests.conftest import place

    order = place(owner, item("Tea").id)
    before = owner.get("/owner/sales").json()
    sign_in(owner, "staff1")
    owner.post(f"/staff/orders/{order['public_id']}/status", json={"status": "accepted"})
    owner.post(f"/staff/orders/{order['public_id']}/status", json={"status": "served"})
    sign_in(owner, "owner1")
    after = owner.get("/owner/sales").json()
    assert after["order_count"] == before["order_count"] + 1
    assert after["total_cents"] == before["total_cents"] + 2000


def test_only_own_shop(owner, db):
    other = Shop(slug="shop2", name="Other")
    db.add(other)
    db.flush()
    db.add(Table(shop_id=other.id, number=1))
    db.commit()
    add_order(db, datetime(2026, 12, 4, 9, 0, tzinfo=UTC), 7777, shop_slug="shop2")
    assert owner.get("/owner/sales?day=2026-12-04").json()["order_count"] == 0


def test_bad_date(owner):
    assert owner.get("/owner/sales?day=04-12-2026").status_code == 422


def test_staff_cannot_see_sales(client):
    assert client.get("/owner/sales").status_code == 401
    sign_in(client, "staff1")
    assert client.get("/owner/sales").status_code == 403
