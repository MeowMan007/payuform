from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.database import normalize_database_url
from app.main import mount_frontend_spa


def test_normalize_database_url():
    assert normalize_database_url('postgres://u:p@host/db') == 'postgresql+psycopg://u:p@host/db'
    assert normalize_database_url('postgresql://u:p@host/db') == 'postgresql+psycopg://u:p@host/db'
    assert normalize_database_url('postgresql+psycopg://u:p@host/db') == 'postgresql+psycopg://u:p@host/db'
    assert normalize_database_url('sqlite:///./finledger.db') == 'sqlite:///./finledger.db'


def test_mount_frontend_spa_serves_index_assets_and_blocks_api_fallback(tmp_path: Path, monkeypatch):
    dist = tmp_path / 'dist'
    assets = dist / 'assets'
    assets.mkdir(parents=True)
    (dist / 'index.html').write_text('<!doctype html><html><body>FinLedger SPA</body></html>', encoding='utf-8')
    (assets / 'app.js').write_text('console.log("ok");', encoding='utf-8')
    monkeypatch.setenv('FRONTEND_DIST_DIR', str(dist))

    test_app = FastAPI()

    @test_app.get('/health/live')
    def health():
        return {'status': 'ok'}

    mount_frontend_spa(test_app)

    with TestClient(test_app) as client:
        assert client.get('/').text == '<!doctype html><html><body>FinLedger SPA</body></html>'
        assert client.get('/payments/new').status_code == 200
        assert 'FinLedger SPA' in client.get('/payments/new').text
        assert client.get('/assets/app.js').status_code == 200
        assert client.get('/api/v1/nonexistent').status_code == 404
        assert client.get('/health/live').json() == {'status': 'ok'}
