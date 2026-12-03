-- DUE DATE LIMITS
-- A safety net so a task can never have a nonsense date (like the year 0000)
-- that would break the pages showing it.
-- 1. Remove any tasks that already have a nonsense date
delete from public.tasks
where due_at < '2000-01-01' or due_at >= '2100-01-01';

-- 2. From now on, the database refuses dates outside 2000–2099
alter table public.tasks
  add constraint tasks_due_at_reasonable
  check (due_at >= '2000-01-01' and due_at < '2100-01-01');