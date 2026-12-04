"""Published pages, payer answers and receipt capabilities."""
from alembic import op
import sqlalchemy as sa

revision = '0002'
down_revision = '0001'

def upgrade():
    with op.batch_alter_table('audit_events') as batch:
        batch.alter_column('actor_id', existing_type=sa.String(), nullable=True)
    op.create_table('collection_pages', sa.Column('id', sa.String(), primary_key=True), sa.Column('org_id', sa.String(), sa.ForeignKey('organizations.id'), nullable=False), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False), sa.Column('title', sa.String(), nullable=False), sa.Column('definition', sa.JSON(), nullable=False), sa.Column('owner_id', sa.String(), sa.ForeignKey('users.id'), nullable=False), sa.Column('operation_key', sa.String(), nullable=False), sa.UniqueConstraint('org_id', 'id'), sa.UniqueConstraint('org_id', 'operation_key'))
    op.create_table('page_access', sa.Column('token', sa.String(), primary_key=True), sa.Column('org_id', sa.String(), nullable=False), sa.Column('page_id', sa.String(), nullable=False, unique=True), sa.ForeignKeyConstraint(['org_id', 'page_id'], ['collection_pages.org_id', 'collection_pages.id']))
    op.create_table('page_submissions', sa.Column('id', sa.String(), primary_key=True), sa.Column('org_id', sa.String(), sa.ForeignKey('organizations.id'), nullable=False), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False), sa.Column('page_id', sa.String(), nullable=False), sa.Column('payment_id', sa.String(), nullable=False), sa.Column('name', sa.String(), nullable=False), sa.Column('email', sa.String(), nullable=False), sa.Column('answers', sa.JSON(), nullable=False), sa.Column('operation_key', sa.String(), nullable=False), sa.Column('fingerprint', sa.String(), nullable=False), sa.Column('receipt_token', sa.String(), nullable=False, unique=True), sa.UniqueConstraint('org_id', 'operation_key'), sa.ForeignKeyConstraint(['org_id', 'page_id'], ['collection_pages.org_id', 'collection_pages.id']), sa.ForeignKeyConstraint(['org_id', 'payment_id'], ['payments.org_id', 'payments.id']))
    op.create_table('receipt_access', sa.Column('token', sa.String(), primary_key=True), sa.Column('org_id', sa.String(), sa.ForeignKey('organizations.id'), nullable=False), sa.Column('submission_id', sa.String(), sa.ForeignKey('page_submissions.id'), nullable=False, unique=True))
    for table in ('collection_pages', 'page_submissions'):
        op.create_index('ix_' + table + '_org_id', table, ['org_id'])
    if op.get_bind().dialect.name == 'postgresql':
        for table in ('collection_pages', 'page_submissions'):
            op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')
            op.execute(f"CREATE POLICY tenant_scope ON {table} USING (org_id = current_setting('app.org_id', true)) WITH CHECK (org_id = current_setting('app.org_id', true))")
        for table in ('collection_pages', 'page_access', 'page_submissions', 'receipt_access'):
            op.execute(f"""DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finledger_app') THEN
                    GRANT SELECT, INSERT ON {table} TO finledger_app;
                END IF;
            END $$;""")
        op.execute('CREATE TRIGGER immutable_collection_pages BEFORE UPDATE OR DELETE ON collection_pages FOR EACH ROW EXECUTE FUNCTION immutable_financial_record()')
    else:
        for action in ('UPDATE', 'DELETE'):
            op.execute(f"CREATE TRIGGER immutable_collection_pages_{action} BEFORE {action} ON collection_pages BEGIN SELECT RAISE(ABORT, 'Published pages are immutable'); END")
            op.execute(f"CREATE TRIGGER IF NOT EXISTS immutable_audit_events_{action} BEFORE {action} ON audit_events BEGIN SELECT RAISE(ABORT, 'Audit events are immutable'); END")

def downgrade():
    raise RuntimeError('Published financial history requires a forward migration')
