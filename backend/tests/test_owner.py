import os

import pytest

from app import settings
from tests.conftest import place, sign_in

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64


@pytest.fixture
def owner(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "MEDIA_DIR", str(tmp_path))
    sign_in(client, "owner1")
    return client


def customer_items(client):
    menu = client.get("/shops/shop1/menu").json()
    return {i["name"]: i for c in menu["categories"] for i in c["items"]}


def test_staff_cannot_use_owner_routes(client, item):
    sign_in(client, "staff1")
    assert client.get("/owner/menu").status_code == 403
    assert client.post("/owner/categories", json={"name": "X"}).status_code == 403
    assert client.patch(f"/owner/items/{item('Tea').id}", json={"available": False}).status_code == 403


def test_signed_out_refused(client):
    assert client.get("/owner/menu").status_code == 401


def test_owner_menu_includes_empty_categories(owner):
    owner.post("/owner/categories", json={"name": "Juices"})
    names = [c["name"] for c in owner.get("/owner/menu").json()]
    assert names[-1] == "Juices"
    # The customer menu hides it until it has items.
    assert "Juices" not in [c["name"] for c in owner.get("/shops/shop1/menu").json()["categories"]]


def test_add_and_edit_item_shows_on_customer_menu(owner):
    cat = owner.post("/owner/categories", json={"name": "  Cold   drinks "}).json()
    assert cat["name"] == "Cold drinks"
    item = owner.post("/owner/items", json={"category_id": cat["id"], "name": "Mango juice", "price_cents": 6500})
    assert item.status_code == 201
    assert customer_items(owner)["Mango juice"]["price_cents"] == 6500

    r = owner.patch(f"/owner/items/{item.json()['id']}", json={"name": "Mango", "price_cents": 7000})
    assert r.json()["name"] == "Mango"
    assert customer_items(owner)["Mango"]["price_cents"] == 7000

    owner.patch(f"/owner/categories/{cat['id']}", json={"name": "Juices"})
    cats = [c["name"] for c in owner.get("/shops/shop1/menu").json()["categories"]]
    assert "Juices" in cats


@pytest.mark.parametrize("body", [
    {"name": "", "price_cents": 100},
    {"name": "   ", "price_cents": 100},
    {"name": "Tea", "price_cents": 0},
    {"name": "Tea", "price_cents": -5},
    {"name": "Tea", "price_cents": 12.5},
    {"name": "Tea", "price_cents": 10_000_001},
    {"price_cents": 100},
])
def test_item_validation(owner, item, body):
    body = {"category_id": item("Tea").category_id, **body}
    assert owner.post("/owner/items", json=body).status_code == 422


def test_edit_validation(owner, item):
    tea = item("Tea").id
    assert owner.patch(f"/owner/items/{tea}", json={"price_cents": 0}).status_code == 422
    assert owner.patch(f"/owner/items/{tea}", json={"name": ""}).status_code == 422
    assert owner.post("/owner/categories", json={"name": ""}).status_code == 422


def test_old_orders_keep_old_prices(owner, item):
    order = place(owner, item("Tea").id)
    owner.patch(f"/owner/items/{item('Tea').id}", json={"price_cents": 9900})
    saved = owner.get(f"/orders/{order['public_id']}").json()
    assert saved["total_cents"] == 2000


def test_sold_out_switch(owner, item):
    tea = item("Tea").id
    r = owner.patch(f"/owner/items/{tea}", json={"available": False})
    assert r.json()["available"] is False
    assert customer_items(owner)["Tea"]["available"] is False
    r = owner.post("/shops/shop1/tables/2/orders", json={
        "client_key": "sold-out-1", "lines": [{"item_id": tea, "quantity": 1}]})
    assert r.status_code == 409

    owner.patch(f"/owner/items/{tea}", json={"available": True})
    assert place(owner, tea, key="back-again-1")["status"] == "new"


def test_cannot_touch_another_shops_menu(owner, db):
    from app.models import Category, Item, Shop

    other = Shop(slug="shop2", name="Other")
    db.add(other)
    db.flush()
    cat = Category(shop_id=other.id, name="Theirs")
    db.add(cat)
    db.flush()
    theirs = Item(shop_id=other.id, category_id=cat.id, name="Juice", price_cents=100)
    db.add(theirs)
    db.commit()

    assert owner.patch(f"/owner/items/{theirs.id}", json={"available": False}).status_code == 404
    assert owner.patch(f"/owner/categories/{cat.id}", json={"name": "Mine"}).status_code == 404
    assert owner.post("/owner/items", json={"category_id": cat.id, "name": "X", "price_cents": 1}).status_code == 404
    assert owner.put(f"/owner/items/{theirs.id}/photo", content=PNG).status_code == 404
    assert all(c["name"] != "Theirs" for c in owner.get("/owner/menu").json())


@pytest.mark.parametrize("data, ext", [(PNG, ".png"), (JPEG, ".jpg"), (WEBP, ".webp")])
def test_photo_upload(owner, item, tmp_path, data, ext):
    tea = item("Tea").id
    r = owner.put(f"/owner/items/{tea}/photo", content=data)
    assert r.status_code == 200, r.text
    url = r.json()["photo_url"]
    assert url.startswith("/api/media/") and url.endswith(ext)
    stored = tmp_path / os.path.basename(url)
    assert stored.read_bytes() == data
    assert customer_items(owner)["Tea"]["photo_url"] == url

    # Replacing removes the old file; deleting clears it.
    second = owner.put(f"/owner/items/{tea}/photo", content=PNG).json()["photo_url"]
    assert not stored.exists()
    assert owner.delete(f"/owner/items/{tea}/photo").json()["photo_url"] is None
    assert not (tmp_path / os.path.basename(second)).exists()


def test_photo_must_be_an_image(owner, item):
    tea = item("Tea").id
    for data in (b"<svg onload=alert(1)>", b"<html>", b"GIF89a....", b""):
        assert owner.put(f"/owner/items/{tea}/photo", content=data).status_code == 415


def test_photo_size_is_limited(owner, item, monkeypatch):
    monkeypatch.setattr(settings, "MAX_PHOTO_BYTES", 1000)
    tea = item("Tea").id
    r = owner.put(f"/owner/items/{tea}/photo", content=PNG + b"\x00" * 2000)
    assert r.status_code == 413
    assert owner.put(f"/owner/items/{tea}/photo", content=PNG).status_code == 200
