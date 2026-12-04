"""Add selected_items snapshot and customer phone index."""
from alembic import op
import sqlalchemy as sa

revision = '0005'
down_revision = '0004'


def upgrade():
    op.add_column('page_submissions', sa.Column('selected_items', sa.JSON(), nullable=True))
    op.create_index('ix_customers_org_phone', 'customers', ['org_id', 'phone'])


def downgrade():
    raise RuntimeError('Payment response history requires a forward migration')
