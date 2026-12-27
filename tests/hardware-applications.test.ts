import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";
import vm from "node:vm";
import { validateHardwareApplication } from "../supabase/functions/_shared/hardwareApplication.ts";
const application = {
  name: "Example Applicant",
  phone: "+86 138 0013 8000",
  email: "applicant@example.invalid",
  work_url: "https://example.invalid/project",
  built: "A working prototype",
  solved: "An independently resolved problem",
  interest: "Product ownership and hands-on engineering",
};
const migration = readFileSync(
  "supabase/migrations/20261227072400_private_hardware_applications.sql",
  "utf8",
);
test("application validation requires all answers and permits international phones and safe work links", () => {
  assert.deepEqual(
    validateHardwareApplication({
      ...application,
      name: " Example Applicant ",
    }),
    application,
  );
  for (const value of [
    { ...application, interest: "" },
    { ...application, phone: "not a phone" },
    { ...application, email: "invalid" },
    { ...application, built: "x".repeat(5001) },
    { ...application, work_url: "javascript:alert(1)" },
    { ...application, work_url: "https://user:secret@example.invalid" },
    null,
  ])
    assert.throws(() => validateHardwareApplication(value));
});
test("application storage is service-only, bounded, idempotent and rate limited", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;",
    );
    await db.exec(migration);
    for (const role of ["anon", "authenticated"]) {
      assert.equal(
        (
          await db.query(
            "select has_function_privilege($1,'public.list_hardware_applications(timestamptz,uuid)','execute') allowed",
            [role],
          )
        ).rows[0].allowed,
        false,
      );
      assert.equal(
        (
          await db.query(
            "select has_function_privilege($1,'public.submit_hardware_application(uuid,jsonb,text)','execute') allowed",
            [role],
          )
        ).rows[0].allowed,
        false,
      );
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query("select * from recruiting.applications"));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const id = crypto.randomUUID(),
      ip = "a".repeat(64);
    await db.query("select public.submit_hardware_application($1,$2,$3)", [
      id,
      application,
      ip,
    ]);
    await db.query("select public.submit_hardware_application($1,$2,$3)", [
      id,
      application,
      ip,
    ]);
    await assert.rejects(
      db.query("select public.submit_hardware_application($1,$2,$3)", [
        id,
        { ...application, name: "Different" },
        ip,
      ]),
    );
    assert.equal(
      (await db.query("select count(*)::int n from recruiting.applications"))
        .rows[0].n,
      1,
    );
    for (let i = 0; i < 9; i++)
      await db.query("select public.submit_hardware_application($1,$2,$3)", [
        crypto.randomUUID(),
        application,
        ip,
      ]);
    await assert.rejects(
      db.query("select public.submit_hardware_application($1,$2,$3)", [
        crypto.randomUUID(),
        application,
        ip,
      ]),
      /Submission limit/,
    );
    assert.equal(
      (await db.query("select count(*)::int n from recruiting.applications"))
        .rows[0].n,
      10,
    );
    for (let i = 0; i < 45; i++)
      await db.query(
        "insert into recruiting.applications(request_id,payload) values($1,$2)",
        [crypto.randomUUID(), application],
      );
    const page = (
      await db.query("select public.list_hardware_applications() records")
    ).rows[0].records as any[];
    assert.equal(page.length, 50);
    assert.equal(page[0].email, application.email);
    assert.equal(page[0].built, undefined);
    assert.equal(page[0].payload, undefined);
    const last = page.at(-1);
    const next = (
      await db.query(
        "select public.list_hardware_applications($1,$2) records",
        [last.submitted_at, last.id],
      )
    ).rows[0].records as any[];
    assert.equal(next.length, 5);
    assert.equal(new Set([...page, ...next].map((r) => r.id)).size, 55);
    const storedId = (
      await db.query(
        "select id from recruiting.applications where request_id=$1",
        [id],
      )
    ).rows[0].id;
    const detail = (
      await db.query("select public.get_hardware_application($1) record", [
        storedId,
      ])
    ).rows[0].record as any;
    assert.deepEqual(detail.application, application);
  } finally {
    await db.close();
  }
});
test("public intake validates before storing and never exposes application reads", async () => {
  let handler: (req: Request) => Promise<Response>;
  const calls: any[] = [];
  let rpcError: any = null;
  const source = readFileSync(
    "supabase/functions/hardware-application/index.ts",
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(js, {
    exports: {},
    Request,
    Response,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    crypto,
    URL,
    Deno: { env: { get: () => "fixture-service-key" } },
    require: (path: string) => {
      if (path.includes("migrationPolicy"))
        return { serveWithMigrationPolicy: (h: any) => (handler = h) };
      if (path.includes("hardwareApplication"))
        return { validateHardwareApplication };
      if (path.includes("supabase-js"))
        return {
          createClient: () => ({
            rpc: async (name: string, args: any) => {
              calls.push({ name, args });
              return { error: rpcError };
            },
          }),
        };
      throw Error(path);
    },
  });
  const send = (body: any, origin = "https://www.sfsaunarental.com") =>
    handler(
      new Request("https://example.invalid", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          "x-forwarded-for": "192.0.2.5",
        },
        body: JSON.stringify(body),
      }),
    );
  const body = { request_id: crypto.randomUUID(), application };
  assert.equal(
    (
      await send({
        ...body,
        application: { ...application, work_url: "javascript:alert(1)" },
      })
    ).status,
    400,
  );
  assert.equal(calls.length, 0);
  assert.equal((await send(body, "https://other.invalid")).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await send({ ...body, website: "bot" })).status, 400);
  assert.equal(
    (await send({ ...body, padding: "x".repeat(80001) })).status,
    413,
  );
  assert.equal((await send(body)).status, 201);
  assert.equal(calls[0].name, "submit_hardware_application");
  assert.match(calls[0].args.p_ip_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(calls[0].args.p_ip_hash, "192.0.2.5");
  rpcError = { code: "P0429", message: "private" };
  assert.equal((await send(body)).status, 429);
  rpcError = { code: "XX000", message: "private database error" };
  const failed = await send(body);
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private/);
  assert.equal(
    (await handler(new Request("https://example.invalid", { method: "GET" })))
      .status,
    405,
  );
});

test("application review actions use the existing admin password gate", async () => {
  let handler: (req: Request) => Promise<Response>;
  let reads = 0;
  const source = readFileSync("supabase/functions/admin-api/index.ts", "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(js, {
    exports: {},
    Request,
    Response,
    Date,
    console,
    Deno: {
      env: {
        get: (key: string) =>
          key === "ADMIN_PASSWORD" ? "fixture-admin" : "fixture",
      },
    },
    require: (path: string) => {
      if (path.includes("migrationPolicy"))
        return { serveWithMigrationPolicy: (h: any) => (handler = h) };
      if (path.includes("supabase-js"))
        return {
          createClient: () => ({
            rpc: async () => {
              reads++;
              return { data: [], error: null };
            },
          }),
        };
      return {};
    },
  });
  const call = (body: any, password = "") =>
    handler(
      new Request("https://example.invalid", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify(body),
      }),
    );
  assert.equal(
    (await call({ action: "list_hardware_applications" })).status,
    401,
  );
  assert.equal(reads, 0);
  const list = await call(
    { action: "list_hardware_applications" },
    "fixture-admin",
  );
  assert.equal(list.status, 200);
  assert.equal(list.headers.get("cache-control"), "no-store");
  assert.equal(reads, 1);
  assert.equal(
    (
      await call(
        { action: "get_hardware_application", id: "invalid" },
        "fixture-admin",
      )
    ).status,
    400,
  );
  assert.equal(reads, 1);
  assert.equal(
    (
      await call(
        { action: "get_hardware_application", id: crypto.randomUUID() },
        "fixture-admin",
      )
    ).status,
    200,
  );
  assert.equal(reads, 2);
});
