"""Customer-facing endpoints: table lookup, menu, cart pricing, ordering, order status."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .db import get_db
from .models import Category, Order, OrderLine, Shop, Table
from .pricing import DuplicateItemError, price_cart
from .realtime import hub
from .schemas import (
    CartIn, CategoryOut, MenuItemOut, MenuOut, OrderIn, OrderOut, PricedLineOut, QuoteOut,
    ShopOut, TableOut,
)

router = APIRouter()

DB = Annotated[Session, Depends(get_db)]
ShopSlug = Annotated[str, Path(max_length=64)]
TableNumber = Annotated[int, Path(ge=1, le=10_000)]


def get_shop(db: Session, slug: str) -> Shop:
    shop = db.scalar(select(Shop).where(Shop.slug == slug))
    if shop is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Shop not found")
    return shop


def get_table(db: Session, shop: Shop, number: int) -> Table:
    table = db.scalar(select(Table).where(Table.shop_id == shop.id, Table.number == number))
    if table is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found")
    return table


def shop_out(shop: Shop) -> ShopOut:
    return ShopOut(slug=shop.slug, name=shop.name)


def order_out(order: Order, shop: Shop) -> OrderOut:
    return OrderOut(
        public_id=order.public_id,
        shop=shop_out(shop),
        table_number=order.table.number,
        status=order.status,
        lines=[
            PricedLineOut(
                item_id=line.item_id,
                name=line.name,
                unit_price_cents=line.unit_price_cents,
                quantity=line.quantity,
                line_total_cents=line.unit_price_cents * line.quantity,
                note=line.note,
            )
            for line in order.lines
        ],
        total_cents=order.total_cents,
        created_at=order.created_at,
    )


def publish_order(shop_id: int, order: OrderOut) -> None:
    """Tell the shop's staff screens and the customer's status page about a new or changed order."""
    message = {"type": "order", "order": order.model_dump(mode="json")}
    hub.publish(f"shop:{shop_id}", message)
    hub.publish(f"order:{order.public_id}", message)


@router.get("/shops/{slug}/tables/{number}")
def table_info(slug: ShopSlug, number: TableNumber, db: DB) -> TableOut:
    shop = get_shop(db, slug)
    table = get_table(db, shop, number)
    return TableOut(shop=shop_out(shop), number=table.number)


@router.get("/shops/{slug}/menu")
def menu(slug: ShopSlug, db: DB) -> MenuOut:
    shop = get_shop(db, slug)
    categories = db.scalars(
        select(Category)
        .where(Category.shop_id == shop.id)
        .order_by(Category.position, Category.id)
        .options(selectinload(Category.items))
    ).all()
    return MenuOut(
        shop=shop_out(shop),
        categories=[
            CategoryOut(
                id=c.id,
                name=c.name,
                items=[
                    MenuItemOut(
                        id=i.id, name=i.name, price_cents=i.price_cents,
                        photo_url=i.photo_url, available=i.available,
                    )
                    for i in c.items
                ],
            )
            for c in categories
            if c.items
        ],
    )


@router.post("/shops/{slug}/cart/quote")
def quote(slug: ShopSlug, cart: CartIn, db: DB) -> QuoteOut:
    shop = get_shop(db, slug)
    try:
        priced = price_cart(db, shop, cart.lines)
    except DuplicateItemError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e))
    return QuoteOut(
        lines=priced.lines,
        total_cents=priced.total_cents,
        missing_item_ids=priced.missing_item_ids,
        can_order=bool(priced.lines) and not priced.sold_out and not priced.missing_item_ids,
    )


def find_order(db: Session, shop: Shop, client_key: str) -> Order | None:
    return db.scalar(select(Order).where(Order.shop_id == shop.id, Order.client_key == client_key))


@router.post("/shops/{slug}/tables/{number}/orders", status_code=status.HTTP_201_CREATED)
def place_order(slug: ShopSlug, number: TableNumber, body: OrderIn, db: DB) -> OrderOut:
    shop = get_shop(db, slug)
    table = get_table(db, shop, number)

    # A repeated submission (double tap, retry after a dropped connection) gets the first order back.
    existing = find_order(db, shop, body.client_key)
    if existing is not None:
        return order_out(existing, shop)

    try:
        priced = price_cart(db, shop, body.lines)
    except DuplicateItemError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e))
    if priced.missing_item_ids:
        raise HTTPException(status.HTTP_409_CONFLICT, "Some items are no longer on the menu.")
    if priced.sold_out:  # FR9
        names = ", ".join(line.name for line in priced.sold_out)
        raise HTTPException(status.HTTP_409_CONFLICT, f"Sold out: {names}")

    order = Order(
        shop_id=shop.id,
        table=table,
        client_key=body.client_key,
        total_cents=priced.total_cents,
        lines=[
            OrderLine(
                item_id=line.item_id,
                name=line.name,
                unit_price_cents=line.unit_price_cents,
                quantity=line.quantity,
                note=line.note,
            )
            for line in priced.lines
        ],
    )
    db.add(order)
    try:
        db.commit()
    except IntegrityError:
        # Two identical requests raced; the other one won.
        db.rollback()
        existing = find_order(db, shop, body.client_key)
        if existing is None:
            raise
        return order_out(existing, shop)
    db.refresh(order)
    out = order_out(order, shop)
    publish_order(shop.id, out)
    return out


@router.get("/orders/{public_id}")
def order_status(public_id: Annotated[str, Path(max_length=32)], db: DB) -> OrderOut:
    order = db.scalar(
        select(Order).where(Order.public_id == public_id).options(selectinload(Order.lines))
    )
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    shop = db.get(Shop, order.shop_id)
    return order_out(order, shop)
