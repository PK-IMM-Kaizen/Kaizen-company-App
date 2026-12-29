-- Rollback 20261229000000_shared_rate_limit. Penghitung tidak berisi data pribadi (hanya hash).
drop trigger if exists aspirations_rate_limit on public.aspirations;
drop function if exists private.aspirations_rate_limit();
drop function if exists public.rate_limit_hit(text, integer, integer);
drop function if exists public.rate_limit_peek(text, integer, integer);
drop function if exists public.rate_limit_reset(text);
drop table if exists private.rate_limit_counters;
