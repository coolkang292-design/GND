-- Read only. Capture twice and compare totals only when stats_reset, dealloc
-- and the shape's variant count are unchanged. No raw query text is returned.
with stats as (
  select
    case
      when query ilike '%workout_sessions%'
        and query ilike '%progress_event%'
        and query ilike '%workout_sets%'
        and query ilike '%workout_images%' then 'feed_session_nested'
      when query ilike '%exercise_catalog%'
        and query ilike '%pgrst_source%'
        and query ilike '%select%' then 'exercise_catalog'
    end as shape,
    calls,
    total_exec_time,
    rows
  from extensions.pg_stat_statements
  where toplevel
    and dbid = (select oid from pg_database where datname = current_database())
)
select
  shape,
  count(*) as variants,
  sum(calls) as calls,
  round(sum(total_exec_time)::numeric, 2) as exec_ms,
  sum(rows) as rows,
  (select stats_reset from extensions.pg_stat_statements_info) as stats_reset,
  (select dealloc from extensions.pg_stat_statements_info) as dealloc
from stats
where shape is not null
group by shape
order by shape;
