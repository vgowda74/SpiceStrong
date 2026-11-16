"""Connect the existing Google monthly plan without changing Apple products or prices."""
import json
from pathlib import Path
import urllib.request
import urllib.error

raw = Path('C:/Users/v_gow/Spicestrong_secrets/revenuecat.env').read_bytes()
source = raw.decode('utf-16') if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else raw.decode('utf-8-sig')
values = dict((k.strip(), v.strip().strip('"').strip("'")) for line in source.splitlines() if '=' in line and not line.startswith('#') for k, v in [line.split('=', 1)])
key = values['REVENUECAT_V2_API_KEY']
base = '/projects/proj61ac6818'

def call(path, body=None):
    req = urllib.request.Request('https://api.revenuecat.com/v2' + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raise RuntimeError('RevenueCat HTTP ' + str(error.code) + ' at ' + path) from None

def items(path):
    result = []
    while path:
        value = call(path)
        result.extend(value['items'])
        path = value.get('next_page')
        if path:
            path = path.removeprefix('https://api.revenuecat.com/v2').removeprefix('/v2')
    return result

project = next(p for p in items('/projects') if p['id'] == 'proj61ac6818' and p['name'] == 'SpiceStrong')
product = next((p for p in items(base + '/products') if p['app_id'] == 'app361535dc45' and p['store_identifier'] == 'premium_monthly:monthly'), None)
if not product:
    product = call(base + '/products', {'app_id': 'app361535dc45', 'store_identifier': 'premium_monthly:monthly', 'type': 'subscription', 'display_name': 'SpiceStrong Premium Monthly - Google Play'})
offering = next(o for o in items(base + '/offerings') if o['is_current'])
packages = items(base + '/offerings/' + offering['id'] + '/packages')
monthly = next(p for p in packages if p['lookup_key'] == '$rc_monthly')
path = base + '/packages/' + monthly['id']
before = {p['product']['id'] for p in items(path + '/products')}
if product['id'] not in before:
    call(path + '/actions/attach_products', {'products': [{'product_id': product['id'], 'eligibility_criteria': 'all'}]})
after = {p['product']['id'] for p in items(path + '/products')}
assert before.issubset(after) and product['id'] in after
entitlement = next(e for e in items(base + '/entitlements') if e['lookup_key'] == 'premium')
path = base + '/entitlements/' + entitlement['id']
if product['id'] not in {p['id'] for p in items(path + '/products')}:
    call(path + '/actions/attach_products', {'product_ids': [product['id']]})
assert product['id'] in {p['id'] for p in items(path + '/products')}
print('Verified Google monthly product, current monthly package, and premium entitlement; existing Apple mappings preserved.')
