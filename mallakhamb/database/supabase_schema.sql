-- =====================================================================
-- Mallakhamb Competition Manager - PostgreSQL schema for Supabase
-- Equals the MySQL schema.sql + migrations 002-016 combined.
--
-- HOW TO RUN: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Everything lives in its own schema ("mallakhamb"), so it cannot clash with the
-- website's own tables (gallery_items, profiles, publications) in "public".
-- Run it once on an empty project area; it is not meant to be re-run.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS mallakhamb;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
SET search_path TO mallakhamb, public;

-- Replaces MySQL's "ON UPDATE CURRENT_TIMESTAMP"
CREATE OR REPLACE FUNCTION mallakhamb.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END $$;

-- Boolean flags are SMALLINT 0/1 (not BOOLEAN) so the API code, which was written
-- for MySQL TINYINT(1), keeps behaving exactly the same.

-- ---------------------------------------------------------------- users
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    email VARCHAR(100) NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'team_manager', 'judge', 'scorer')),
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_username_role UNIQUE (username, role),
    CONSTRAINT unique_email_role UNIQUE (email, role)
);

CREATE TABLE teams (
    id SERIAL PRIMARY KEY,
    team_name VARCHAR(100) NOT NULL,
    team_code VARCHAR(20) UNIQUE NOT NULL,
    organization_name VARCHAR(150),
    address TEXT,
    city VARCHAR(50),
    state VARCHAR(50),
    country VARCHAR(50) DEFAULT 'India',
    manager_id INT REFERENCES users(id) ON DELETE SET NULL,
    contact_phone VARCHAR(20),
    contact_email VARCHAR(100),
    logo_url VARCHAR(255),
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE competitions (
    id SERIAL PRIMARY KEY,
    competition_name VARCHAR(150) NOT NULL,
    competition_code VARCHAR(30) UNIQUE NOT NULL,
    description TEXT,
    venue VARCHAR(200),
    address TEXT,
    city VARCHAR(50),
    state VARCHAR(50),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    age_reference_date DATE NULL,
    registration_start_date DATE NULL,
    registration_end_date DATE NULL,
    max_teams INT,
    max_players_per_team INT,
    team_best_count INT NULL,
    entry_fee DECIMAL(10,2) DEFAULT 0.00,
    prize_pool DECIMAL(15,2) DEFAULT 0.00,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'registration_open', 'registration_closed', 'ongoing', 'completed', 'cancelled')),
    rules TEXT,
    organizer_name VARCHAR(100),
    organizer_contact VARCHAR(100),
    logo_url VARCHAR(255),
    is_active SMALLINT DEFAULT 1,
    created_by INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    final_round TEXT NULL
);
CREATE INDEX idx_competitions_status ON competitions (status);
CREATE INDEX idx_competitions_dates ON competitions (start_date, end_date);

CREATE TABLE age_groups (
    id SERIAL PRIMARY KEY,
    competition_id INT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    group_name VARCHAR(50) NOT NULL,
    min_age INT NULL,
    max_age INT NULL,
    average_all_judges SMALLINT NOT NULL DEFAULT 0,
    gender TEXT NOT NULL DEFAULT 'mixed' CHECK (gender IN ('male', 'female', 'mixed')),
    sort_order INT NOT NULL DEFAULT 0,
    description TEXT,
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_age_range ON age_groups (min_age, max_age);

CREATE TABLE players (
    id SERIAL PRIMARY KEY,
    team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL DEFAULT '',
    name_marathi VARCHAR(150) NULL,
    date_of_birth DATE NULL,
    gender TEXT NULL CHECK (gender IN ('male', 'female', 'other')),
    age_group_id INT REFERENCES age_groups(id) ON DELETE SET NULL,
    registration_number VARCHAR(30) UNIQUE,
    aadhar_number VARCHAR(12),
    photo_url VARCHAR(255),
    height_cm DECIMAL(5,2),
    weight_kg DECIMAL(5,2),
    category TEXT NULL CHECK (category IN ('pole', 'rope', 'hanging')),
    experience_years INT DEFAULT 0,
    achievements TEXT,
    medical_certificate_url VARCHAR(255),
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_players_team ON players (team_id);
CREATE INDEX idx_players_age_group ON players (age_group_id);
CREATE INDEX idx_players_category ON players (category);

CREATE TABLE competition_categories (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('pole', 'rope', 'hanging')),
    age_group_id INT NOT NULL REFERENCES age_groups(id) ON DELETE CASCADE,
    max_participants INT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_comp_cat_age UNIQUE (competition_id, category, age_group_id)
);

CREATE TABLE competition_registrations (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    registration_date TIMESTAMPTZ DEFAULT NOW(),
    payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
    payment_amount DECIMAL(10,2),
    payment_reference VARCHAR(100),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
    draw_order INT NULL,
    draw_conducted_at TIMESTAMPTZ NULL,
    remarks TEXT,
    approved_by INT REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_comp_team UNIQUE (competition_id, team_id),
    CONSTRAINT unique_competition_draw_order UNIQUE (competition_id, draw_order)
);
CREATE INDEX idx_comp_reg_status ON competition_registrations (status);

CREATE TABLE competition_entries (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    registration_id INT NOT NULL REFERENCES competition_registrations(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    competition_category_id INT NOT NULL REFERENCES competition_categories(id) ON DELETE CASCADE,
    entry_number VARCHAR(20),
    status TEXT DEFAULT 'registered' CHECK (status IN ('registered', 'confirmed', 'withdrawn', 'disqualified')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_player_entry UNIQUE (competition_id, player_id, competition_category_id)
);
CREATE INDEX idx_entries_player ON competition_entries (player_id);
CREATE INDEX idx_entries_category ON competition_entries (competition_category_id);

CREATE TABLE lottery_draws (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    competition_category_id INT NOT NULL REFERENCES competition_categories(id) ON DELETE CASCADE,
    draw_date TIMESTAMPTZ DEFAULT NOW(),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
    conducted_by INT REFERENCES users(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_draw UNIQUE (competition_id, competition_category_id)
);

CREATE TABLE performance_sequences (
    id SERIAL PRIMARY KEY,
    lottery_draw_id INT NOT NULL REFERENCES lottery_draws(id) ON DELETE CASCADE,
    competition_entry_id INT NOT NULL REFERENCES competition_entries(id) ON DELETE CASCADE,
    sequence_number INT NOT NULL,
    performance_status TEXT DEFAULT 'pending' CHECK (performance_status IN ('pending', 'performing', 'completed', 'skipped', 'disqualified')),
    scheduled_time TIME,
    actual_start_time TIMESTAMPTZ NULL,
    actual_end_time TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_sequence UNIQUE (lottery_draw_id, sequence_number),
    CONSTRAINT unique_entry_sequence UNIQUE (lottery_draw_id, competition_entry_id)
);
CREATE INDEX idx_perf_status ON performance_sequences (performance_status);

CREATE TABLE judge_panels (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    competition_category_id INT NOT NULL REFERENCES competition_categories(id) ON DELETE CASCADE,
    panel_name VARCHAR(100) NOT NULL,
    panel_code VARCHAR(20),
    is_active SMALLINT DEFAULT 1,
    created_by INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_panels_competition ON judge_panels (competition_id);

CREATE TABLE panel_members (
    id SERIAL PRIMARY KEY,
    panel_id INT NOT NULL REFERENCES judge_panels(id) ON DELETE CASCADE,
    judge_id INT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_name VARCHAR(100) NULL,
    position TEXT NOT NULL DEFAULT 'judge_1'
        CHECK (position IN ('judge_1', 'judge_2', 'judge_3', 'judge_4', 'judge_5', 'scorer', 'time_keeper')),
    role TEXT DEFAULT 'judge' CHECK (role IN ('head_judge', 'judge', 'technical_judge')),
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_panel_judge UNIQUE (panel_id, judge_id),
    CONSTRAINT unique_panel_position UNIQUE (panel_id, position),
    CONSTRAINT chk_member_identity CHECK (
        (judge_id IS NOT NULL AND member_name IS NULL)
     OR (judge_id IS NULL AND member_name IS NOT NULL)
    ),
    CONSTRAINT chk_free_text_slots CHECK (
        member_name IS NULL OR position IN ('scorer', 'time_keeper')
    )
);

CREATE TABLE competition_judges (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    judge_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'withdrawn')),
    registered_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_comp_judge UNIQUE (competition_id, judge_id)
);
CREATE INDEX idx_comp_judges_status ON competition_judges (competition_id, status);

CREATE TABLE panel_scorers (
    id SERIAL PRIMARY KEY,
    panel_id INT NOT NULL REFERENCES judge_panels(id) ON DELETE CASCADE,
    scorer_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_panel_scorer UNIQUE (panel_id, scorer_id)
);

CREATE TABLE scoring_criteria (
    id SERIAL PRIMARY KEY,
    competition_id INT REFERENCES competitions(id) ON DELETE CASCADE,
    criteria_name VARCHAR(100) NOT NULL,
    description TEXT,
    max_points DECIMAL(5,2) NOT NULL,
    weight_percentage DECIMAL(5,2) DEFAULT 100.00,
    category TEXT CHECK (category IN ('pole', 'rope', 'hanging')),
    is_default SMALLINT DEFAULT 0,
    is_active SMALLINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE scores (
    id SERIAL PRIMARY KEY,
    performance_sequence_id INT NOT NULL REFERENCES performance_sequences(id) ON DELETE CASCADE,
    panel_member_id INT NOT NULL REFERENCES panel_members(id) ON DELETE CASCADE,
    scoring_criteria_id INT NOT NULL REFERENCES scoring_criteria(id) ON DELETE CASCADE,
    score DECIMAL(5,2) NOT NULL,
    remarks TEXT,
    entered_by INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entered_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_score UNIQUE (performance_sequence_id, panel_member_id, scoring_criteria_id)
);
CREATE INDEX idx_scores_performance ON scores (performance_sequence_id);

CREATE TABLE final_scores (
    id SERIAL PRIMARY KEY,
    competition_entry_id INT NOT NULL REFERENCES competition_entries(id) ON DELETE CASCADE,
    total_score DECIMAL(8,2) NOT NULL,
    average_score DECIMAL(5,2),
    rank_position INT,
    rank_status TEXT DEFAULT 'participant' CHECK (rank_status IN ('gold', 'silver', 'bronze', 'participant')),
    is_disqualified SMALLINT DEFAULT 0,
    disqualification_reason TEXT,
    calculated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_final UNIQUE (competition_entry_id)
);
CREATE INDEX idx_final_rank ON final_scores (rank_position);

CREATE TABLE activity_logs (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50),
    entity_id INT,
    old_value TEXT,
    new_value TEXT,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_logs_user ON activity_logs (user_id);
CREATE INDEX idx_logs_entity ON activity_logs (entity_type, entity_id);
CREATE INDEX idx_logs_created ON activity_logs (created_at);

CREATE TABLE score_sheets (
    id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    competition_category_id INT NOT NULL REFERENCES competition_categories(id) ON DELETE CASCADE,
    team_id INT NULL REFERENCES teams(id) ON DELETE CASCADE,
    panel_id INT NULL REFERENCES judge_panels(id) ON DELETE SET NULL,
    set_type TEXT NOT NULL DEFAULT 'compulsory' CHECK (set_type IN ('compulsory', 'optional', 'final')),
    event_number VARCHAR(20) NULL,
    team_points DECIMAL(9,3) NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
    remarks TEXT,
    form_details TEXT NULL,
    created_by INT REFERENCES users(id) ON DELETE SET NULL,
    submitted_by INT REFERENCES users(id) ON DELETE SET NULL,
    submitted_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_sheet UNIQUE (competition_id, competition_category_id, team_id, set_type)
);
CREATE INDEX idx_sheets_competition ON score_sheets (competition_id);

CREATE TABLE score_sheet_entries (
    id SERIAL PRIMARY KEY,
    score_sheet_id INT NOT NULL REFERENCES score_sheets(id) ON DELETE CASCADE,
    player_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    competition_entry_id INT NULL REFERENCES competition_entries(id) ON DELETE SET NULL,
    row_no INT NOT NULL,
    performance_time VARCHAR(10) NULL,
    head_judge_score DECIMAL(5,2) NULL,
    judge1_score DECIMAL(5,2) NULL,
    judge2_score DECIMAL(5,2) NULL,
    judge3_score DECIMAL(5,2) NULL,
    judge4_score DECIMAL(5,2) NULL,
    deduction DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    average_score DECIMAL(6,3) NULL,
    final_score DECIMAL(6,3) NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_sheet_player UNIQUE (score_sheet_id, player_id)
);
CREATE INDEX idx_sheet_row ON score_sheet_entries (score_sheet_id, row_no);

-- -------------------------------------------- updated_at triggers
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','teams','players','competitions','competition_registrations',
    'competition_entries','performance_sequences','competition_judges','scores','score_sheets','score_sheet_entries']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%s_updated BEFORE UPDATE ON mallakhamb.%I
                    FOR EACH ROW EXECUTE FUNCTION mallakhamb.set_updated_at()', t, t);
  END LOOP;
END $$;

-- ------------------------------------------------------- views
CREATE VIEW v_competition_standings WITH (security_invoker = true) AS
SELECT c.id AS competition_id, c.competition_name, cc.category, ag.group_name AS age_group,
       t.team_name, CONCAT(p.first_name, ' ', p.last_name) AS player_name,
       fs.total_score, fs.average_score, fs.rank_position, fs.rank_status
FROM final_scores fs
JOIN competition_entries ce ON fs.competition_entry_id = ce.id
JOIN competition_categories cc ON ce.competition_category_id = cc.id
JOIN competitions c ON ce.competition_id = c.id
JOIN age_groups ag ON cc.age_group_id = ag.id
JOIN players p ON ce.player_id = p.id
JOIN teams t ON p.team_id = t.id
ORDER BY c.id, cc.id, fs.rank_position;

CREATE VIEW v_performance_schedule WITH (security_invoker = true) AS
SELECT c.competition_name, cc.category, ag.group_name AS age_group, ps.sequence_number,
       t.team_name, CONCAT(p.first_name, ' ', p.last_name) AS player_name,
       ps.performance_status, ps.scheduled_time
FROM performance_sequences ps
JOIN lottery_draws ld ON ps.lottery_draw_id = ld.id
JOIN competition_entries ce ON ps.competition_entry_id = ce.id
JOIN competition_categories cc ON ld.competition_category_id = cc.id
JOIN competitions c ON ld.competition_id = c.id
JOIN age_groups ag ON cc.age_group_id = ag.id
JOIN players p ON ce.player_id = p.id
JOIN teams t ON p.team_id = t.id
ORDER BY c.id, cc.id, ps.sequence_number;

-- ------------------------------------------------ default data
INSERT INTO age_groups (group_name, min_age, max_age, description) VALUES
('Sub-Junior', 6, 10, 'Children aged 6 to 10 years'),
('Junior', 11, 14, 'Children aged 11 to 14 years'),
('Sub-Youth', 15, 17, 'Youth aged 15 to 17 years'),
('Youth', 18, 21, 'Youth aged 18 to 21 years'),
('Senior', 22, 35, 'Adults aged 22 to 35 years'),
('Master', 36, 100, 'Adults aged 36 and above');

INSERT INTO scoring_criteria (criteria_name, description, max_points, weight_percentage, is_default, is_active) VALUES
('Technique', 'Correctness of technique and form', 10.00, 30.00, 1, 1),
('Difficulty', 'Level of difficulty of performed moves', 10.00, 25.00, 1, 1),
('Execution', 'Quality of execution and control', 10.00, 25.00, 1, 1),
('Presentation', 'Overall presentation and grace', 10.00, 10.00, 1, 1),
('Time Management', 'Proper use of allocated time', 10.00, 10.00, 1, 1);

-- Default admin. Username: admin   Password: admin123   (CHANGE IT after first login)
-- The hash is generated here with bcrypt so it matches what the API checks.
INSERT INTO users (username, password_hash, email, role, full_name, is_active) VALUES
('admin', extensions.crypt('admin123', extensions.gen_salt('bf', 10)),
 'admin@mallakhamb.com', 'admin', 'System Administrator', 1);

-- ------------------------------------------------ security
-- The API connects with the database owner role, which bypasses RLS. Turning RLS on
-- (with no policies) and removing access from the public API roles means nobody can
-- read these tables through Supabase's REST API with the anon key.
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'mallakhamb' LOOP
    EXECUTE format('ALTER TABLE mallakhamb.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA mallakhamb FROM anon;
    REVOKE ALL ON ALL TABLES IN SCHEMA mallakhamb FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA mallakhamb FROM authenticated;
    REVOKE ALL ON ALL TABLES IN SCHEMA mallakhamb FROM authenticated;
  END IF;
END $$;
