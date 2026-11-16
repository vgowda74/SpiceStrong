// Writes public browser configuration only. Never copy a service-role credential.
const fs = require('node:fs');
const path = require('node:path');
const project = path.resolve(__dirname, '..');
const values = {};
for (const name of ['.env', '.env.production']) {
  const file = path.join(project, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(EXPO_PUBLIC_SUPABASE_URL|EXPO_PUBLIC_SUPABASE_ANON_KEY)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const url = values.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = values.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey || new URL(url).protocol !== 'https:') throw Error('Configure the public Supabase URL and anonymous key first.');
if (anonKey.startsWith('eyJ')) {
  const payload = JSON.parse(Buffer.from(anonKey.split('.')[1], 'base64url').toString());
  if (payload.role !== 'anon') throw Error('Refusing to write a non-anonymous key to the website.');
} else if (!anonKey.startsWith('sb_publishable_')) throw Error('Expected a public Supabase publishable key.');
const site = path.join(project, 'spicestrong-website');
fs.writeFileSync(path.join(site, 'partner-config.js'), '// Public Supabase browser credentials.\nwindow.SPICESTRONG_PARTNERS = ' + JSON.stringify({ url, anonKey }, null, 2) + ';\n');
// Directory routes also work on static hosts that do not support Netlify rewrites.
for (const route of ['partners', 'partner', 'admin']) {
  const folder = path.join(site, route);
  fs.mkdirSync(folder, { recursive: true });
  let html = fs.readFileSync(path.join(site, 'partners.html'), 'utf8');
  if (route === 'admin') html = html.replace('<title>Promotion Partners · SpiceStrong</title>', '<title>Partner Administration · SpiceStrong</title>')
    .replace('Loading partner portal…', 'Loading administration…')
    .replace('<a href="/partner" id="dashboard-link">Dashboard</a>', '<a href="/admin" id="dashboard-link">Partner administration</a>')
    .replace('<a href="/partners" id="refer-link">', '<a href="/partners" id="refer-link" hidden>');
  fs.writeFileSync(path.join(folder, 'index.html'), html);
}
console.log('Updated public partner configuration and static route source files.');
