-- supabase/migrations/006_settings_rls_fix.sql
-- Ensures server-side / authenticated inserts and updates on public.settings are permitted
-- Note: Setting SUPABASE_SECRET_KEY (service_role) in server/.env bypasses RLS automatically.

BEGIN;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_service_all" ON public.settings;
CREATE POLICY "settings_service_all" ON public.settings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMIT;
