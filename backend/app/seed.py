"""Load sample data: python -m app.seed (does nothing if shop1 already exists)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import engine
from .models import Category, Item, Shop, Table


def seed(db: Session) -> None:
    if db.scalar(select(Shop).where(Shop.slug == "shop1")):
        return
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
    db.commit()


if __name__ == "__main__":
    with Session(engine) as session:
        seed(session)
    print("Sample data ready: /shop1/table/1 to /shop1/table/10")
