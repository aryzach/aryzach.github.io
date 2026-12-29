BEGIN;
SET LOCAL lock_timeout='5s';
-- The caller can name only a stored signed contract, never a submitted offer.
-- All allocation writes use existing versioned commands under the shared lock.
CREATE FUNCTION public.assign_signed_march_sauna(p_contract_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE c public.contracts; b public.reservations; a public.sauna_inventory; linked public.sauna_inventory;
 day date; result jsonb; version_now integer;
BEGIN
 PERFORM pg_advisory_xact_lock(73417722);
 SELECT * INTO c FROM public.contracts WHERE id=p_contract_id AND status='Signed' AND voided_at IS NULL;
 IF c.id IS NULL OR c.rental_summary_snapshot->>'pricing_variant' IS DISTINCT FROM 'march_2027' THEN RAISE EXCEPTION 'A signed March installation contract is required';END IF;
 IF EXISTS(SELECT 1 FROM public.contracts newer WHERE newer.reservation_id=c.reservation_id AND newer.status='Signed' AND newer.voided_at IS NULL AND newer.signed_at>c.signed_at) THEN RAISE EXCEPTION 'Use the latest signed contract';END IF;
 SELECT * INTO b FROM public.reservations WHERE id=c.reservation_id FOR UPDATE;
 IF b.id IS NULL OR b.booking_state IN('fulfilled','cancelled') OR EXISTS(SELECT 1 FROM public.sauna_inventory WHERE current_customer_id=b.id) THEN RETURN jsonb_build_object('reason','existing_or_closed_rental');END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sauna_types WHERE id=b.sauna_type_id AND style='traditional' AND model_key='standard') THEN RAISE EXCEPTION 'March allocation requires standard traditional';END IF;
 day:=c.preferred_installation_date;
 SELECT * INTO linked FROM public.sauna_inventory WHERE future_customer_id=b.id ORDER BY unit_code LIMIT 1 FOR UPDATE;
 -- Preserve explicit owner allocations; flag an incompatible selection for review.
 IF linked.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.reservation_events k WHERE k.reservation_id=b.id AND k.event_type IN('Booking allocate','Booking confirm') AND k.metadata->>'unit'=linked.id::text) THEN
  IF linked.model_key<>'v3' OR linked.incoming_eta IS DISTINCT FROM date '2027-03-20' THEN RETURN jsonb_build_object('reason','manual_assignment_conflict','assetId',linked.id);END IF;
 END IF;
 IF linked.id IS NOT NULL AND linked.model_key='v3' AND linked.status='Incoming' AND linked.incoming_eta=date '2027-03-20' AND linked.available_date>linked.incoming_eta AND linked.available_date<=day AND linked.condition_state='ready' AND linked.retired_on IS NULL THEN
  RETURN jsonb_build_object('reason','existing_march_assignment','assetId',linked.id);
 END IF;
 -- Remove an earlier automatic assignment and establish a deliberate V3 hold.
 IF b.waitlisted_at IS NULL OR b.requested_model_key IS DISTINCT FROM 'v3' THEN
  PERFORM public.booking_command(gen_random_uuid(),'waitlist',jsonb_build_object('id',b.id,'version',b.booking_version,'saunaTypeId',b.sauna_type_id,'modelKey','v3','reason','Signed March discount requires the March 20 incoming V3 batch; retain signed date and review any arrival conflict.'));
 END IF;
 SELECT * INTO a FROM public.sauna_inventory WHERE model_key='v3' AND style='traditional' AND status='Incoming'
  AND incoming_eta=date '2027-03-20' AND available_date>incoming_eta AND available_date<=day
  AND current_customer_id IS NULL AND future_customer_id IS NULL AND condition_state='ready' AND retired_on IS NULL
  AND (SELECT location FROM public.sauna_types WHERE id=b.sauna_type_id)=ANY(locations)
 ORDER BY available_date,unit_code,id LIMIT 1 FOR UPDATE;
 IF a.id IS NULL THEN RETURN jsonb_build_object('reason',CASE WHEN day<date '2027-03-21' THEN 'arrival_date_conflict' ELSE 'no_incoming_v3_available' END,'waitlisted',true);END IF;
 SELECT booking_version INTO version_now FROM public.reservations WHERE id=b.id;
 result:=public.booking_command(gen_random_uuid(),'allocate',jsonb_build_object('id',b.id,'version',version_now,'assetId',a.id,'installOn',day,'reason','Automatic signed March contract allocation to incoming V3 batch.'));
 INSERT INTO public.reservation_events(reservation_id,event_type,message,metadata) VALUES(b.id,'March batch allocated','Signed March discount assigned to incoming V3 sauna.',jsonb_build_object('contractId',c.id,'sauna_inventory_id',a.id,'unitCode',a.unit_code,'installationDate',day));
 RETURN jsonb_build_object('reason','march_batch_assigned','assetId',a.id,'booking',result);
END; $$;
REVOKE ALL ON FUNCTION public.assign_signed_march_sauna(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.assign_signed_march_sauna(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
