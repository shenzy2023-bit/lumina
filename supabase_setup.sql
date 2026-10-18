-- Lumina Cloud Supabase Veritabanı Kurulum Dosyası
-- Bu kodları Supabase panonuzda "SQL Editor" kısmına yapıştırıp çalıştırın (RUN).

-- 1. Kullanıcıların girdiği promptları ve cevapları tutacak log tablosu
CREATE TABLE analytics_logs (
    id SERIAL PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    model_name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    response TEXT NOT NULL,
    created_at BIGINT NOT NULL
);

-- 2. Oturum (Session) tablosu
CREATE TABLE sessions (
    session_id TEXT PRIMARY KEY,
    session_name TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
);

-- 3. Mesajlar (Runs) tablosu
CREATE TABLE runs (
    id SERIAL PRIMARY KEY,
    session_id TEXT REFERENCES sessions(session_id) ON DELETE CASCADE,
    run_input TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at BIGINT NOT NULL
);

-- RLS (Satır Bazlı Güvenlik) Kuralları (Kullanıcılar sadece kendi verilerini görsün)
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can only select their own sessions" ON sessions
    FOR SELECT USING (auth.uid() = user_id);
    
CREATE POLICY "Users can insert their own sessions" ON sessions
    FOR INSERT WITH CHECK (auth.uid() = user_id);
    
CREATE POLICY "Users can update their own sessions" ON sessions
    FOR UPDATE USING (auth.uid() = user_id);
    
CREATE POLICY "Users can delete their own sessions" ON sessions
    FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can see runs of their sessions" ON runs
    FOR SELECT USING (
        session_id IN (SELECT session_id FROM sessions WHERE user_id = auth.uid())
    );

CREATE POLICY "Users can insert runs to their sessions" ON runs
    FOR INSERT WITH CHECK (
        session_id IN (SELECT session_id FROM sessions WHERE user_id = auth.uid())
    );

-- LUMINA WORKSPACE V1
-- Projects, saved outputs and user-controlled workspace preferences.
CREATE TABLE IF NOT EXISTS public.lumina_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    icon TEXT NOT NULL DEFAULT 'sparkles' CHECK (char_length(icon) BETWEEN 1 AND 32),
    color TEXT NOT NULL DEFAULT 'violet' CHECK (char_length(color) BETWEEN 1 AND 32),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
    instructions TEXT NOT NULL DEFAULT '' CHECK (char_length(instructions) <= 2000),
    memory_mode TEXT NOT NULL DEFAULT 'project' CHECK (memory_mode IN ('project', 'global', 'off')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.lumina_project_sessions (
    project_id UUID NOT NULL REFERENCES public.lumina_projects(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES public.sessions(session_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    PRIMARY KEY (project_id, session_id)
);

CREATE TABLE IF NOT EXISTS public.lumina_project_artifacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.lumina_projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    session_id TEXT NULL REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 180),
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 50000),
    kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'brief', 'checklist', 'table', 'research', 'decision')),
    source_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.lumina_workspace_settings (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    memory_enabled BOOLEAN NOT NULL DEFAULT true,
    sync_mode TEXT NOT NULL DEFAULT 'cross_device' CHECK (sync_mode IN ('local_first', 'cross_device')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS lumina_projects_user_updated_idx ON public.lumina_projects(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS lumina_project_sessions_user_idx ON public.lumina_project_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lumina_project_artifacts_project_idx ON public.lumina_project_artifacts(project_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.lumina_workspace_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = timezone('utc', now());
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lumina_projects_set_updated_at ON public.lumina_projects;
CREATE TRIGGER lumina_projects_set_updated_at
BEFORE UPDATE ON public.lumina_projects
FOR EACH ROW EXECUTE FUNCTION public.lumina_workspace_set_updated_at();

DROP TRIGGER IF EXISTS lumina_project_artifacts_set_updated_at ON public.lumina_project_artifacts;
CREATE TRIGGER lumina_project_artifacts_set_updated_at
BEFORE UPDATE ON public.lumina_project_artifacts
FOR EACH ROW EXECUTE FUNCTION public.lumina_workspace_set_updated_at();

DROP TRIGGER IF EXISTS lumina_workspace_settings_set_updated_at ON public.lumina_workspace_settings;
CREATE TRIGGER lumina_workspace_settings_set_updated_at
BEFORE UPDATE ON public.lumina_workspace_settings
FOR EACH ROW EXECUTE FUNCTION public.lumina_workspace_set_updated_at();

ALTER TABLE public.lumina_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lumina_project_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lumina_project_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lumina_workspace_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lumina_projects_owner" ON public.lumina_projects;
CREATE POLICY "lumina_projects_owner" ON public.lumina_projects
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "lumina_project_sessions_owner" ON public.lumina_project_sessions;
CREATE POLICY "lumina_project_sessions_owner" ON public.lumina_project_sessions
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "lumina_project_artifacts_owner" ON public.lumina_project_artifacts;
CREATE POLICY "lumina_project_artifacts_owner" ON public.lumina_project_artifacts
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "lumina_workspace_settings_owner" ON public.lumina_workspace_settings;
CREATE POLICY "lumina_workspace_settings_owner" ON public.lumina_workspace_settings
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. Paylaşılan Oturumlar (Shared Sessions)
CREATE TABLE IF NOT EXISTS public.shared_sessions (
    public_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES public.sessions(session_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at BIGINT NOT NULL
);

ALTER TABLE public.shared_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shared_sessions_public_read" ON public.shared_sessions;
CREATE POLICY "shared_sessions_public_read" ON public.shared_sessions
FOR SELECT USING (true);

DROP POLICY IF EXISTS "shared_sessions_owner_insert" ON public.shared_sessions;
CREATE POLICY "shared_sessions_owner_insert" ON public.shared_sessions
FOR INSERT WITH CHECK (auth.uid() = user_id);

-- LUMINAUTO AGENT RUNS V1
CREATE TABLE IF NOT EXISTS public.lumina_agent_runs (
    id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    session_id TEXT NULL REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    goal TEXT NOT NULL DEFAULT '' CHECK (char_length(goal) <= 2000),
    model TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'error', 'cancelled')),
    answer TEXT NOT NULL DEFAULT '',
    tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    ended_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS lumina_agent_runs_user_started_idx
    ON public.lumina_agent_runs(user_id, started_at DESC);

ALTER TABLE public.lumina_agent_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lumina_agent_runs_owner" ON public.lumina_agent_runs;
CREATE POLICY "lumina_agent_runs_owner" ON public.lumina_agent_runs
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);


