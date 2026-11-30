CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('process-recurring-expenses', '15 0 * * *', 'SELECT public.process_recurring_expenses()');