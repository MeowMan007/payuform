"""Stable links to immutable page versions."""
from alembic import op
import sqlalchemy as sa

revision = '0003'
down_revision = '0002'

def upgrade():
    op.add_column('collection_pages', sa.Column('root_id', sa.String(), nullable=True))
    op.create_index('ix_collection_pages_root_id', 'collection_pages', ['root_id'])
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("""DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finledger_app') THEN
                GRANT UPDATE (page_id) ON page_access TO finledger_app;
            END IF;
        END $$;""")

def downgrade():
    raise RuntimeError('Published financial history requires a forward migration')
