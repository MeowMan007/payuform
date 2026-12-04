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


def test_phone_primary_key_optional_email_and_summary(environment):
    client, _ = environment
    base = account(client)
    data = definition()
    data.update({
        'collect_phone': True,
        'tracking_field': 'phone',
        'require_email': False,
        'accent_color': '#1d4ed8',
        'cta_label': 'Pay & Register',
        'success_heading': 'Registration confirmed',
        'success_message': 'We sent your pass details.',
    })
    page = client.post(base + '/payment-pages', json=data, headers={'Idempotency-Key': 'phone-key-publish-001'}).json()
    public = '/api/v1/public/pages/' + page['token']
    first = client.post(public + '/submit', json={'page_version': page['id'], 'name': 'Asha Rao', 'email': '', 'phone': '9876543210', 'answers': {'company': 'Studio One'}}, headers={'Idempotency-Key': 'phone-submit-0001'})
    assert first.status_code == 201, first.text
    assert client.post('/api/v1/public/sessions/' + first.json()['token'] + '/test-payment').status_code == 200
    second = client.post(public + '/submit', json={'page_version': page['id'], 'name': 'Asha Rao', 'email': 'asha@example.com', 'phone': '+91 98765-43210', 'answers': {'company': 'Studio Two'}}, headers={'Idempotency-Key': 'phone-submit-0002'})
    assert second.status_code == 201, second.text
    customers = client.get(base + '/customers?search=9876543210').json()
    assert customers['total'] == 1
    assert customers['items'][0]['phone'] == '+919876543210'
    summary = client.get(base + '/payment-pages/' + page['id'] + '/phone-summary').json()['items']
    assert len(summary) == 1
    assert summary[0]['phone'] == '+919876543210'
    assert summary[0]['responses'] == 2
    assert summary[0]['paid'] == 1
    assert summary[0]['pending'] == 1
    assert summary[0]['collected'] == 29500
    history = client.get(base + '/collection-phone-history?phone=9876543210').json()
    assert history['responses'] == 2
    assert history['paid'] == 1
    assert history['collected'] == 29500


def test_customizable_addons_adjustable_quantities_and_rich_fields(environment):
    client, _ = environment
    base = account(client)
    data = {
        'title': 'Workshop & Add-ons',
        'business_name': 'Craft Lab',
        'support_email': 'help@craft.example',
        'description': 'Pick seats and extras',
        'items': [
            {'name': 'Seat', 'quantity': 1, 'unit_price': 10000, 'optional': False, 'payer_adjustable_quantity': True, 'max_quantity': 4},
            {'name': 'Printed Kit', 'quantity': 1, 'unit_price': 2500, 'optional': True, 'payer_adjustable_quantity': False, 'max_quantity': 1},
        ],
        'tax_basis_points': 0,
        'discount': 0,
        'questions': [
            {'id': 'topics', 'label': 'Topics', 'kind': 'checkboxes', 'required': True, 'options': ['Design', 'Ledger', 'Deploy']},
            {'id': 'site', 'label': 'Website', 'kind': 'url', 'required': False},
        ],
    }
    page = client.post(base + '/payment-pages', json=data, headers={'Idempotency-Key': 'addon-publish-0001'}).json()
    public = '/api/v1/public/pages/' + page['token'] + '/submit'
    bad_qty = client.post(public, json={'page_version': page['id'], 'name': 'Buyer', 'email': 'b@example.com', 'answers': {'topics': 'Design'}, 'item_quantities': {'0': 9, '1': 0}}, headers={'Idempotency-Key': 'addon-submit-badqty'})
    assert bad_qty.status_code == 422
    bad_url = client.post(public, json={'page_version': page['id'], 'name': 'Buyer', 'email': 'b@example.com', 'answers': {'topics': 'Design', 'site': 'ftp://bad.example'}, 'item_quantities': {'0': 2, '1': 1}}, headers={'Idempotency-Key': 'addon-submit-badurl'})
    assert bad_url.status_code == 422
    good = client.post(public, json={'page_version': page['id'], 'name': 'Buyer', 'email': 'b@example.com', 'answers': {'topics': 'Design\nDeploy', 'site': 'https://craft.example'}, 'item_quantities': {'0': 2, '1': 1}}, headers={'Idempotency-Key': 'addon-submit-good01'})
    assert good.status_code == 201, good.text
    session = '/api/v1/public/sessions/' + good.json()['token']
    status = client.get(session).json()
    assert status['amount'] == 22500
    assert len(status['definition']['items']) == 2
    assert client.post(session + '/test-payment').status_code == 200
    assert client.get(session + '/receipt.pdf').content.startswith(b'%PDF-')
    rows = client.get(base + '/payment-pages/' + page['id'] + '/responses').json()['items']
    assert rows[0]['answers']['Topics'] == 'Design, Deploy'
