ALTER TABLE public.api_keys DROP CONSTRAINT IF EXISTS api_keys_scopes_valid;
ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_scopes_valid CHECK (
  scopes <@ ARRAY['read','download','upload','manage','ai']::text[] AND array_length(scopes, 1) >= 1);
UPDATE public.api_keys SET scopes = array_append(scopes, 'ai') WHERE 'read' = ANY(scopes) AND NOT ('ai' = ANY(scopes));
ALTER TABLE public.api_keys ALTER COLUMN scopes SET DEFAULT ARRAY['read','download','upload','manage','ai']::text[];