import os

os.environ["DATABASE_URL"] = "sqlite:///test.db"

from fastapi.testclient import TestClient

from main import app


def test_menu():
    with TestClient(app) as client:
        assert client.get("/shops/shop1/menu").json()[0]["price"] == 30
        assert client.get("/shops/none/menu").status_code == 404
