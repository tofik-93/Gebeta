import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

# Without DATABASE_URL a local SQLite file is used, for quick trials.
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///menu.db"))


class Base(DeclarativeBase):
    pass


class Item(Base):
    __tablename__ = "items"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop: Mapped[str] = mapped_column(index=True)
    name: Mapped[str]
    price: Mapped[int]  # birr
    available: Mapped[bool] = mapped_column(default=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        if not db.scalar(select(Item).limit(1)):  # sample data
            db.add_all([
                Item(shop="shop1", name="Coffee (Buna)", price=30),
                Item(shop="shop1", name="Tea", price=20),
                Item(shop="shop1", name="Sambusa", price=25, available=False),
            ])
            db.commit()
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/shops/{shop}/menu")
def menu(shop: str):
    with Session(engine) as db:
        items = db.scalars(select(Item).where(Item.shop == shop).order_by(Item.id)).all()
        if not items:
            raise HTTPException(404, "Shop not found")
        return [{"id": i.id, "name": i.name, "price": i.price, "available": i.available} for i in items]
