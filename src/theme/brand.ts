/** Shared brand roles. Screens choose a role, never their own logo dimensions. */
export const BRAND_ROLES = {
  header: { fontSize: 26, logoSize: 40 },
  compact: { fontSize: 16, logoSize: 30 },
  hero: { fontSize: 38, logoSize: 62 },
  preview: { fontSize: 18, logoSize: 30 },
  export: { fontSize: 28, logoSize: 46 },
} as const;
export type BrandRole = keyof typeof BRAND_ROLES;
export const BRAND_HEADER_NARROW = { fontSize: 24, logoSize: 36 } as const;
export const BRAND_LAYOUT = { gap: 6, cropScale: 1.4, weight: '800' } as const;
