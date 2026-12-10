-- ==============================================================================
-- CaterCrew Live Selfie Auto-Verification Migration
-- Allows verified status to be assigned after live selfie & non-duplicate check
-- Run in your Supabase Project -> SQL Editor
-- ==============================================================================

-- 1. Security Definer RPC for instant worker auto-verification
create or replace function public.auto_verify_worker(p_worker_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_worker record;
begin
  update public.workers
  set status = 'verified',
      verified_at = coalesce(verified_at, now()),
      verification_route = 'GREEN'
  where worker_code = trim(p_worker_code)
  returning id, worker_code, status, verified_at;

  if not found then
    return json_build_object('success', false, 'error', 'Worker not found');
  end if;

  return json_build_object(
    'success', true,
    'worker_code', v_worker.worker_code,
    'status', v_worker.status,
    'verified_at', v_worker.verified_at
  );
end;
$$;

grant execute on function public.auto_verify_worker(text) to anon, authenticated;
