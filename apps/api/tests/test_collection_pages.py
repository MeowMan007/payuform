from test_workflows import environment, account

def definition():
    return {'title': 'Design workshop', 'business_name': 'Example Studio', 'support_email': 'support@example.com', 'description': 'Two sessions', 'items': [{'name': 'Workshop seat', 'quantity': 2, 'unit_price': 12550}], 'tax_basis_points': 1800, 'discount': 100, 'questions': [{'id': 'company', 'label': 'Company', 'kind': 'text', 'required': True}]}

def test_public_payment_page_receipt_and_replay(environment):
    client, sessions = environment
    base = account(client)
    published = client.post(base + '/payment-pages', json=definition(), headers={'Idempotency-Key': 'publish-operation-0001'})
    assert published.status_code == 201, published.text
    token = published.json()['token']
    assert len(token) >= 32
    client.post('/api/v1/auth/logout')
    page = client.get('/api/v1/public/pages/' + token)
    assert page.json()['total'] == 29500
    body = {'page_version': published.json()['id'], 'name': 'Public Customer', 'email': 'payer@example.com', 'answers': {'company': 'Payer Company'}}
    missing = client.post('/api/v1/public/pages/' + token + '/submit', json={**body, 'answers': {}}, headers={'Idempotency-Key': 'submit-operation-0001'})
    assert missing.status_code == 422
    tampered = client.post('/api/v1/public/pages/' + token + '/submit', json={**body, 'amount': 1}, headers={'Idempotency-Key': 'submit-operation-0001'})
    assert tampered.status_code == 422
    result = client.post('/api/v1/public/pages/' + token + '/submit', json=body, headers={'Idempotency-Key': 'submit-operation-0001'})
    assert result.status_code == 201, result.text
    payer = '/api/v1/public/sessions/' + result.json()['token']
    assert client.get(payer + '/receipt.pdf').status_code == 409
    replay = client.post('/api/v1/public/pages/' + token + '/submit', json=body, headers={'Idempotency-Key': 'submit-operation-0001'})
    assert replay.json()['token'] == result.json()['token']
    for _ in range(2):
        assert client.post(payer + '/test-payment').status_code == 200
    receipt = client.get(payer + '/receipt.pdf')
    assert receipt.status_code == 200
    assert receipt.content.startswith(b'%PDF-')
    assert client.get('/api/v1/public/sessions/not-a-valid-token').status_code == 404
    assert client.get(base + '/payment-pages').status_code == 401

def test_publishing_validation_and_tenant_isolation(environment):
    client, _ = environment
    base = account(client)
    invalid = definition()
    invalid['discount'] = 999999
    assert client.post(base + '/payment-pages', json=invalid, headers={'Idempotency-Key': 'publish-operation-0001'}).status_code == 422
    page = client.post(base + '/payment-pages', json=definition(), headers={'Idempotency-Key': 'publish-operation-0001'}).json()
    account(client, 'second@example.com')
    assert client.get(base + '/payment-pages/' + page['id'] + '/responses').status_code == 404

def test_stable_link_versions_preserve_existing_bills(environment):
    client, _ = environment
    base = account(client)
    data = definition()
    data['questions'][0].update({'identifier': True})
    page = client.post(base + '/payment-pages', json=data, headers={'Idempotency-Key': 'version-publish-001'}).json()
    public = '/api/v1/public/pages/' + page['token']
    session = client.post(public + '/submit', json={'page_version': page['id'], 'name': 'First Customer', 'email': 'first@example.com', 'answers': {'company': 'ID-001'}}, headers={'Idempotency-Key': 'version-submit-001'}).json()['token']
    data['items'][0]['unit_price'] = 25000
    data['questions'][0]['label'] = 'Student ID'
    updated = client.post(base + '/payment-pages/' + page['id'] + '/versions', json=data, headers={'Idempotency-Key': 'version-publish-002'})
    assert updated.status_code == 200, updated.text
    assert updated.json()['token'] == page['token']
    stale = client.post(public + '/submit', json={'page_version': page['id'], 'name': 'Late Customer', 'email': 'late@example.com', 'answers': {'company': 'ID-002'}}, headers={'Idempotency-Key': 'stale-submit-0001'})
    assert stale.status_code == 409
    assert client.get(public).json()['items'][0]['unit_price'] == 25000
    assert client.get('/api/v1/public/sessions/' + session).json()['definition']['items'][0]['unit_price'] == 12550
    rows = client.get(base + '/payment-pages/' + updated.json()['id'] + '/responses').json()['items']
    assert rows[0]['identifiers'] == {'Company': 'ID-001'}
    assert client.get(base + '/payment-pages').json()['items'][0]['responses'] == 1

def test_recipient_and_fixed_answer_enforced(environment):
    client, _ = environment
    base = account(client)
    data = definition()
    data.update({'audience': 'customer', 'recipient_name': 'Chosen Customer', 'recipient_email': 'chosen@example.com'})
    data['questions'][0].update({'editable': False, 'default_value': 'Customer 42'})
    page = client.post(base + '/payment-pages', json=data, headers={'Idempotency-Key': 'recipient-publish-001'}).json()
    public = '/api/v1/public/pages/' + page['token'] + '/submit'
    body = {'page_version': page['id'], 'name': 'Chosen Customer', 'email': 'chosen@example.com', 'answers': {'company': 'Customer 42'}}
    headers = {'Idempotency-Key': 'recipient-submit-001'}
    assert client.post(public, json={**body, 'email': 'other@example.com'}, headers=headers).status_code == 422
    assert client.post(public, json={**body, 'answers': {'company': 'Modified'}}, headers=headers).status_code == 422
    original = client.post(public, json=body, headers=headers)
    assert original.status_code == 201
    repeat = client.post(public, json=body, headers={'Idempotency-Key': 'recipient-submit-002'})
    assert repeat.json()['token'] == original.json()['token']
