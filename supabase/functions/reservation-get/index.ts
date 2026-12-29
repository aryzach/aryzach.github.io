import { serveWithMigrationPolicy } from "../_shared/migrationPolicy.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { assignSoonestSauna, convertWaitlistEntry } from "../_shared/assignSauna.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serveWithMigrationPolicy(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  const { id, token } = body ?? {};
  if (!id || !token || typeof id !== "string" || typeof token !== "string") {
    return json({ error: "Missing id or token" }, 400);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: reservation, error } = await supabase
    .from("reservations")
    .select(
      "booking_state, booking_confirmation_mode, booking_install_on, id, first_name, last_name, email, phone, install_address, city, sauna_type_id, preferred_install_at, reservation_status, payment_status, consult_status, contract_status, id_status, hold_created_at, hold_deadline, created_at, sauna_inventory_id, video_consult_booking_id, video_consult_scheduled_at, installation_booking_id, installation_scheduled_at, installation_status, stripe_customer_id, stripe_customer_linkage_missing, ach_status, ach_connected_at, ach_bank_name, ach_bank_last4, ach_last_error, default_payment_method_status, default_payment_method_updated_at, magic_link_opened_at",
    )
    .eq("id", id)
    .eq("secure_token", token)
    .neq("booking_kind", "manual_historical")
    .maybeSingle();

  if (error) {
    console.error("reservation-get error:", error);
    return json({ error: "Server error" }, 500);
  }
  if (!reservation) return json({ error: "Not found" }, 404);

  // Record that the magic link was opened.
  await supabase
    .from("reservations")
    .update({ magic_link_opened_at: new Date().toISOString() })
    .eq("id", id);

  // ---- Auto-assign a sauna once the rental agreement is signed and the photo ID is uploaded ----
  let assignedInventoryId: string | null = reservation.sauna_inventory_id ?? null;
  const {data:authoritativeUnits,error:assignmentLookupError}=await supabase.from('sauna_inventory').select('id,current_customer_id').or(`current_customer_id.eq.${reservation.id},future_customer_id.eq.${reservation.id}`);
  if(assignmentLookupError)return json({error:'Could not verify the assigned sauna'},500);
  const authoritative=(authoritativeUnits||[]).sort((a:any,b:any)=>Number(b.current_customer_id===reservation.id)-Number(a.current_customer_id===reservation.id))[0];
  if(authoritative){assignedInventoryId=authoritative.id;reservation.sauna_inventory_id=authoritative.id;}

  const readyForAssignment =
    reservation.contract_status === "Complete" && reservation.id_status === "Complete";

  if (readyForAssignment && !assignedInventoryId) {
    try {
      const { sauna: pick } = await assignSoonestSauna(supabase, reservation as any, {
        holdStatus: "Reservation Confirmed",
      });
      if (pick) {
        assignedInventoryId = pick.id;
        await supabase
          .from("reservations")
          .update({ sauna_inventory_id: pick.id })
          .eq("id", reservation.id);
        (reservation as any).sauna_inventory_id = pick.id;
        await supabase.from("reservation_events").insert({
          reservation_id: reservation.id,
          event_type: "Sauna Assigned",
          message: "Sauna assigned after agreement and photo ID completion",
          metadata: { sauna_inventory_id: pick.id },
        });
        await convertWaitlistEntry(supabase, reservation.id);
      }
    } catch (e) {
      console.error("sauna auto-assignment failed:", e);
    }
  }

  // Look up sauna inventory hold state
  let sauna_hold: { status: string; is_reserved: boolean } | null = null;
  let assigned_sauna:
    | { id: string; unit_code: string | null; status: string; available_date: string | null }
    | null = null;

  // Fall back to the inventory's own customer columns when the reservation
  // hasn't been linked back to the unit yet.
  if (!assignedInventoryId) {
    const { data: heldUnit } = await supabase
      .from("sauna_inventory")
      .select("id")
      .or(`future_customer_id.eq.${reservation.id},current_customer_id.eq.${reservation.id},reservation_id.eq.${reservation.id}`)
      .limit(1)
      .maybeSingle();
    if (heldUnit) {
      assignedInventoryId = heldUnit.id as string;
      await supabase
        .from("reservations")
        .update({ sauna_inventory_id: heldUnit.id })
        .eq("id", reservation.id)
        .is("sauna_inventory_id", null);
    }
  }

  if (assignedInventoryId) {
    const { data: inv } = await supabase
      .from("sauna_inventory")
      .select("id, unit_code, status, available_date, sauna_type_id, reservation_id, current_customer_id, future_customer_id, style, model_key, locations")
      .eq("id", assignedInventoryId)
      .maybeSingle();
    if (inv) {
      // Units that work both indoors and outdoors carry one canonical type id,
      // so match on style / model / location instead of the exact type id.
      const { data: rtype } = await supabase
        .from("sauna_types").select("style, model_key, location")
        .eq("id", reservation.sauna_type_id).maybeSingle();
      const invModel = ["v1_fir_cedar", "v2_cedar", "v3"].includes(inv.model_key) ? "standard" : inv.model_key;
      const typeMatches = inv.sauna_type_id === reservation.sauna_type_id || (!!rtype &&
        inv.style === rtype.style && invModel === rtype.model_key &&
        (inv.locations ?? []).includes(rtype.location));
      const isReserved = typeMatches &&
        (inv.future_customer_id === reservation.id ||
          inv.current_customer_id === reservation.id ||
          inv.reservation_id === reservation.id) &&
        ["Reservation Hold", "Reserved", "Reservation Confirmed", "Transfer Planned", "Installed", "Returning", "Maintenance", "Incoming"].includes(inv.status);
      sauna_hold = { status: inv.status, is_reserved: isReserved };
      assigned_sauna = {
        id: inv.id as string,
        unit_code: (inv.unit_code as string | null) ?? null,
        status: inv.status as string,
        available_date: (inv.available_date as string | null) ?? null,
      };
    }
  }

  // Only active waitlist entries count; converted/closed entries are historical.
  const { data: waitlistEntry, error: waitlistError } = await supabase
    .from("waitlist_entries")
    .select("id")
    .eq("reservation_id", reservation.id)
    .in("status", ["Open", "Contacted"])
    .limit(1)
    .maybeSingle();
  if (waitlistError) console.error("waitlist status lookup failed:", waitlistError);

  // Return the most recent uploaded photo ID (if any) as a short-lived signed URL.
  let id_photo: { url: string; name: string } | null = null;
  try {
    const { data: files } = await supabase.storage
      .from("reservation-ids")
      .list(id, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    const latest = files?.[0];
    if (latest) {
      const { data: signed } = await supabase.storage
        .from("reservation-ids")
        .createSignedUrl(`${id}/${latest.name}`, 60 * 10);
      if (signed?.signedUrl) {
        id_photo = { url: signed.signedUrl, name: latest.name };
      }
    }
  } catch (e) {
    console.error("id_photo lookup failed:", e);
  }

  const {data:currentBooking}=await supabase.from('reservations').select('booking_state,booking_confirmation_mode,booking_install_on').eq('id',id).single();
  if(currentBooking)Object.assign(reservation,currentBooking);
  return json({ reservation, id_photo, sauna_hold, assigned_sauna, is_waitlisted: !!waitlistEntry });
});