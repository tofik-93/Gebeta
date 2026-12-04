import enum
import secrets
from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


def new_public_id() -> str:
    # 128 bits of randomness: the order status link must be hard to guess (FR5).
    return secrets.token_urlsafe(16)


class Shop(Base):
    __tablename__ = "shops"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True)
    name: Mapped[str] = mapped_column(String(120))

    tables: Mapped[list["Table"]] = relationship(back_populates="shop")
    categories: Mapped[list["Category"]] = relationship(
        back_populates="shop", order_by="Category.position, Category.id"
    )


class Table(Base):
    __tablename__ = "tables"
    __table_args__ = (UniqueConstraint("shop_id", "number"),)  # FR10
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    number: Mapped[int]

    shop: Mapped[Shop] = relationship(back_populates="tables")


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(default=0)

    shop: Mapped[Shop] = relationship(back_populates="categories")
    items: Mapped[list["Item"]] = relationship(
        back_populates="category", order_by="Item.position, Item.id"
    )


class Item(Base):
    __tablename__ = "items"
    __table_args__ = (CheckConstraint("price_cents > 0", name="item_price_positive"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    price_cents: Mapped[int]  # santim: 100 = 1 birr
    photo_url: Mapped[str | None] = mapped_column(String(300), default=None)
    available: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(default=0)

    category: Mapped[Category] = relationship(back_populates="items")


class Role(str, enum.Enum):
    staff = "staff"
    owner = "owner"  # can do everything staff can, plus the owner pages


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[Role] = mapped_column(Enum(Role, name="user_role"))
    active: Mapped[bool] = mapped_column(default=True)

    shop: Mapped[Shop] = relationship()


class UserSession(Base):
    """A signed-in browser. Only a SHA-256 of the cookie token is stored."""

    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    user: Mapped[User] = relationship()


class OrderStatus(str, enum.Enum):
    new = "new"
    accepted = "accepted"
    rejected = "rejected"
    served = "served"


# FR7: new becomes accepted or rejected; only accepted becomes served.
ALLOWED_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.new: {OrderStatus.accepted, OrderStatus.rejected},
    OrderStatus.accepted: {OrderStatus.served},
    OrderStatus.rejected: set(),
    OrderStatus.served: set(),
}


class Order(Base):
    __tablename__ = "orders"
    # One order per client submission, so pressing "Send" twice is harmless (FR4).
    __table_args__ = (UniqueConstraint("shop_id", "client_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(32), unique=True, default=new_public_id)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    table_id: Mapped[int] = mapped_column(ForeignKey("tables.id"))
    client_key: Mapped[str] = mapped_column(String(64))
    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus, name="order_status"), default=OrderStatus.new, index=True
    )
    total_cents: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    table: Mapped[Table] = relationship()
    lines: Mapped[list["OrderLine"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderLine.id"
    )


class OrderLine(Base):
    """A copy of the item's name and price at order time, so menu edits never change old orders."""

    __tablename__ = "order_lines"
    __table_args__ = (CheckConstraint("quantity BETWEEN 1 AND 20", name="line_quantity_range"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    item_id: Mapped[int | None] = mapped_column(ForeignKey("items.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120))
    unit_price_cents: Mapped[int]
    quantity: Mapped[int]
    note: Mapped[str | None] = mapped_column(String(140), default=None)  # from the customer, e.g. "no sugar"

    order: Mapped[Order] = relationship(back_populates="lines")


class CallKind(str, enum.Enum):
    waiter = "waiter"
    bill = "bill"


class TableCall(Base):
    """A customer asking for a waiter or the bill from their table. Open until staff mark it done."""

    __tablename__ = "table_calls"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    table_id: Mapped[int] = mapped_column(ForeignKey("tables.id"))
    kind: Mapped[CallKind] = mapped_column(Enum(CallKind, name="call_kind"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)

    table: Mapped[Table] = relationship()
