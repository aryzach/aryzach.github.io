import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Window } from "happy-dom";
async function mount(
  component: string,
  props: string = "",
  production = false,
) {
  const compiled = await build({
    stdin: {
      contents: `import React,{act}from'react';import{createRoot}from'react-dom/client';import Component from '${component}';globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.flushTest=callback=>act(async()=>{await callback()});globalThis.mountTest=()=>createRoot(document.getElementById('root')).render(<Component ${props}/>);`,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    define: {
      "import.meta.env": "{}",
      "process.env.NODE_ENV": '"development"',
    },
    plugins: [
      {
        name: "runtime-fixture",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/runtime$/ }, () => ({
            path: "runtime",
            namespace: "fixture",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: `export const productionEnabled=${production};export const previewEnabled=${!production};export const services={supabaseUrl:'https://api.example.invalid'};`,
            loader: "js",
          }));
        },
      },
    ],
  });
  const w = new Window({
    url: "http://localhost",
    settings: { enableJavaScriptEvaluation: true },
  });
  w.document.body.innerHTML = '<div id="root"></div>';
  Object.assign(w, {
    MessageChannel: class {
      port1: { onmessage?: () => void } = {};
      port2 = {
        postMessage: () => w.setTimeout(() => this.port1.onmessage?.(), 0),
      };
    },
  });
  w.eval(compiled.outputFiles[0].text);
  const flush = (callback: () => unknown) =>
    (w as any).flushTest(callback) as Promise<void>;
  return { w, flush, render: () => flush((w as any).mountTest) };
}
test("application form appears before role details and preserves answers and request ID on retry", async () => {
  const { w, flush, render } = await mount(
    "./src/pages/FoundingHardwareEngineer",
    "",
    true,
  );
  const sent: any[] = [];
  w.fetch = async (_url: any, init: any) => {
    sent.push(JSON.parse(init.body));
    return new w.Response(
      JSON.stringify(sent.length === 1 ? { error: "Try again" } : { ok: true }),
      { status: sent.length === 1 ? 503 : 201 },
    );
  };
  try {
    await render();
    const d = w.document;
    assert.match(d.body.textContent!, /Founding Hardware Engineer/);
    assert.ok(
      d
        .querySelector("form")!
        .compareDocumentPosition(d.querySelector("article")!) &
        w.Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const form = d.querySelector("form")!;
    const values = {
      name: "Example Applicant",
      phone: "+1 415 555 0123",
      email: "applicant@example.invalid",
      work_url: "https://example.invalid/project",
      built: "My prototype",
      solved: "My independent investigation",
      interest: "Hardware ownership",
    };
    for (const [name, value] of Object.entries(values))
      (form.querySelector(`[name="${name}"]`) as any).value = value;
    assert.equal(form.querySelectorAll("textarea").length, 3);
    await flush(() =>
      form.dispatchEvent(
        new w.Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    assert.match(d.querySelector('[role="alert"]')!.textContent!, /Try again/);
    assert.equal(
      (form.querySelector('[name="built"]') as any).value,
      values.built,
    );
    await flush(() =>
      form.dispatchEvent(
        new w.Event("submit", { bubbles: true, cancelable: true }),
      ),
    );
    assert.match(d.body.textContent!, /Application received/);
    assert.equal(sent[0].request_id, sent[1].request_id);
    assert.deepEqual(sent[1].application, values);
  } finally {
    await w.happyDOM.close();
  }
});
test("preview application never submits and admin review shows complete escaped answers", async () => {
  const preview = await mount("./src/pages/FoundingHardwareEngineer");
  let network = 0;
  preview.w.fetch = async () => {
    network++;
    throw Error("Network disabled");
  };
  try {
    await preview.render();
    await preview.flush(() =>
      preview.w.document
        .querySelector("form")!
        .dispatchEvent(
          new preview.w.Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    assert.equal(network, 0);
    assert.match(preview.w.document.body.textContent!, /This is a preview/);
  } finally {
    await preview.w.happyDOM.close();
  }
  const row = {
    id: "11111111-1111-4111-8111-111111111111",
    role: "Founding Hardware Engineer",
    submitted_at: "2026-12-15T18:00:00Z",
    name: "Example Applicant",
    email: "applicant@example.invalid",
    phone: "4155550123",
  };
  const record = {
    ...row,
    application: {
      ...row,
      work_url: "https://example.invalid/project",
      built: "<script>untrusted answer</script>",
      solved: "Independent problem",
      interest: "Product ownership",
    },
  };
  const read = `onRead={async r=>r.action==='list_hardware_applications'?{applications:${JSON.stringify([row])}}:{application:${JSON.stringify(record)}}}`;
  const admin = await mount("./src/components/admin/ApplicationsPanel", read);
  try {
    await admin.render();
    const d = admin.w.document;
    assert.match(d.body.textContent!, /Example Applicant/);
    await admin.flush(() =>
      [...d.querySelectorAll("button")]
        .find((b) => b.textContent === "View application")!
        .click(),
    );
    assert.match(d.body.textContent!, /untrusted answer/);
    assert.equal(d.querySelectorAll("script").length, 0);
    assert.match(d.body.textContent!, /Independent problem/);
    assert.match(d.body.textContent!, /Product ownership/);
    assert.equal(
      d.querySelector("a")!.getAttribute("rel"),
      "noopener noreferrer",
    );
  } finally {
    await admin.w.happyDOM.close();
  }
});
