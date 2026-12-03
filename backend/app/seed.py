"""Load sample data: python -m app.seed (adds only what is missing)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import engine
from .models import Category, Item, Role, Shop, Table, User
from .passwords import hash_password

# Development only. Create real accounts with: python -m app.users add ...
DEMO_USERS = {"owner1": (Role.owner, "owner1-demo-pass"), "staff1": (Role.staff, "staff1-demo-pass")}


def seed(db: Session) -> None:
    shop = db.scalar(select(Shop).where(Shop.slug == "shop1")) or _sample_shop(db)
    for name, (role, password) in DEMO_USERS.items():
        if not db.scalar(select(User).where(User.username == name)):
            db.add(User(shop_id=shop.id, username=name, role=role, password_hash=hash_password(password)))
    db.commit()


def _sample_shop(db: Session) -> Shop:
    shop = Shop(slug="shop1", name="Sample Café")
    db.add(shop)
    db.flush()
    db.add_all(Table(shop_id=shop.id, number=n) for n in range(1, 11))

    hot = Category(shop=shop, name="Hot drinks", position=0)
    food = Category(shop=shop, name="Food", position=1)
    db.add_all([hot, food])
    db.flush()
    db.add_all([
        Item(shop_id=shop.id, category=hot, name="Coffee (Buna)", price_cents=3000, position=0),
        Item(shop_id=shop.id, category=hot, name="Macchiato", price_cents=4000, position=1),
        Item(shop_id=shop.id, category=hot, name="Tea", price_cents=2000, position=2),
        Item(shop_id=shop.id, category=food, name="Sambusa", price_cents=2500, available=False),
        Item(shop_id=shop.id, category=food, name="Ful", price_cents=12000, position=1),
    ])
    db.flush()
    return shop


if __name__ == "__main__":
    with Session(engine) as session:
        seed(session)
    print("Sample data ready: /shop1/table/1 to /shop1/table/10")
    print("Demo sign-ins (development only): " + ", ".join(f"{u} / {p}" for u, (_, p) in DEMO_USERS.items()))
