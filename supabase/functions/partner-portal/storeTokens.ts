import { SignJWT, importPKCS8 } from 'npm:jose@5.9.6';
function required(name: string) { const value = Deno.env.get(name); if (!value) throw Error('Store offer configuration is pending.'); return value; }
export async function appleToken() {
  const key = await importPKCS8(required('PARTNER_ASC_PRIVATE_KEY'), 'ES256');
  return new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: required('PARTNER_ASC_KEY_ID'), typ: 'JWT' })
    .setIssuer(required('PARTNER_ASC_ISSUER_ID')).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('5m').sign(key);
}
export async function googleToken() {
  const account = JSON.parse(required('PARTNER_GOOGLE_SERVICE_ACCOUNT'));
  const key = await importPKCS8(account.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(account.client_email)
    .setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('5m').sign(key);
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(12000) });
  const value = await response.json(); if (!response.ok || !value.access_token) throw Error('Google offer authorization is unavailable.');
  return value.access_token as string;
}
