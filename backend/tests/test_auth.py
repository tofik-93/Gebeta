from sqlalchemy import select

from app.models import Role, Shop, User, UserSession
from app.passwords import hash_password, verify_password
from app.settings import SESSION_COOKIE
from tests.conftest import sign_in


def test_passwords_are_hashed(db):
    user = db.scalar(select(User).where(User.username == "staff1"))
    assert "staff1-demo-pass" not in user.password_hash
    assert user.password_hash.startswith("scrypt$")
    assert verify_password("staff1-demo-pass", user.password_hash)
    assert not verify_password("wrong", user.password_hash)
    assert hash_password("same") != hash_password("same")  # salted


def test_login_sets_http_only_cookie(client):
    r = client.post("/auth/login", json={"username": "Staff1", "password": "staff1-demo-pass"})
    assert r.status_code == 200
    assert r.json() == {"username": "staff1", "role": "staff", "shop_slug": "shop1", "shop_name": "Sample Café"}
    cookie = r.headers["set-cookie"]
    assert SESSION_COOKIE in cookie and "HttpOnly" in cookie and "samesite=lax" in cookie.lower()
    assert client.get("/auth/me").json()["username"] == "staff1"


def test_session_token_not_stored_in_plain(client, db):
    sign_in(client, "staff1")
    token = client.cookies[SESSION_COOKIE]
    stored = db.scalars(select(UserSession.token_hash)).all()
    assert token not in stored and len(stored) == 1


def test_wrong_password_or_user(client):
    for body in ({"username": "staff1", "password": "nope"}, {"username": "ghost", "password": "x"}):
        r = client.post("/auth/login", json=body)
        assert r.status_code == 401
        assert r.json()["detail"] == "Wrong username or password."


def test_disabled_user_cannot_sign_in_or_keep_session(client, db):
    sign_in(client, "staff1")
    user = db.scalar(select(User).where(User.username == "staff1"))
    user.active = False
    db.commit()
    assert client.get("/auth/me").status_code == 401
    r = client.post("/auth/login", json={"username": "staff1", "password": "staff1-demo-pass"})
    assert r.status_code == 401


def test_logout_ends_session(client):
    sign_in(client, "staff1")
    assert client.post("/auth/logout").status_code == 204
    assert client.get("/auth/me").status_code == 401


def test_unauthorised_requests_refused(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/staff/orders").status_code == 401
    assert client.post("/staff/orders/x/status", json={"status": "accepted"}).status_code == 401
    client.cookies.set(SESSION_COOKIE, "forged-token")
    assert client.get("/staff/orders").status_code == 401


def test_staff_cannot_use_owner_routes(client):
    from fastapi import APIRouter

    from app.auth import Owner
    from app.main import app

    probe = APIRouter()

    @probe.get("/owner/_probe")
    def _probe(user: Owner):
        return {"ok": True}

    app.include_router(probe)
    sign_in(client, "staff1")
    assert client.get("/owner/_probe").status_code == 403
    sign_in(client, "owner1")
    assert client.get("/owner/_probe").status_code == 200


def test_each_user_sees_only_their_own_shop(client, db, item):
    from tests.conftest import place

    other = Shop(slug="shop2", name="Other Café")
    db.add(other)
    db.flush()
    db.add(User(shop_id=other.id, username="staff2", role=Role.staff,
                password_hash=hash_password("staff2-demo-pass")))
    db.commit()
    order = place(client, item("Tea").id)

    r = client.post("/auth/login", json={"username": "staff2", "password": "staff2-demo-pass"})
    assert r.status_code == 200
    assert client.get("/staff/orders").json() == []
    r = client.post(f"/staff/orders/{order['public_id']}/status", json={"status": "accepted"})
    assert r.status_code == 404


def _try(client, username, password="nope"):
    return client.post("/auth/login", json={"username": username, "password": password})


def test_wrong_passwords_are_limited_per_username(client):
    for _ in range(5):
        assert _try(client, "staff1").status_code == 401
    r = _try(client, "Staff1", "staff1-demo-pass")  # even the right password waits; case doesn't help
    assert r.status_code == 429
    assert r.json()["detail"] == "Too many wrong passwords. Try again in 15 minutes."
    assert 0 < int(r.headers["Retry-After"]) <= 900
    sign_in(client, "owner1")  # other usernames still work from here


def test_limit_lifts_after_window(client, monkeypatch):
    from app import login_limit

    clock = [1000.0]
    monkeypatch.setattr(login_limit.time, "monotonic", lambda: clock[0])
    for _ in range(5):
        _try(client, "staff1")
    assert _try(client, "staff1").status_code == 429
    clock[0] += 15 * 60 + 1
    sign_in(client, "staff1")


def test_success_clears_username_count(client):
    for _ in range(4):
        _try(client, "staff1")
    sign_in(client, "staff1")
    for _ in range(4):
        assert _try(client, "staff1").status_code == 401
    sign_in(client, "staff1")


def test_guessing_many_usernames_is_limited_per_address(client):
    for i in range(20):
        assert _try(client, f"ghost{i}").status_code == 401
    assert _try(client, "owner1", "owner1-demo-pass").status_code == 429


def test_limit_is_per_address(client):
    from app import login_limit

    for _ in range(5):
        login_limit.record_failure("203.0.113.9", "staff1")  # an attacker elsewhere
    assert login_limit.retry_after("203.0.113.9", "staff1") > 0
    sign_in(client, "staff1")  # the real staff member, from the café, is not locked out
