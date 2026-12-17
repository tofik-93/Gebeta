def test_menu_groups_items_by_category(client):
    menu = client.get("/shops/shop1/menu").json()
    assert menu["shop"] == {"slug": "shop1", "name": "Sample Café"}
    assert [c["name"] for c in menu["categories"]] == ["Hot drinks", "Food"]
    coffee = menu["categories"][0]["items"][0]
    assert coffee["name"] == "Coffee (Buna)"
    assert coffee["price_cents"] == 3000
    sambusa = next(i for i in menu["categories"][1]["items"] if i["name"] == "Sambusa")
    assert sambusa["available"] is False


def test_menu_matches_database_after_change(client, db, item):
    tea = item("Tea")
    tea.price_cents = 2200
    db.commit()
    items = client.get("/shops/shop1/menu").json()["categories"][0]["items"]
    assert next(i for i in items if i["name"] == "Tea")["price_cents"] == 2200


def test_unknown_shop(client):
    assert client.get("/shops/nope/menu").status_code == 404


def test_table_lookup(client):
    assert client.get("/shops/shop1/tables/5").json() == {
        "shop": {"slug": "shop1", "name": "Sample Café"}, "number": 5,
    }
    assert client.get("/shops/shop1/tables/99").status_code == 404
    assert client.get("/shops/nope/tables/5").status_code == 404
    assert client.get("/shops/shop1/tables/abc").status_code == 422
