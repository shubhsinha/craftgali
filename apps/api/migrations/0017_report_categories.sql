-- 0017_report_categories.sql
-- PRD privacy rules: urgent removals within 36 hours, intimate images within
-- 2 hours, content under a court or government order within 3 hours.
alter table reports add column if not exists category text not null default 'general'
  check (category in ('general', 'urgent', 'intimate', 'legal'));
