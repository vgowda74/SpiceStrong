"""Configure server-only offer provisioning credentials; never print secret values."""
from pathlib import Path
import importlib.util
import json
import re

root = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('partner_deploy', root / 'scripts/deploy-partner-backend.py')
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)

def env(path):
    raw = path.read_bytes()
    source = raw.decode('utf-16') if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else raw.decode('utf-8-sig')
    return dict((k.strip(), v.strip().strip('"').strip("'")) for line in source.splitlines() if '=' in line and not line.startswith('#') for k, v in [line.split('=', 1)])

fastlane = env(root / 'fastlane/.env')
revenuecat = env(Path('C:/Users/v_gow/Spicestrong_secrets/revenuecat.env'))
campaigns = json.loads((root / 'output/partner-store-offers.json').read_text())
private_key = Path(fastlane['ASC_KEY_FILE']).read_text()
account = json.loads(Path(fastlane['GOOGLE_PLAY_SERVICE_ACCOUNT']).read_text())
updates = {
    'PARTNER_ASC_KEY_ID': fastlane['ASC_KEY_ID'],
    'PARTNER_ASC_ISSUER_ID': fastlane['ASC_ISSUER_ID'],
    'PARTNER_ASC_PRIVATE_KEY': private_key,
    'PARTNER_GOOGLE_SERVICE_ACCOUNT': json.dumps(account),
    'PARTNER_APPLE_HALF_OFFER_ID': campaigns['apple']['half_offer_id'],
    'PARTNER_APPLE_FREE_OFFER_ID': campaigns['apple']['free_offer_id'],
    'PARTNER_REVENUECAT_API_KEY': revenuecat['REVENUECAT_V2_API_KEY'],
    'PARTNER_GOOGLE_READY': 'true',
}
deploy.api('/projects/' + deploy.REF + '/secrets', [{'name': name, 'value': value} for name, value in updates.items()])
print('Configured server-only Apple/Google provisioning and new-subscriber verification credentials.')
config = deploy.api('/projects/' + deploy.REF + '/config/auth')
redirects = [v.strip() for v in config.get('uri_allow_list', '').split(',') if v.strip()]
for url in ['https://spicestrong.app/redeem', 'https://spicestrong.app/redeem/']:
    if url not in redirects:
        redirects.append(url)
deploy.api('/projects/' + deploy.REF + '/config/auth', {'uri_allow_list': ','.join(redirects)}, 'PATCH')
deploy.query("INSERT INTO public.partner_products(store,product_id) VALUES('PLAY_STORE','premium_monthly:monthly') ON CONFLICT DO NOTHING")
print('Enabled exact Google monthly product for rewards and added secure offer-claim redirects.')
