#!/usr/bin/env bash
# Synthetic fixtures only. Run after schema on the disposable zang_ci database.
set -euo pipefail
case "${PGHOST:-}" in postgres|127.0.0.1) ;; *) echo 'Only isolated PostgreSQL allowed' >&2; exit 2 ;; esac
test "${PGDATABASE:-}" = zang_ci
db() { psql -X --no-password --set=ON_ERROR_STOP=1 "$@"; }
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
owner=00000000-0000-4000-8000-000000000031
first=00000000-0000-4000-8000-000000000032
second=00000000-0000-4000-8000-000000000033
base=00000000-0000-4000-8000-000000000034
db -q <<SQL
INSERT INTO auth.users(id) VALUES ('$owner');
INSERT INTO public.profiles(id) VALUES ('$owner') ON CONFLICT (id) DO NOTHING;
UPDATE public.profiles SET plan='freelance', subscription_status='active',
 current_period_start=now()-interval '10 minutes', current_period_end=now()+interval '30 days'
 WHERE id='$owner';
INSERT INTO public.meetings(id,user_id,audio_path) VALUES
 ('$base','$owner','fixture.wav'), ('$first','$owner','fixture.wav'), ('$second','$owner','fixture.wav');
SET request.jwt.claim.role='service_role';
SELECT public.apply_time_topup('test','concurrency-fixture','$owner',18000);
SELECT allowed FROM public.admit_zang_individual_ai_usage(
 '$owner','$base','fixture.wav',(now() AT TIME ZONE 'UTC')::date,2147483647,53999,36000);
SQL
admit() {
  db -qAt <<SQL
SET request.jwt.claim.role='service_role';
SELECT allowed,reason FROM public.admit_zang_individual_ai_usage(
 '$owner','$1','fixture.wav',(now() AT TIME ZONE 'UTC')::date,2147483647,1,36000);
SQL
}
admit "$first" >"$dir/one" & left=$!
admit "$second" >"$dir/two" & right=$!
wait "$left"
wait "$right"
test "$(sort "$dir/one" "$dir/two")" = "$(printf '%s\n' 'f|monthly_audio_limit_reached' 't|reserved')"
test "$(db -qAt <<SQL
SELECT bonus_seconds_balance FROM public.profiles WHERE id='$owner';
SELECT sum(duration_seconds) FROM public.ai_usage_events WHERE user_id='$owner';
SELECT count(*) FROM public.meeting_processing_claims WHERE user_id='$owner';
SQL
)" = "$(printf '%s\n' 0 54000 2)"
echo 'PASS: independent clients contended for the last purchased second; one admitted, zero overrun, two total claims'
