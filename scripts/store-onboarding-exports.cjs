/**
 * Compose REVIEW DRAFT store artwork from the existing eight-slide tour.
 * No browser, app runtime, native build, screenshot capture, or image generation.
 * Run: node scripts/store-onboarding-exports.cjs [profile]
 * All generated files stay in output/store-onboarding-drafts/.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'output/store-onboarding-drafts');
const WELCOME = 'app/auth/welcome.tsx';
const HERO = 'components/onboarding/FitnessJourneyHero.tsx';
const LOGO = 'assets/images/home-hub/optimized/header-logo.png';
const FONT = process.env.STORE_ONBOARDING_FONT || 'C:/Windows/Fonts/arial.ttf';
const BOLD_FONT = process.env.STORE_ONBOARDING_BOLD_FONT || 'C:/Windows/Fonts/arialbd.ttf';
const PROFILES = [
  { id: 'apple-iphone-medium', width: 1206, height: 2622, platform: 'ios', spec: 'iPhone with Dynamic Island (medium display)' },
  { id: 'apple-iphone-large', width: 1320, height: 2868, platform: 'ios', spec: 'iPhone with Dynamic Island (large display)' },
  { id: 'apple-ipad-13', width: 2064, height: 2752, platform: 'ios', spec: 'iPad 13-inch display; phone UI source, tablet fidelity unverified' },
  { id: 'google-phone', width: 1080, height: 1920, platform: 'android', spec: 'Google Play phone, portrait 9:16' },
];
const IDS = ['one-app', 'dashboard', 'recipes', 'spicebuilder', 'social-imports', 'cal-tracker', 'workout-planner', 'progress'];
const EXPECTED_LABELS = ['ONE APP', 'DASHBOARD', 'RECIPES', 'SPICEBUILDER', 'SOCIAL IMPORTS', 'CAL TRACKER', 'WORKOUT PLANNER', 'PROGRESS'];
const COLORS = { background: '#FFF8F0', ink: '#172334', muted: '#46566B', accent: '#A94724', border: '#D5DFEB', blue: '#1664D9' };
const SPEC_DATE = '2026-11-28';
const SPECS = {
  apple: 'https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications',
  google: 'https://support.google.com/googleplay/android-developer/answer/9866151?hl=en',
};
const sourceInventory = new Map();
const textCache = new Map();

function relative(file) { return path.relative(ROOT, file).replaceAll('\\', '/'); }
function sha256(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
function escape(text) { return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;'); }
function svg(width, height, content) { return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`); }
function rect(x, y, width, height, fill, radius = 0, stroke = 'none', strokeWidth = 0) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
}

// Parse literal data only. This does not execute, transpile, or compile app code.
function literal(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(property => {
    if (!ts.isPropertyAssignment(property)) throw Error('Only literal tour properties are supported.');
    return [property.name.getText().replace(/^['"]|['"]$/g, ''), literal(property.initializer)];
  }));
  if (ts.isCallExpression(node) && node.expression.getText() === 'require' && node.arguments.length === 1) {
    return literal(node.arguments[0]).replace(/^@\//, '');
  }
  throw Error(`Unsupported tour literal: ${node.getText().slice(0, 70)}`);
}
function readConstant(file, name) {
  const input = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const syntax = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  if (syntax.parseDiagnostics.length) throw Error(`Cannot parse ${file}.`);
  for (const statement of syntax.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText() === name) return literal(declaration.initializer);
    }
  }
  throw Error(`Missing ${name} in ${file}.`);
}
async function inventory(file) {
  if (sourceInventory.has(file)) return sourceInventory.get(file);
  const bytes = fs.readFileSync(path.join(ROOT, file));
  const metadata = await sharp(bytes).metadata();
  const result = { file, width: metadata.width, height: metadata.height, bytes: bytes.length, sha256: sha256(bytes) };
  sourceInventory.set(file, result);
  return result;
}
async function textImage(text, width, size, color, bold = false) {
  const key = JSON.stringify([text, width, size, color, bold]);
  if (!textCache.has(key)) {
    const markup = text === 'SpiceStrong' && bold
      ? '<span foreground="#A51D24">Spice</span><span foreground="#747D88">Strong</span>'
      : `<span foreground="${color}">${escape(text)}</span>`;
    const result = await sharp({ text: {
      text: markup,
      font: `Arial${bold ? ' Bold' : ''} ${size}`,
      fontfile: bold ? BOLD_FONT : FONT,
      width: Math.round(width), align: 'centre', wrap: 'word', rgba: true,
      spacing: Math.round(size * 0.16),
    } }).png().toBuffer({ resolveWithObject: true });
    textCache.set(key, result);
  }
  return textCache.get(key);
}
async function placeText(layers, text, left, top, width, size, color, bold = false) {
  const image = await textImage(text, width, size, color, bold);
  layers.push({ input: image.data, left: Math.round(left + (width - image.info.width) / 2), top: Math.round(top) });
  return top + image.info.height;
}
async function circleImage(file, size, crop, contain = false) {
  await inventory(file);
  let pipeline = sharp(path.join(ROOT, file));
  if (crop) pipeline = pipeline.extract(crop);
  if (contain) {
    const metadata = crop || await sharp(path.join(ROOT, file)).metadata();
    const factor = size * 0.92 / Math.hypot(metadata.width, metadata.height);
    const width = Math.round(metadata.width * factor), height = Math.round(metadata.height * factor);
    const fitted = await pipeline.resize(width, height, { fit: 'inside' }).png().toBuffer();
    const canvas = await sharp({ create: { width: size, height: size, channels: 4, background: '#FFFFFF' } })
      .composite([{ input: fitted, left: Math.round((size - width) / 2), top: Math.round((size - height) / 2) }]).png().toBuffer();
    pipeline = sharp(canvas);
  } else pipeline = pipeline.resize(size, size, { fit: 'cover' });
  return pipeline.composite([
    { input: svg(size, size, `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="white"/>`), blend: 'dest-in' },
  ]).png().toBuffer();
}

async function journey(layers, profile, top, bottom, features) {
  const scale = profile.width / 1320;
  const artworkHeight = bottom - top;
  const cx = profile.width / 2;
  const cy = top + artworkHeight / 2;
  const radiusX = Math.min(profile.width * 0.30, 510);
  const radiusY = artworkHeight * 0.32;
  const size = Math.round(Math.min(240 * scale, artworkHeight * 0.20));
  const nodes = profile.platform === 'android'
    ? features.map(feature => feature.id === 'body-scan' ? { ...feature, id: 'progress', caption: 'Track your\nProgress',
      image: 'assets/images/onboarding/progress-nutrition-v1.jpg' } : feature)
    : features;
  const positions = nodes.length === 6
    ? [[-0.63, -1], [0.63, -1], [-1, 0], [1, 0], [-0.63, 1], [0.63, 1]]
    : [[0, -1], [0.96, -0.3], [0.60, 0.9], [-0.60, 0.9], [-0.96, -0.3]];
  const hub = Math.round(Math.min(300 * scale, artworkHeight * 0.24));
  layers.push({ input: svg(profile.width, profile.height,
    `<circle cx="${cx}" cy="${cy}" r="${hub * 0.63}" fill="none" stroke="#E7D1BD" stroke-width="3"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${hub / 2}" fill="white" stroke="${COLORS.accent}" stroke-width="3"/>`), left: 0, top: 0 });
  const logoSize = Math.round(hub * 0.49);
  layers.push({ input: await circleImage(LOGO, logoSize), left: Math.round(cx - logoSize / 2), top: Math.round(cy - hub * 0.34) });
  await placeText(layers, 'SpiceStrong', cx - hub / 2, cy + hub * 0.18, hub, Math.round(hub * 0.12), COLORS.ink, true);
  await placeText(layers, 'ONE APP', cx - hub / 2, cy + hub * 0.34, hub, Math.round(hub * 0.08), COLORS.accent, true);
  const receipts = [];
  for (let i = 0; i < nodes.length; i++) {
    const feature = nodes[i];
    const [px, py] = positions[i];
    const x = Math.round(cx + px * radiusX - size / 2);
    const y = Math.round(cy + py * radiusY - size / 2 - 20 * scale);
    // The original feature photos contain an iPhone. Android uses only the
    // existing interior UI pixels, excluding hardware and system chrome.
    const original = await inventory(feature.image);
    const crop = profile.platform !== 'android' ? undefined
      : feature.id === 'tracker' ? { left: 142, top: 90, width: 250, height: 480 }
        : feature.id === 'scan-label' ? { left: 270, top: 105, width: 360, height: 680 }
          : feature.id === 'progress' ? { left: 0, top: 78, width: original.width, height: original.height - 78 } : undefined;
    layers.push({ input: await circleImage(feature.image, size, crop, ['tracker', 'scan-label', 'progress'].includes(feature.id)), left: x, top: y });
    await placeText(layers, feature.caption, x - size * 0.18, y + size + 18 * scale, size * 1.36,
      Math.max(24, Math.round(35 * scale)), COLORS.ink, true);
    receipts.push({ source: feature.image, crop: crop ?? null,
      fit: ['tracker', 'scan-label', 'progress'].includes(feature.id) ? 'contain within circle' : 'cover' });
  }
  return receipts;
}

async function uiImage(screenshot, profile) {
  const source = await inventory(screenshot.source);
  const name = path.basename(screenshot.source);
  // Status bars, including the bottom of the Dynamic Island, end before y=78
  // in all reviewed 588px-wide source files.
  // Dashboard has no system chrome; mirror the tour's repeated-header crop.
  const top = name === 'dashboard-stats-v1.jpg' ? Math.floor(source.height * 0.11) : 78;
  const end = name === 'workout-planner-v1.jpg' ? Math.min(1206, source.height) : source.height;
  let segments = [{ left: 0, top, width: source.width, height: end - top }];
  if (profile.platform === 'android' && name === 'workout-planner-v1.jpg') {
    // Remove the complete Apple Watch setup block and its outer whitespace.
    // Preserve the actual UI above and below; do not fabricate a replacement card.
    segments = [
      { left: 0, top, width: source.width, height: 608 - top },
      { left: 0, top: 790, width: source.width, height: end - 790 },
    ];
  }
  const height = segments.reduce((total, segment) => total + segment.height, 0);
  let offset = 0;
  const parts = [];
  for (const segment of segments) {
    parts.push({ input: await sharp(path.join(ROOT, screenshot.source)).extract(segment).png().toBuffer(), left: 0, top: offset });
    offset += segment.height;
  }
  const image = await sharp({ create: { width: source.width, height, channels: 3, background: '#FFFFFF' } }).composite(parts).png().toBuffer();
  return { image, width: source.width, height, source: screenshot.source, segments, label: screenshot.label, description: screenshot.description };
}

async function gallery(layers, feature, profile, top, bottom) {
  const images = [];
  for (const screenshot of feature.screenshots) images.push(await uiImage(screenshot, profile));
  const scale = profile.width / 1320;
  const margin = Math.round(profile.width * 0.065);
  const gap = Math.round(profile.width * 0.022);
  const maxWidth = (profile.width - 2 * margin - (images.length - 1) * gap) / images.length;
  const highlightsHeight = feature.highlights?.length ? 170 * scale : 0;
  const availableHeight = bottom - top - (images.some(image => image.label) ? 62 * scale : 0) - highlightsHeight;
  const maxScale = Math.min(...images.map(image => Math.min(maxWidth / image.width, availableHeight / image.height)), 1.7);
  const sizes = images.map(image => ({ width: Math.round(image.width * maxScale), height: Math.round(image.height * maxScale) }));
  const totalWidth = sizes.reduce((total, size) => total + size.width, 0) + gap * (sizes.length - 1);
  let left = Math.round((profile.width - totalWidth) / 2);
  const tallest = Math.max(...sizes.map(size => size.height));
  const y = Math.round(top + highlightsHeight + Math.max(0, (availableHeight - tallest) * 0.40));
  const receipts = [];
  for (let i = 0; i < images.length; i++) {
    const image = images[i], size = sizes[i];
    const highlight = feature.highlights?.[i];
    if (highlight) {
      const end = await placeText(layers, highlight.title, left, y - highlightsHeight, size.width,
        Math.max(24, Math.round(35 * scale)), COLORS.accent, true);
      await placeText(layers, highlight.body, left, end + 12 * scale, size.width,
        Math.max(21, Math.round(29 * scale)), COLORS.muted);
    }
    if (image.label && feature.label === 'WORKOUT PLANNER') await placeText(layers, image.label, left - 5, y - 62 * scale,
      size.width + 10, Math.max(23, Math.round(34 * scale)), COLORS.muted, true);
    layers.push({ input: svg(profile.width, profile.height,
      rect(left - 9, y - 9, size.width + 18, size.height + 18, '#FFFFFF', Math.round(26 * scale), COLORS.border, 3)), left: 0, top: 0 });
    layers.push({ input: await sharp(image.image).resize(size.width, size.height).png().toBuffer(), left, top: y });
    if (image.label && feature.label !== 'WORKOUT PLANNER') await placeText(layers, image.label, left - 5, y + size.height + 25 * scale,
      size.width + 10, Math.max(23, Math.round(34 * scale)), COLORS.muted, true);
    receipts.push({ source: image.source, sourceSegments: image.segments, outputRect: { left, top: y, ...size }, upscale: Number(maxScale.toFixed(3)), label: image.label, description: image.description, highlight });
    left += size.width + gap;
  }
  return receipts;
}

async function renderSlide(feature, index, profile, heroFeatures) {
  const scale = Math.min(profile.width / 1320, 1.4);
  const margin = Math.round(profile.width * 0.075);
  const textWidth = profile.width - 2 * margin;
  const layers = [];
  const headerTop = Math.round(profile.height * 0.045);
  const logoSize = Math.round(96 * scale), brandGap = Math.round(16 * scale);
  const brand = await textImage('SpiceStrong', textWidth - logoSize - brandGap, Math.round(64 * scale), COLORS.accent, true);
  const brandLeft = Math.round((profile.width - logoSize - brandGap - brand.info.width) / 2);
  const zoomedLogo = await sharp(path.join(ROOT, LOGO)).resize(Math.round(logoSize * 1.4), Math.round(logoSize * 1.4)).png().toBuffer();
  const logo = await sharp(zoomedLogo).extract({ left: Math.round(logoSize * 0.2), top: Math.round(logoSize * 0.2), width: logoSize, height: logoSize })
    .composite([{ input: svg(logoSize, logoSize, rect(0, 0, logoSize, logoSize, 'white', logoSize * 0.28)), blend: 'dest-in' }]).png().toBuffer();
  layers.push({ input: logo, left: brandLeft, top: headerTop });
  layers.push({ input: brand.data, left: brandLeft + logoSize + brandGap, top: Math.round(headerTop + (logoSize - brand.info.height) / 2) });
  let y = headerTop + logoSize + 45 * scale;
  const titleSize = Math.round((profile.width / profile.height > 0.6 ? 95 : 82) * scale);
  y = await placeText(layers, feature.title, margin, y, textWidth, titleSize, COLORS.ink, true);
  y += 35 * scale;
  const body = profile.platform === 'android' && index === 0
    ? feature.body.replace('Body Scan 360, ', '') : feature.body;
  y = await placeText(layers, body, margin + 10, y, textWidth - 20, Math.round(40 * scale), COLORS.muted);
  const artworkTop = Math.round(y + 70 * scale);
  const artworkBottom = Math.round(profile.height - Math.max(130 * scale, profile.height * 0.06));
  if (artworkBottom - artworkTop < 600) throw Error(`Insufficient artwork area for ${profile.id}/${IDS[index]}.`);
  const artwork = index === 0
    ? await journey(layers, profile, artworkTop, artworkBottom, heroFeatures)
    : await gallery(layers, feature, profile, artworkTop, artworkBottom);
  // The tour count is source-derived; no store badge, price, testimonial, or CTA.
  const dotSize = Math.round(10 * scale), dotGap = Math.round(17 * scale);
  const dots = EXPECTED_LABELS.map((_, dot) => `<circle cx="${profile.width / 2 + (dot - 3.5) * dotGap}" cy="${profile.height - 64 * scale}" r="${dotSize / 2}" fill="${dot === index ? COLORS.accent : '#DDCDBD'}"/>`).join('');
  layers.push({ input: svg(profile.width, profile.height, dots), left: 0, top: 0 });
  const directory = path.join(OUT, profile.id, 'en-US');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${String(index + 1).padStart(2, '0')}-${IDS[index]}.png`);
  await sharp({ create: { width: profile.width, height: profile.height, channels: 3, background: COLORS.background } })
    .composite(layers).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  const metadata = await sharp(file).metadata();
  const bytes = fs.readFileSync(file);
  if (metadata.width !== profile.width || metadata.height !== profile.height || metadata.hasAlpha || metadata.channels !== 3) throw Error(`Export dimensions or RGB format failed: ${file}`);
  if (profile.platform === 'android' && bytes.length > 8 * 1024 * 1024) throw Error(`Google phone asset exceeds 8 MB: ${file}`);
  return { file: relative(file), profile: profile.id, slide: index + 1, id: IDS[index], title: feature.title,
    body, sourceBody: feature.body, width: metadata.width, height: metadata.height, channels: metadata.channels,
    hasAlpha: metadata.hasAlpha, bytes: bytes.length, sha256: sha256(bytes), artwork,
    alt: `${feature.label}: ${feature.title}`.slice(0, 140),
    platformAdaptations: profile.platform === 'android' ? [
      'iOS system status bars omitted from all UI sources.',
      ...(index === 0 ? ['Progress supplies the sixth circle on Android; the iOS-only guided Body Scan camera is not advertised.'] : []),
      ...(index === 0 ? ['Intro tracker and label-scan photos cropped to interior UI pixels to exclude iPhone hardware and iOS system chrome.'] : []),
      ...(index === 6 ? ['Apple Watch setup block omitted; original app UI above and below joined without replacement UI.'] : []),
    ] : ['Source iOS status bars omitted; dashboard repeated header cropped as in the tour.'],
  };
}

async function contactSheet(profile, files) {
  const columns = 4, tileWidth = 400, padding = 20, header = 65;
  const thumbWidth = tileWidth - 2 * padding;
  const thumbHeight = Math.round(thumbWidth * profile.height / profile.width);
  const tileHeight = thumbHeight + 65;
  const width = columns * tileWidth, height = header + tileHeight * 2;
  const layers = [];
  await placeText(layers, `${profile.id} - REVIEW DRAFT`, 20, 18, width - 40, 25, COLORS.ink, true);
  for (let index = 0; index < files.length; index++) {
    const left = (index % columns) * tileWidth + padding;
    const top = header + Math.floor(index / columns) * tileHeight;
    layers.push({ input: await sharp(path.join(ROOT, files[index].file)).resize(thumbWidth, thumbHeight).png().toBuffer(), left, top });
    await placeText(layers, `${String(index + 1).padStart(2, '0')} ${files[index].id}`, left, top + thumbHeight + 14, thumbWidth, 21, COLORS.ink, true);
  }
  const file = path.join(OUT, `review-${profile.id}.png`);
  await sharp({ create: { width, height, channels: 3, background: '#E8EDF3' } }).composite(layers).removeAlpha().png().toFile(file);
  return { file: relative(file), profile: profile.id, width, height, sha256: sha256(fs.readFileSync(file)) };
}

async function main() {
  if (!fs.existsSync(FONT) || !fs.existsSync(BOLD_FONT)) throw Error('Arial font files missing; set STORE_ONBOARDING_FONT and STORE_ONBOARDING_BOLD_FONT.');
  const all = [readConstant(WELCOME, 'INTRO_FEATURE'), ...readConstant(WELCOME, 'SCREENSHOT_FEATURES')];
  if (all.length !== 8 || all.some((feature, index) => feature.label !== EXPECTED_LABELS[index])) throw Error('Tour order changed; review export mapping before proceeding.');
  const heroFeatures = readConstant(HERO, 'FEATURES');
  if (heroFeatures.length !== 6) throw Error('Intro hero changed; review its artwork mapping.');
  const profiles = process.argv[2] ? PROFILES.filter(profile => profile.id === process.argv[2]) : PROFILES;
  if (!profiles.length) throw Error(`Unknown profile. Use: ${PROFILES.map(profile => profile.id).join(', ')}`);
  fs.mkdirSync(OUT, { recursive: true });
  const files = [];
  const contactSheets = [];
  for (const profile of profiles) {
    for (let index = 0; index < all.length; index++) {
      const receipt = await renderSlide(all[index], index, profile, heroFeatures);
      files.push(receipt);
      console.log(`${profile.id} ${String(index + 1).padStart(2, '0')}-${IDS[index]} ${receipt.width}x${receipt.height}`);
    }
    contactSheets.push(await contactSheet(profile, files.filter(file => file.profile === profile.id)));
  }
  const manifest = {
    status: 'REVIEW_DRAFT_NOT_UPLOADED', source: 'Existing onboarding UI images and literal copy; deterministic Sharp composition. No app/device/simulator captures.',
    sourceTour: { file: WELCOME, sha256: sha256(fs.readFileSync(path.join(ROOT, WELCOME))), slides: all.map((feature, index) => ({ slide: index + 1, id: IDS[index], label: feature.label, title: feature.title, body: feature.body, highlights: feature.highlights || [] })) },
    sourceHero: { file: HERO, sha256: sha256(fs.readFileSync(path.join(ROOT, HERO))) },
    storeSpecs: { checkedOn: SPEC_DATE, ...SPECS }, profiles,
    fonts: [FONT, BOLD_FONT].map(file => ({ file, sha256: sha256(fs.readFileSync(file)) })),
    dependencies: { sharp: require('sharp/package.json').version, typescriptParser: ts.version },
    releaseBlockers: [
      'These are composed review drafts based on existing onboarding images, not verified current-device screenshots.',
      'Most UI source images are 588x1280. Some exports enlarge them; approve sharpness at final display size or supply higher-resolution source images.',
      'iPad exports use supplied phone UI panels; actual iPad layout has not been captured or verified.',
      'Android UI fidelity and feature availability, including health data and activity allowance, require release-build verification.',
      'The Android intro uses Progress for its sixth circle because guided Body Scan requires the iOS native camera.',
      'The Android workout panel joins two original source segments to exclude an Apple Watch-only block; approve against the Android release UI.',
      'Progress source metrics and dates are preserved exactly; final marketing copy and data review is pending.',
    ],
    sources: [...sourceInventory.values()].sort((a, b) => a.file.localeCompare(b.file)), contactSheets, files,
  };
  const manifestName = process.argv[2] ? `manifest-${profiles[0].id}.json` : 'manifest.json';
  fs.writeFileSync(path.join(OUT, manifestName), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Wrote ${files.length} draft PNGs and ${relative(path.join(OUT, manifestName))}`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
