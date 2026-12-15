import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Window } from "happy-dom";
test("curriculum navigation persists independent checks and notes locally without any network", async () => {
  const compiled = await build({
    stdin: {
      contents:
        'import React,{act} from "react";import{createRoot}from"react-dom/client";import Academy from"./src/academy/Academy";globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.flushAcademy=callback=>act(async()=>{callback()});globalThis.mountAcademy=()=>createRoot(document.getElementById("root")).render(<Academy/>);',
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    loader: { ".css": "empty" },
    define: {
      "import.meta.env": "{}",
      "import.meta.env.MODE": '"development"',
      "process.env.NODE_ENV": '"development"',
    },
  });
  const w = new Window({
    url: "http://127.0.0.1:5173/learn-certify",
    settings: { enableJavaScriptEvaluation: true },
  });
  // happy-dom lacks the browser task channel used by React's async act().
  Object.assign(w, {
    MessageChannel: class {
      port1: { onmessage?: () => void } = {};
      port2 = {
        postMessage: () => w.setTimeout(() => this.port1.onmessage?.(), 0),
      };
    },
  });
  w.structuredClone = structuredClone;
  w.scrollTo = () => {};
  let network = 0;
  w.fetch = async () => {
    network++;
    throw Error("No network");
  };
  const d = w.document;
  d.body.innerHTML = '<div id="root"></div>';
  // Await React’s render and effects after each input instead of assuming a
  // fixed sleep is long enough on a loaded CI worker.
  const harness = w as unknown as {
    flushAcademy: (callback: () => void) => Promise<void>;
    mountAcademy: () => void;
  };
  const flush = (callback: () => void) => harness.flushAcademy(callback);
  const click = async (text: string) => {
    const b = [...d.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(text),
    );
    assert.ok(b, "missing " + text);
    await flush(() => b.click());
  };
  try {
    w.eval(compiled.outputFiles[0].text);
    await flush(harness.mountAcademy);
    assert.match(d.body.textContent!, /1129/);
    const complete = () =>
      d.querySelector<HTMLInputElement>(
        'input[aria-label="Mark topic 1.1 complete"]',
      )!;
    await flush(() => complete().click());
    const savedCompletion = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    ).entries[0].value;
    assert.match(savedCompletion.completedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(savedCompletion.readings, {});
    assert.deepEqual(savedCompletion.questions, {});
    assert.equal(
      d.querySelector("time")?.getAttribute("datetime"),
      savedCompletion.completedOn,
    );
    await click("How US Electrical Product Regulation Works");
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      9,
    );
    assert.equal(complete().checked, true);
    await flush(() => complete().click());
    assert.equal(d.querySelector("time"), null);
    await flush(() => complete().click());

    await flush(() => {
      d.querySelector<HTMLInputElement>(
        "input[type=checkbox]:not([aria-label])",
      )!.click();
    });
    let state = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    );
    assert.equal(
      Object.values(state.entries[0].value.questions).filter(Boolean).length,
      1,
    );
    assert.equal(Object.keys(state.entries[0].value.readings).length, 0);
    await click("Mark all readings complete");
    state = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    );
    assert.equal(
      Object.values(state.entries[0].value.readings).filter(Boolean).length,
      3,
    );
    assert.equal(
      Object.values(state.entries[0].value.questions).filter(Boolean).length,
      1,
    );
    const input = d.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(
      w.HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(input, "My evidence and open questions");
    await flush(() => {
      input.dispatchEvent(new w.Event("input", { bubbles: true }));
    });
    await click("Save notes");
    await click("All sections");
    await click("How US Electrical Product Regulation Works");
    assert.equal(
      d.querySelector("textarea")!.value,
      "My evidence and open questions",
    );
    await click("Settings & backup");
    assert.match(d.body.textContent!, /Change access password/);
    await click("← Curriculum");
    await click("All sections");
    await click("Final engineering and certification deliverables");
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      17,
    );
    await flush(() => {
      d.querySelector<HTMLInputElement>(
        "input[type=checkbox]:not([aria-label])",
      )!.click();
    });
    const capstone = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    ).entries.find((e: { id: string }) => e.id === "explorer:20.4");
    assert.equal(capstone.value.questions["20.4:q1"], true);
    await click("All sections");
    await click("Control-system verification and validation");
    assert.match(
      d.body.textContent!,
      /communication fault causes the supervisory controller/,
    );
    assert.match(d.body.textContent!, /self-assessment/);
    await click("All sections");
    const navigation = d.querySelector<HTMLSelectElement>(
      'select[aria-label="Go to module"]',
    )!;
    assert.equal(navigation.options.length, 25);
    assert.match(
      navigation.options[7].textContent!,
      /Module 7.*Component Standards/,
    );
    navigation.value = "7";
    await flush(() => {
      navigation.dispatchEvent(new w.Event("change", { bubbles: true }));
    });
    assert.match(d.body.textContent!, /Component Standards and Certification/);
    assert.ok(!d.body.textContent!.includes("No matching topics"));
    await click("All sections");
    assert.match(
      d.body.textContent!,
      /Certification Feasibility and Development Strategy Report/,
    );
    await click("Certification Economics and Product Development Strategy");
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      33,
    );
    for (let i = 1; i <= 3; i++)
      assert.match(
        d.body.textContent!,
        new RegExp("Applied exercise " + i + ":"),
      );
    assert.match(d.body.textContent!, /Stage 7: Commercial deployment/);
    const checks = d.querySelectorAll<HTMLInputElement>(
      "input[type=checkbox]:not([aria-label])",
    );
    await flush(() => {
      checks[27].click();
    });
    const final = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    ).entries.find((e: { id: string }) => e.id === "explorer:24.7");
    assert.equal(final.value.questions["24.7:q28"], true);
    await click("All sections");
    await click(
      "Residential Circuit Loading, Plug Configurations, and Installation Constraints",
    );
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      20,
    );
    assert.match(
      d.body.textContent!,
      /Prepare an electrical feasibility matrix/,
    );
    assert.ok(!d.body.textContent!.includes("supplied text ends early"));
    await click("All sections");
    await click("Fault-Tree Analysis");
    assert.match(d.body.textContent!, /Sauna heater continues generating heat/);
    await flush(() => {
      d.querySelector<HTMLInputElement>(
        "input[type=checkbox]:not([aria-label])",
      )!.click();
    });
    const faultTree = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    ).entries.find((e: { id: string }) => e.id === "explorer:5.3");
    assert.equal(faultTree.value.questions["5.3:q1"], true);
    await click("All sections");
    await click("Heater-Only Versus Complete Sauna Certification");
    assert.ok(!d.body.textContent!.includes("supplied text ends early"));
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      14,
    );
    await click("All sections");
    await click("Capstone: Preliminary High-Current DC Engineering Assessment");
    assert.equal(
      d.querySelectorAll("input[type=checkbox]:not([aria-label])").length,
      33,
    );
    assert.match(d.body.textContent!, /Required deliverables/);
    assert.match(d.body.textContent!, /Final mastery questions/);
    assert.match(d.body.textContent!, /Recommended next steps/);
    const finalChecks = d.querySelectorAll<HTMLInputElement>(
      "input[type=checkbox]:not([aria-label])",
    );
    await flush(() => {
      finalChecks[0].click();
    });
    await flush(() => {
      finalChecks[32].click();
    });
    const notes = d.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(
      w.HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(notes, "My capstone calculations and uncertainty register");
    await flush(() => {
      notes.dispatchEvent(new w.Event("input", { bubbles: true }));
    });
    await click("Save notes");
    await click("All sections");
    await click("Capstone: Preliminary High-Current DC Engineering Assessment");
    assert.equal(
      d.querySelector("textarea")!.value,
      "My capstone calculations and uncertainty register",
    );
    const finalState = JSON.parse(
      w.localStorage.getItem("sf-curriculum-explorer-preview-v1")!,
    ).entries.find((e: { id: string }) => e.id === "explorer:11.11");
    assert.equal(finalState.value.questions["11.11:q1"], true);
    assert.equal(finalState.value.questions["11.11:q33"], true);
    assert.equal(Object.keys(finalState.value.questions).length, 2);
    assert.equal(network, 0);
  } finally {
    await w.happyDOM.close();
  }
});
