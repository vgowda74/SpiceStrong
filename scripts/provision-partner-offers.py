"""Run the same administrator provisioning action used by the live portal."""
from pathlib import Path
import importlib.util
import json
import urllib.request
import urllib.error

root = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('partner_deploy', root / 'scripts/deploy-partner-backend.py')
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)
keys = deploy.api('/projects/' + deploy.REF + '/api-keys')
service = next(k['api_key'] for k in keys if k['name'] == 'service_role')
anon = next(k['api_key'] for k in keys if k['name'] == 'anon')
base = 'https://' + deploy.REF + '.supabase.co'

def request(path, body, token, apikey):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), headers={
        'Content-Type': 'application/json', 'apikey': apikey, 'Authorization': 'Bearer ' + token,
    })
    try:
        with urllib.request.urlopen(req, timeout=100) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raise RuntimeError('Partner provisioning HTTP ' + str(error.code) + ' at ' + path) from None

link = request('/auth/v1/admin/generate_link', {'type': 'magiclink', 'email': 'vgowda@gmail.com'}, service, service)
auth = request('/auth/v1/verify', {'token_hash': link['hashed_token'], 'type': link['verification_type']}, anon, anon)
token = auth['access_token']
try:
    listing = request('/functions/v1/partner-portal', {'action': 'admin_list'}, token, anon)
    for partner in listing['partners']:
        if partner['status'] != 'active':
            continue
        request('/functions/v1/partner-portal', {'action': 'admin_provision', 'partner_id': partner['id']}, token, anon)
        dashboard = request('/functions/v1/partner-portal', {'action': 'admin_dashboard', 'partner_id': partner['id']}, token, anon)
        print(json.dumps({'partner_id': partner['id'], 'setup': dashboard.get('provisioning'),
            'ready_offers': [{'store': o['store'], 'kind': o['kind']} for o in dashboard['offers']],
            'half_code_ready': bool(dashboard['partner'].get('half_code')), 'free_code_ready': bool(dashboard['partner'].get('free_code'))}), flush=True)
finally:
    request('/auth/v1/logout?scope=local', {}, token, anon)
