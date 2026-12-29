BEGIN;
SET LOCAL lock_timeout='5s';
-- V3 is a physical build of the existing standard traditional rental type.
-- Preserve existing records, function authorization and booking safeguards.
ALTER TABLE public.sauna_inventory DROP CONSTRAINT sauna_inventory_model_check;
ALTER TABLE public.sauna_inventory ADD CONSTRAINT sauna_inventory_model_check
 CHECK(model IS NULL OR model IN('Standard','Original Collection','v1 — Fir/Cedar','v2 — Cedar','v3'));
ALTER TABLE public.sauna_inventory DROP CONSTRAINT sauna_inventory_model_key_check;
ALTER TABLE public.sauna_inventory ADD CONSTRAINT sauna_inventory_model_key_check
 CHECK(model_key IN('standard','original','v1_fir_cedar','v2_cedar','v3'));
ALTER TABLE public.reservations DROP CONSTRAINT reservations_requested_model_key_check;
ALTER TABLE public.reservations ADD CONSTRAINT reservations_requested_model_key_check
 CHECK(requested_model_key IN('v1_fir_cedar','v2_cedar','v3'));

DO $patch$
DECLARE fn regprocedure; src text; patched text;
BEGIN
 FOREACH fn IN ARRAY ARRAY[
  'public.sauna_inventory_sync_taxonomy()'::regprocedure,
  'public.booking_readiness_before_model_waitlist(uuid)'::regprocedure,
  'public.booking_command_before_completion(uuid,text,jsonb)'::regprocedure,
  'public.booking_command_before_model_waitlist(uuid,text,jsonb)'::regprocedure,
  'public.booking_command(uuid,text,jsonb)'::regprocedure
 ] LOOP
  src:=pg_get_functiondef(fn);
  patched:=replace(src,'''v1_fir_cedar'',''v2_cedar''','''v1_fir_cedar'',''v2_cedar'',''v3''');
  patched:=replace(patched,'''v1_fir_cedar'', ''v2_cedar''','''v1_fir_cedar'', ''v2_cedar'', ''v3''');
  IF fn='public.sauna_inventory_sync_taxonomy()'::regprocedure THEN
   patched:=replace(patched,'WHEN ''v2 — Cedar'' THEN ''v2_cedar''','WHEN ''v2 — Cedar'' THEN ''v2_cedar'' WHEN ''v3'' THEN ''v3''');
   patched:=replace(patched,'WHEN ''v2_cedar'' THEN ''v2 — Cedar''','WHEN ''v2_cedar'' THEN ''v2 — Cedar'' WHEN ''v3'' THEN ''v3''');
  END IF;
  IF patched=src THEN RAISE EXCEPTION 'Expected model mapping missing from %',fn;END IF;
  EXECUTE patched;
 END LOOP;
 -- Only aggregate availability is public; keep the existing view and its grants.
 src:=pg_get_viewdef('public.public_sauna_availability'::regclass,true);
 patched:=replace(src,'''v1_fir_cedar''::text, ''v2_cedar''::text','''v1_fir_cedar''::text, ''v2_cedar''::text, ''v3''::text');
 IF patched=src THEN RAISE EXCEPTION 'Expected public availability mapping missing';END IF;
 EXECUTE 'CREATE OR REPLACE VIEW public.public_sauna_availability AS '||patched;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
