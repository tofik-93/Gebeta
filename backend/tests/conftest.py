import os

os.environ["DATABASE_URL"] = "sqlite:///test.db"
os.environ["COOKIE_SECURE"] = "0"  # the test client talks plain http

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import Base, engine
from app.main import app
from app.models import Item
from app.seed import seed


@pytest.fixture
def db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        seed(session)
        yield session


@pytest.fixture
def client(db):
    from app import login_limit

    login_limit.reset()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def item(db):
    """Look up a seeded item by name."""
    def find(name: str) -> Item:
        return db.scalar(select(Item).where(Item.name == name))
    return find


def sign_in(client, username: str) -> None:
    from app.seed import DEMO_USERS

    r = client.post("/auth/login", json={"username": username, "password": DEMO_USERS[username][1]})
    assert r.status_code == 200, r.text


@pytest.fixture
def staff(client):
    sign_in(client, "staff1")
    return client


def place(client, item_id: int, key: str = "order-key-1", table: int = 3) -> dict:
    r = client.post(f"/shops/shop1/tables/{table}/orders",
                    json={"client_key": key, "lines": [{"item_id": item_id, "quantity": 1}]})
    assert r.status_code == 201, r.text
    return r.json()
