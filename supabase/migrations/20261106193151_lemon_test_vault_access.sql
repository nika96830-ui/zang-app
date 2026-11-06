-- Merchant credentials remain encrypted in Vault, never in function source or migrations.
CREATE OR REPLACE FUNCTION public.get_lemon_test_config()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE api_key text; webhook_secret text;
BEGIN
 IF coalesce(auth.jwt()->>'role','') <> 'service_role' THEN
  RAISE EXCEPTION 'Server access required';
 END IF;
 SELECT decrypted_secret INTO api_key FROM vault.decrypted_secrets WHERE name='zang_lemon_test_api_key';
 SELECT decrypted_secret INTO webhook_secret FROM vault.decrypted_secrets WHERE name='zang_lemon_test_webhook_secret';
 IF api_key IS NULL OR webhook_secret IS NULL THEN RAISE EXCEPTION 'Payment configuration missing'; END IF;
 RETURN jsonb_build_object('api_key',api_key,'webhook_secret',webhook_secret,
   'store_id','517188','variant_id','2345820','test_mode',true);
END; $$;
REVOKE ALL ON FUNCTION public.get_lemon_test_config() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_lemon_test_config() TO service_role;
