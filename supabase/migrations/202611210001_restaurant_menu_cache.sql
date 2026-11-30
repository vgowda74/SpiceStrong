-- Shared, time-limited cache of chain menu facts for Eat Out Smart.
-- Recommendations remain personalized at request time; only menu facts are shared.
CREATE TABLE IF NOT EXISTS restaurant_menu_cache (
  chain_key TEXT PRIMARY KEY,
  chain_name TEXT NOT NULL,
  market_code TEXT NOT NULL DEFAULT 'global',
  menu_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT restaurant_menu_cache_items_array CHECK (jsonb_typeof(menu_items) = 'array'),
  CONSTRAINT restaurant_menu_cache_sources_array CHECK (jsonb_typeof(source_urls) = 'array'),
  CONSTRAINT restaurant_menu_cache_items_limit CHECK (jsonb_array_length(menu_items) <= 40),
  CONSTRAINT restaurant_menu_cache_sources_limit CHECK (jsonb_array_length(source_urls) <= 10)
);

ALTER TABLE restaurant_menu_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read restaurant menu cache" ON restaurant_menu_cache;
CREATE POLICY "Anyone can read restaurant menu cache"
  ON restaurant_menu_cache FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can insert restaurant menu cache" ON restaurant_menu_cache;
CREATE POLICY "Anyone can insert restaurant menu cache"
  ON restaurant_menu_cache FOR INSERT TO anon, authenticated
  WITH CHECK (
    jsonb_typeof(menu_items) = 'array'
    AND jsonb_array_length(menu_items) <= 40
    AND jsonb_typeof(source_urls) = 'array'
    AND jsonb_array_length(source_urls) <= 10
  );

DROP POLICY IF EXISTS "Anyone can update restaurant menu cache" ON restaurant_menu_cache;
CREATE POLICY "Anyone can update restaurant menu cache"
  ON restaurant_menu_cache FOR UPDATE TO anon, authenticated
  USING (true)
  WITH CHECK (
    jsonb_typeof(menu_items) = 'array'
    AND jsonb_array_length(menu_items) <= 40
    AND jsonb_typeof(source_urls) = 'array'
    AND jsonb_array_length(source_urls) <= 10
  );
