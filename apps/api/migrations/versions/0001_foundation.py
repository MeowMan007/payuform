"""Initial sandbox foundation."""
from alembic import op
from migrations.schema_v1 import Base

revision = '0001'
down_revision = None

def upgrade():
    Base.metadata.create_all(op.get_bind())
    if op.get_bind().dialect.name == 'postgresql':
        for table in ('customers', 'products', 'payments', 'journals', 'audit_events', 'outbox_events'):
            op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')
            op.execute(f"CREATE POLICY tenant_scope ON {table} USING (org_id = current_setting('app.org_id', true)) WITH CHECK (org_id = current_setting('app.org_id', true))")
        op.execute("""DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finledger_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finledger_app;
                REVOKE UPDATE, DELETE ON journals, audit_events FROM finledger_app;
            END IF;
        END $$;""")
        op.execute("""CREATE FUNCTION immutable_financial_record() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'Posted financial records are immutable'; END;
        $$ LANGUAGE plpgsql""")
        for table in ('journals', 'audit_events'):
            op.execute(f'CREATE TRIGGER immutable_{table} BEFORE UPDATE OR DELETE ON {table} FOR EACH ROW EXECUTE FUNCTION immutable_financial_record()')
    else:
        for table in ('journals', 'audit_events'):
            for action in ('UPDATE', 'DELETE'):
                op.execute(f"CREATE TRIGGER immutable_{table}_{action} BEFORE {action} ON {table} BEGIN SELECT RAISE(ABORT, 'Posted financial records are immutable'); END")

def downgrade():
    raise RuntimeError('Financial history requires a reviewed restore or forward migration')
