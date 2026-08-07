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
