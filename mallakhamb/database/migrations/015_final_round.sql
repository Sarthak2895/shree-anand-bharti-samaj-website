-- Migration 015: final round (second score sheets for the qualifiers)
--
-- The top players of chosen age groups (e.g. the top 3 of U12 / U14 / U18 / A18 Boys and
-- U12 / U14 / U16 / A16 Girls) perform again; the final round ranks all of them together
-- (e.g. top 12).
--
--   * Final-round sheets are ordinary score sheets with set_type = 'final': one per
--     age group x apparatus, one row per qualifier. Their players come from different
--     teams, so team_id is NULL on them.
--   * competitions.final_round keeps the setup as JSON:
--     {"group_ids":[9,10,...],"qualifiers":3,"top":12}
--
-- Safe to re-run.

USE mallakhamb_competition;

ALTER TABLE score_sheets
    MODIFY COLUMN set_type ENUM('compulsory', 'optional', 'final') NOT NULL DEFAULT 'compulsory',
    MODIFY COLUMN team_id INT NULL;

ALTER TABLE competitions
    ADD COLUMN IF NOT EXISTS final_round TEXT NULL;
