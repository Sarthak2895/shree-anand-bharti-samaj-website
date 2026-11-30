-- Migration 016: per age group, average every judge's mark
--
-- age_groups.average_all_judges = TRUE: a player's सरासरी on each apparatus is the plain
-- average of the panel judge marks entered (judges 1-4, nothing struck out); the head
-- judge is not counted.
-- FALSE (default): judges 1-4 only; with all four scored the highest and lowest are
-- struck out and the other two averaged.
--
-- Turned on for U10 / U12 / U14 / U18 Boys and U10 / U12 / U14 / U16 Girls.
-- Safe to re-run.

USE mallakhamb_competition;

ALTER TABLE age_groups
    ADD COLUMN IF NOT EXISTS average_all_judges BOOLEAN NOT NULL DEFAULT FALSE AFTER max_age;

UPDATE age_groups SET average_all_judges = TRUE
WHERE TRIM(group_name) IN ('U10 Boys', 'U12 Boys', 'U14 Boys', 'U18 Boys',
                           'U10 Girls', 'U12 Girls', 'U14 Girls', 'U16 Girls');
