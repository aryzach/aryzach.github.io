import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { serveWithMigrationPolicy } from "../_shared/migrationPolicy.ts";
import { validateHardwareApplication } from "../_shared/hardwareApplication.ts";

const origins = [
  "https://sfsaunarental.com",
  "https://www.sfsaunarental.com",
  "https://aryzach.github.io",
  "https://cedar-home-sanctuary.lovable.app",
];
serveWithMigrationPolicy(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
    "Access-Control-Allow-Origin": origins.includes(origin)
      ? origin
      : origins[0],
    "Access-Control-Allow-Headers":
      "content-type, apikey, authorization, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.includes(origin))
    return reply(
      { error: "This application form is not available on this website." },
      403,
    );
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST")
    return reply({ error: "Method not allowed." }, 405);
  if (!req.headers.get("content-type")?.includes("application/json"))
    return reply({ error: "Send a JSON application." }, 415);
  try {
    // Bound the streamed body too, rather than trusting Content-Length.
    const reader = req.body?.getReader();
    if (!reader)
      return reply({ error: "Please complete the application." }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 80000) {
        await reader.cancel();
        return reply({ error: "Application is too long." }, 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return reply({ error: "Invalid application." }, 400);
    }
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      body.website ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        body.request_id || "",
      )
    )
      return reply({ error: "Please reload the form and try again." }, 400);
    let application;
    try {
      application = validateHardwareApplication(body.application);
    } catch (e) {
      return reply({ error: (e as Error).message }, 400);
    }
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const address =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(serviceKey),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode("hardware-application:" + address),
    );
    const ipHash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
    const { error } = await db.rpc("submit_hardware_application", {
      p_request_id: body.request_id,
      p_application: application,
      p_ip_hash: ipHash,
    });
    if (error) {
      if (error.code === "P0429")
        return reply(
          { error: "Too many submissions. Please try again in an hour." },
          429,
        );
      return reply(
        {
          error:
            "We couldn't confirm your application. Please retry using this form.",
        },
        503,
      );
    }
    return reply({ ok: true }, 201);
  } catch {
    return reply(
      {
        error:
          "We couldn't confirm your application. Please retry using this form.",
      },
      503,
    );
  }
});
