"""Normalize phone tracking on each payment response."""
from alembic import op
import sqlalchemy as sa

revision = '0004'
down_revision = '0003'

def upgrade():
    op.add_column('page_submissions', sa.Column('phone', sa.String(), nullable=False, server_default=''))
    op.create_index('ix_page_submissions_org_phone', 'page_submissions', ['org_id', 'phone'])

def downgrade():
    raise RuntimeError('Payment response history requires a forward migration')
