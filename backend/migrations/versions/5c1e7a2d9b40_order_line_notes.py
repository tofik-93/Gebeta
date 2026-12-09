"""order line notes

Revision ID: 5c1e7a2d9b40
Revises: 22688fdeb6eb
Create Date: 2026-12-05 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '5c1e7a2d9b40'
down_revision: Union[str, Sequence[str], None] = '22688fdeb6eb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('order_lines', sa.Column('note', sa.String(length=140), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('order_lines') as batch_op:
        batch_op.drop_column('note')
