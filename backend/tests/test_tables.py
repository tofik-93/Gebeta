import pytest

from app import settings
from app.tables import qr_svg
from tests.conftest import sign_in


@pytest.fixture
def owner(client, monkeypatch):
    monkeypatch.setattr(settings, "PUBLIC_BASE_URL", "https://menu.example.com")
    sign_in(client, "owner1")
    return client


def test_list_tables_with_their_links(owner):
    tables = owner.get("/owner/tables").json()
    assert [t["number"] for t in tables] == list(range(1, 11))
    assert tables[4] == {"number": 5, "url": "https://menu.example.com/shop1/table/5"}


def test_add_table_and_unique_numbers(owner):
    assert owner.get("/owner/tables/next").json() == {"number": 11}
    r = owner.post("/owner/tables", json={"number": 11})
    assert r.status_code == 201
    assert r.json()["url"].endswith("/shop1/table/11")
    dup = owner.post("/owner/tables", json={"number": 11})
    assert dup.status_code == 409
    assert dup.json()["detail"] == "Table 11 already exists."
    # The new table works for customers straight away.
    assert owner.get("/shops/shop1/tables/11").status_code == 200


@pytest.mark.parametrize("number", [0, -1, 10_001, 2.5, "3"])
def test_table_number_validation(owner, number):
    assert owner.post("/owner/tables", json={"number": number}).status_code == 422


def test_add_range_skips_existing(owner):
    r = owner.post("/owner/tables/range", json={"first": 9, "last": 14})
    assert r.status_code == 201
    assert [t["number"] for t in r.json()] == list(range(1, 15))
    assert owner.post("/owner/tables/range", json={"first": 5, "last": 4}).status_code == 422
    assert owner.post("/owner/tables/range", json={"first": 1, "last": 500}).status_code == 422


def test_same_number_allowed_in_another_shop(owner, db):
    from app.models import Shop, Table

    other = Shop(slug="shop2", name="Other")
    db.add(other)
    db.flush()
    db.add(Table(shop_id=other.id, number=5))
    db.commit()  # no clash with shop1's table 5


def test_each_qr_code_encodes_its_own_table(owner):
    r = owner.get("/owner/tables/5/qr.svg")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("image/svg+xml")
    assert r.content.startswith(b"<svg")
    # Same bytes as a fresh QR code of the table's link, and different from table 6.
    assert r.content == qr_svg("https://menu.example.com/shop1/table/5")
    assert r.content != owner.get("/owner/tables/6/qr.svg").content


def test_qr_download_has_a_file_name(owner):
    r = owner.get("/owner/tables/3/qr.svg?download=1")
    assert r.headers["content-disposition"] == 'attachment; filename="shop1-table-3.svg"'


def test_qr_for_unknown_table(owner):
    assert owner.get("/owner/tables/99/qr.svg").status_code == 404


def test_staff_and_strangers_refused(client):
    assert client.get("/owner/tables").status_code == 401
    assert client.get("/owner/tables/1/qr.svg").status_code == 401
    sign_in(client, "staff1")
    assert client.get("/owner/tables").status_code == 403
    assert client.post("/owner/tables", json={"number": 50}).status_code == 403
    assert client.get("/owner/tables/1/qr.svg").status_code == 403
