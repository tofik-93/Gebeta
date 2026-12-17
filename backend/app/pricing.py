from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Item, Shop
from .schemas import CartLineIn, PricedLineOut


class DuplicateItemError(ValueError):
    pass


@dataclass
class PricedCart:
    lines: list[PricedLineOut]
    total_cents: int
    missing_item_ids: list[int]

    @property
    def sold_out(self) -> list[PricedLineOut]:
        return [line for line in self.lines if not line.available]


def price_cart(db: Session, shop: Shop, cart: list[CartLineIn]) -> PricedCart:
    """Price a cart from the database. The browser's idea of prices is never trusted (FR3)."""
    ids = [line.item_id for line in cart]
    if len(ids) != len(set(ids)):
        raise DuplicateItemError("Each item may appear only once; change its quantity instead.")

    items = {
        item.id: item
        for item in db.scalars(select(Item).where(Item.shop_id == shop.id, Item.id.in_(ids)))
    } if ids else {}

    lines: list[PricedLineOut] = []
    missing: list[int] = []
    total = 0
    for line in cart:
        item = items.get(line.item_id)
        if item is None:
            missing.append(line.item_id)
            continue
        line_total = item.price_cents * line.quantity
        lines.append(PricedLineOut(
            item_id=item.id,
            name=item.name,
            unit_price_cents=item.price_cents,
            quantity=line.quantity,
            line_total_cents=line_total,
            available=item.available,
            note=line.note,
        ))
        total += line_total
    return PricedCart(lines=lines, total_cents=total, missing_item_ids=missing)
