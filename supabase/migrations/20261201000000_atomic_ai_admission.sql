CREATE OR REPLACE FUNCTION public.admit_meeting_ai_processing(
  p_user_id uuid, p_meeting_id uuid, p_audio_path text, p_period_start date,
  p_monthly_limit integer, p_duration_seconds integer, p_monthly_seconds_limit integer
) RETURNS TABLE (allowed boolean, reason text, used_count integer, used_seconds integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reservation record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may admit audio processing';
  END IF;

  -- Reservation and claim commit together. The subtransaction rolls back any
  -- quota debit when a previously admitted request owns the processing claim.
  SELECT * INTO STRICT reservation
  FROM public.reserve_meeting_ai_usage(
    p_user_id, p_meeting_id, p_period_start, p_monthly_limit,
    p_duration_seconds, p_monthly_seconds_limit
  );
  IF reservation.allowed AND NOT public.claim_meeting_processing(p_user_id, p_meeting_id, p_audio_path)
  THEN
    RAISE EXCEPTION USING ERRCODE = 'Z4001', MESSAGE = 'Meeting already admitted';
  END IF;
  RETURN QUERY SELECT reservation.allowed, reservation.reason, reservation.used_count, reservation.used_seconds;
EXCEPTION WHEN SQLSTATE 'Z4001' THEN
  RETURN QUERY SELECT false, 'meeting_already_processed', 0, 0;
END;
$$;
REVOKE ALL ON FUNCTION public.admit_meeting_ai_processing(uuid, uuid, text, date, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_meeting_ai_processing(uuid, uuid, text, date, integer, integer, integer) TO service_role;
