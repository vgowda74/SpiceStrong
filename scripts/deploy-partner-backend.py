"""Deploy only the reviewed SpiceStrong partner backend. Never print credentials."""
import ctypes
import ctypes.wintypes as w
import json
import os
import secrets
from pathlib import Path
import subprocess
import sys
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parent.parent
REF = 'dqghnktxrhsvdkgcjsmc'

class Credential(ctypes.Structure):
    _fields_ = [('Flags', w.DWORD), ('Type', w.DWORD), ('TargetName', w.LPWSTR),
                ('Comment', w.LPWSTR), ('LastWritten', w.FILETIME), ('CredentialBlobSize', w.DWORD),
                ('CredentialBlob', ctypes.POINTER(ctypes.c_ubyte)), ('Persist', w.DWORD),
                ('AttributeCount', w.DWORD), ('Attributes', ctypes.c_void_p),
                ('TargetAlias', w.LPWSTR), ('UserName', w.LPWSTR)]

def credential():
    pointer = ctypes.POINTER(Credential)()
    api = ctypes.windll.advapi32
    if not api.CredReadW('Supabase CLI:supabase', 1, 0, ctypes.byref(pointer)):
        raise RuntimeError('Supabase CLI login unavailable')
    raw = ctypes.string_at(pointer.contents.CredentialBlob, pointer.contents.CredentialBlobSize)
    api.CredFree(pointer)
    return raw.decode('utf-16-le') if b'\x00' in raw else raw.decode()

def save_webhook_credential(value):
    encoded = value.encode('utf-16-le')
    buffer = (ctypes.c_ubyte * len(encoded)).from_buffer_copy(encoded)
    item = Credential()
    item.Type = 1
    item.TargetName = 'SpiceStrong:partner-rewards-webhook'
    item.CredentialBlobSize = len(encoded)
    item.CredentialBlob = ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte))
    item.Persist = 2
    item.UserName = 'SpiceStrong partner backend'
    if not ctypes.windll.advapi32.CredWriteW(ctypes.byref(item), 0):
        raise RuntimeError('Could not preserve webhook secret in Windows Credential Manager')

TOKEN = credential()

def api(path, body=None, method=None):
    req = urllib.request.Request('https://api.supabase.com/v1' + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=45) as response:
            content = response.read()
            return json.loads(content) if content else None
    except urllib.error.HTTPError as error:
        # Management errors can echo SQL, so expose only bounded text for database errors.
        message = error.read().decode()
        if path.endswith('/database/query'):
            raise RuntimeError('Database API HTTP ' + str(error.code) + ': ' + message[:1400]) from None
        raise RuntimeError('Management API HTTP ' + str(error.code) + ' at ' + path) from None

def query(sql):
    return api('/projects/' + REF + '/database/query', {'query': sql})

MIGRATIONS = [
    ('202611150001', 'partner_program'),
    ('202611150002', 'partner_admin_login'),
    ('202611150003', 'shared_free_month'),
    ('202611160001', 'partner_admin_lookup'),
    ('202611160002', 'automatic_partner_offers'),
]

def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'preflight'
    projects = api('/projects')
    target = next((p for p in projects if p['id'] == REF), None)
    if not target or target['name'] != 'SpiceStrong':
        raise RuntimeError('Project identity mismatch; no writes performed')
    print('Confirmed project: SpiceStrong (' + REF + ')', flush=True)
    if mode == 'preflight':
        print(json.dumps(query("SELECT table_schema,table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name ILIKE '%admin%' OR table_name ILIKE 'partner_%')")))
        print(json.dumps(query("SELECT pg_get_functiondef(oid) AS definition FROM pg_proc WHERE proname='spicestrong_is_super_admin'")))
        print(json.dumps(query("SELECT column_name FROM information_schema.columns WHERE table_schema='supabase_migrations' AND table_name='schema_migrations'")))
        config = api('/projects/' + REF + '/config/auth')
        print(json.dumps({k: config.get(k) for k in ['site_url','uri_allow_list','smtp_host','smtp_admin_email','smtp_sender_name']}))
        print('Custom SMTP credential present:', bool(config.get('smtp_pass')))
    elif mode == 'validate-sql':
        if query("SELECT to_regclass('public.partner_accounts') IS NOT NULL AS present")[0]['present']:
            raise RuntimeError('Partner schema already exists; do not repeat creation validation')
        sql = 'BEGIN;\n'
        for version, name in MIGRATIONS:
            source = (ROOT / 'supabase/migrations' / (version + '_' + name + '.sql')).read_text()
            sql += source.removeprefix('BEGIN;').rstrip().removesuffix('COMMIT;') + '\n'
        sql += (ROOT / 'scripts/fixtures/partner-backend.sql').read_text() + '\n'
        sql += "SELECT count(*) AS partner_functions FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'partner_%';\nROLLBACK;"
        print('Transactional schema validation:', json.dumps(query(sql)))
    elif mode == 'apply':
        for version, name in MIGRATIONS:
            applied = query("SELECT EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='" + version + "') AS applied")[0]['applied']
            if applied:
                print('Already recorded:', version, flush=True)
                continue
            source = (ROOT / 'supabase/migrations' / (version + '_' + name + '.sql')).read_text()
            # Record migration history in the same transaction as the schema changes.
            body = source.rstrip().removesuffix('COMMIT;')
            escaped = source.replace("'", "''")
            body += "\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('" + version + "','" + name + "',ARRAY['" + escaped + "']);\nCOMMIT;"
            query(body)
            print('Applied and recorded:', version + '_' + name, flush=True)
    elif mode == 'deploy':
        env = {**os.environ, 'SUPABASE_ACCESS_TOKEN': TOKEN}
        for slug in ['partner-portal', 'partner-rewards-webhook']:
            process = subprocess.run(['npx.cmd', '--no-install', 'supabase', 'functions', 'deploy', slug,
                '--remote=' + REF, '--use-api', '--no-verify-jwt', '--yes'], cwd=ROOT, env=env, capture_output=True, text=True)
            if process.returncode:
                raise RuntimeError('Function deployment failed for ' + slug + ' (exit ' + str(process.returncode) + '): ' + process.stderr[-1800:] + process.stdout[-1800:])
            print('Deployed:', slug, flush=True)
    elif mode == 'configure':
        result = query("INSERT INTO public.partner_admins(user_id) SELECT a.user_id FROM public.spicestrong_super_admins a JOIN auth.users u ON u.id=a.user_id WHERE lower(u.email)='vgowda@gmail.com' AND u.email_confirmed_at IS NOT NULL ON CONFLICT DO NOTHING; SELECT count(*) AS partner_admins FROM public.partner_admins")
        print('Registered existing verified administrator:', json.dumps(result), flush=True)
        existing = {s['name'] for s in api('/projects/' + REF + '/secrets')}
        updates = [{'name': 'PARTNER_SITE_URL', 'value': 'https://spicestrong.app'}]
        if 'PARTNER_REWARDS_WEBHOOK_SECRET' not in existing:
            secret = secrets.token_urlsafe(48)
            save_webhook_credential(secret)
            updates.append({'name': 'PARTNER_REWARDS_WEBHOOK_SECRET', 'value': secret})
        api('/projects/' + REF + '/secrets', updates)
        print('Configured partner site URL and webhook authorization secret; no credential values printed.', flush=True)
        config = api('/projects/' + REF + '/config/auth')
        redirects = [v.strip() for v in (config.get('uri_allow_list') or '').split(',') if v.strip()]
        for url in ['https://spicestrong.app/partner', 'https://spicestrong.app/partner/', 'https://spicestrong.app/admin', 'https://spicestrong.app/admin/']:
            if url not in redirects:
                redirects.append(url)
        api('/projects/' + REF + '/config/auth', {'uri_allow_list': ','.join(redirects)}, 'PATCH')
        print('Added partner redirects while retaining existing mobile callback.', flush=True)
    elif mode == 'verify':
        print(json.dumps(query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'partner_%' ORDER BY table_name")))
        print(json.dumps(query("SELECT version,name FROM supabase_migrations.schema_migrations WHERE version IN ('202611150001','202611150002','202611150003','202611160001','202611160002') ORDER BY version")))
        print(json.dumps([{'slug': f['slug'], 'status': f['status'], 'verify_jwt': f.get('verify_jwt')} for f in api('/projects/' + REF + '/functions') if f['slug'].startswith('partner-')]))
        print('Secret names:', json.dumps([s['name'] for s in api('/projects/' + REF + '/secrets') if s['name'].startswith('PARTNER_') or s['name'] == 'RESEND_API_KEY']))
    else:
        raise RuntimeError('Unknown command')

if __name__ == '__main__':
    main()
