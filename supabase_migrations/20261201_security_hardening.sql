-- Lumina — güvenlik sertleştirme migration'ı
-- Mevcut bir Supabase projesine uygulamak için SQL Editor'de çalıştırın.
-- Idempotenttir: birden fazla kez çalıştırılabilir.
--
-- Kapsam:
--   1) analytics_logs tablosunda RLS (ham prompt/cevap sızıntısını kapatır)
--   2) shared_sessions public SELECT politikasının kaldırılması
--   3) Paylaşılan oturumlar için TTL kontrollü SECURITY DEFINER RPC

-- ── 1) analytics_logs ────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.analytics_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "analytics_owner_select" ON public.analytics_logs;
CREATE POLICY "analytics_owner_select" ON public.analytics_logs
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "analytics_owner_insert" ON public.analytics_logs;
CREATE POLICY "analytics_owner_insert" ON public.analytics_logs
    FOR INSERT WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON public.analytics_logs FROM anon;

-- ── 2) shared_sessions ───────────────────────────────────────────────────────
ALTER TABLE IF EXISTS public.shared_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shared_sessions_public_read" ON public.shared_sessions;

DROP POLICY IF EXISTS "shared_sessions_owner_select" ON public.shared_sessions;
CREATE POLICY "shared_sessions_owner_select" ON public.shared_sessions
FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "shared_sessions_owner_insert" ON public.shared_sessions;
CREATE POLICY "shared_sessions_owner_insert" ON public.shared_sessions
FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "shared_sessions_owner_delete" ON public.shared_sessions;
CREATE POLICY "shared_sessions_owner_delete" ON public.shared_sessions
FOR DELETE USING (auth.uid() = user_id);

-- ── 3) TTL kontrollü paylaşım okuması ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_shared_session(
    p_public_id text,
    p_ttl_seconds bigint DEFAULT 604800
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_session_id text;
    v_created_at bigint;
    v_session jsonb;
    v_runs jsonb;
BEGIN
    IF p_public_id IS NULL OR length(p_public_id) < 8 OR length(p_public_id) > 128 THEN
        RETURN NULL;
    END IF;

    -- TTL 0 veya negatif "süresiz" anlamına gelmemeli.
    IF p_ttl_seconds IS NULL OR p_ttl_seconds <= 0 THEN
        RETURN NULL;
    END IF;

    SELECT session_id, created_at
      INTO v_session_id, v_created_at
      FROM public.shared_sessions
     WHERE public_id = p_public_id;

    IF v_session_id IS NULL THEN
        RETURN NULL;
    END IF;

    IF (extract(epoch FROM now())::bigint - v_created_at) > p_ttl_seconds THEN
        RETURN NULL;
    END IF;

    SELECT to_jsonb(s) INTO v_session
      FROM public.sessions s
     WHERE s.session_id = v_session_id;

    IF v_session IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]'::jsonb)
      INTO v_runs
      FROM public.runs r
     WHERE r.session_id = v_session_id;

    RETURN jsonb_build_object('session', v_session, 'runs', v_runs);
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_session(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_session(text, bigint) TO anon, authenticated;
