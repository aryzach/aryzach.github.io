import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sections, topics, matches } from "../src/academy/curriculum.ts";
import {
  counts,
  emptyValue,
  entryId,
  parseBackup,
  validateValue,
  setTopicCompletion,
  type Entry,
} from "../src/academy/engine.ts";
const foundations = JSON.parse(
  readFileSync(
    new URL("./fixtures/curriculum-before-foundations.json", import.meta.url),
    "utf8",
  ),
);
const historicalTopic = (t: (typeof topics)[number]) =>
  t.id === "2.6" ? foundations.original2_6 : t;
test("all complete supplied questions survive verbatim and partial topics stay explicit", () => {
  const dir = new URL("../docs/curriculum-source/", import.meta.url);
  const first = readFileSync(new URL("01-foundations.md", dir), "utf8").split(
    "## SECTION I:",
  )[1];
  const second = readFileSync(
    new URL("02-modules-12-20.md", dir),
    "utf8",
  ).split("## Module 17:")[0];
  const third = readFileSync(new URL("03-modules-17-20.md", dir), "utf8");
  const expected = [
    ...(first + "\n" + second + "\n" + third).matchAll(/^- \[ \] (.+)$/gm),
  ].map((m) => m[1]);
  const actual = topics.flatMap((t) => t.questions);
  for (const question of expected)
    assert.ok(actual.includes(question), question);
  const extension = readFileSync(
    new URL("04-module-20-extension.md", dir),
    "utf8",
  );
  for (const [, question] of extension.matchAll(/^- \[ \] (.+)$/gm))
    assert.ok(actual.includes(question), question);
  assert.equal(sections.length, 24);
  assert.equal(topics.length, 145);
  assert.equal(expected.length, 267);
  assert.deepEqual(
    topics.filter((t) => t.incomplete).map((t) => t.id),
    [],
  );
  for (const t of topics)
    for (const r of t.readings) {
      assert.match(r.url, /^https:\/\//);
      assert.ok(r.summary && r.scope && r.relevance);
      if (r.url.includes("shopulstandards")) assert.ok(r.access);
    }
  assert.equal(topics.flatMap((t) => t.readings).length, 364);
});
test("reading completion does not imply understanding; backups validate before writes", () => {
  const t = topics[0],
    v = emptyValue();
  v.readings[t.readings[0].id] = true;
  v.notes = "Personal evidence";
  const entries: Entry[] = [
    { id: entryId(t.id), kind: "note", value: v, version: 1, updatedAt: "" },
  ];
  assert.equal(counts([t], entries).readings, 1);
  assert.equal(counts([t], entries).questions, 0);
  const backup = JSON.stringify({
    format: "sf-curriculum-explorer",
    version: 1,
    topics: [{ topic: t.id, value: v }],
  });
  assert.deepEqual(parseBackup(backup), [{ topic: t.id, value: v }]);
  assert.throws(() => validateValue(t.id, { ...v, questions: { fake: true } }));
  assert.throws(() =>
    parseBackup(backup.replace("Personal evidence", "x".repeat(30001))),
  );
  assert.throws(() =>
    parseBackup(
      JSON.stringify({
        format: "sf-curriculum-explorer",
        version: 1,
        topics: [
          { topic: t.id, value: v },
          { topic: t.id, value: v },
        ],
      }),
    ),
  );
  assert.ok(matches(t, "recognition requirements"));
  assert.ok(matches(t, "REGULATORY", sections[0]));
});

test("extension preserves all Modules 1–19 and every previous progress identity", () => {
  const baseline = JSON.parse(
    readFileSync(
      new URL("./fixtures/curriculum-extension-baseline.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(
    createHash("sha256")
      .update(
        JSON.stringify(
          sections
            .filter(
              (s) => Number(s.id) < 20 && foundations.sectionIds.includes(s.id),
            )
            .map((s) => ({ ...s, topics: s.topics.map(historicalTopic) })),
        ),
      )
      .digest("hex"),
    baseline.modules1To19Hash,
  );
  const current = sections.find((s) => s.id === "20")!;
  for (const before of baseline.module20.topics) {
    const after = current.topics.find((t) => t.id === before.id)!;
    assert.deepEqual(
      after.questions.slice(0, before.questions.length),
      before.questions,
    );
    for (const r of before.readings) {
      const kept = after.readings.find((x) => x.id === r.id)!;
      for (const [key, value] of Object.entries(r))
        assert.deepEqual(kept[key], value);
    }
    const v = emptyValue();
    for (let i = 0; i < before.questions.length; i++)
      v.questions[before.id + ":q" + (i + 1)] = true;
    for (const r of before.readings) v.readings[r.id] = true;
    assert.deepEqual(validateValue(before.id, v), v);
  }
  assert.equal(topics.flatMap((t) => t.questions).length, 1129);
  assert.equal(topics.filter((t) => t.exercise).length, 46);
  const emc = topics.find((t) => t.id === "22.4")!;
  assert.equal(emc.readings.length, 2);
  assert.notEqual(emc.readings[0].title, emc.readings[1].title);
  assert.equal(topics.find((t) => t.id === "20.4")!.questions.length, 17);
  for (const t of topics.filter((t) => t.exercise))
    assert.ok(matches(t, t.exercise!.split("\n")[0]));
});

test("final continuation preserves every old topic and all supplied new assignments", () => {
  const baseline = JSON.parse(
    readFileSync(
      new URL(
        "./fixtures/curriculum-through-23-1-baseline.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(
    createHash("sha256")
      .update(
        JSON.stringify(
          topics
            .filter((t) => baseline.topicIds.includes(t.id))
            .map(historicalTopic),
        ),
      )
      .digest("hex"),
    baseline.topicHash,
  );
  for (const name of ["05-modules-23-24.md", "06-topic-24-7-capstone.md"]) {
    let source = readFileSync(
      new URL("../docs/curriculum-source/" + name, import.meta.url),
      "utf8",
    );
    if (name.startsWith("05")) source = source.split("## Topic 24.7:")[0];
    for (const [, q] of source.matchAll(/^- \[ \] (.+)$/gm))
      assert.ok(
        topics.some((t) => t.questions.includes(q)),
        q,
      );
  }
  const final = topics.find((t) => t.id === "24.7")!;
  assert.equal(final.questions.length, 28);
  assert.equal(final.readings.length, 5);
  for (let i = 1; i <= 3; i++)
    assert.ok(final.exercise?.includes("Applied exercise " + i + ":"));
  assert.ok(!final.exercise?.includes("Final mastery questions"));
  assert.ok(
    sections
      .find((s) => s.id === "23")!
      .capstone.includes("Corrective-action procedures."),
  );
  assert.ok(
    sections
      .find((s) => s.id === "24")!
      .capstone.includes("10. **Recommended next actions:**"),
  );
  assert.ok(
    !JSON.stringify(sections).includes(
      "Final Implementation Instruction to Codex",
    ),
  );
  assert.ok(
    topics
      .find((t) => t.id === "23.3")!
      .readings.find((r) => r.title.startsWith("Omron"))!.searchDestination,
  );
  const value = emptyValue();
  value.questions["24.7:q28"] = true;
  value.readings["24.7:r5"] = true;
  assert.deepEqual(validateValue("24.7", value), value);
});

test("foundation additions preserve prior identities and every supplied assignment", () => {
  const previous = topics.filter(
    (t) => foundations.topicIds.includes(t.id) && t.id !== "2.6",
  );
  assert.equal(
    createHash("sha256").update(JSON.stringify(previous)).digest("hex"),
    foundations.unchangedTopicsHash,
  );
  const branch = topics.find((t) => t.id === "2.6")!;
  assert.equal(branch.questions[0], foundations.original2_6.questions[0]);
  assert.equal(branch.questions.length, 16);
  const saved = emptyValue();
  saved.questions["2.6:q1"] = true;
  saved.notes = "Previous personal notes";
  assert.deepEqual(validateValue("2.6", saved), saved);
  assert.equal(branch.incomplete, false);
  for (const file of ["07-topic-2-6-modules-3-4.md", "08-modules-5-6.md"]) {
    const source = readFileSync(
      new URL("../docs/curriculum-source/" + file, import.meta.url),
      "utf8",
    );
    const blocks = source.split(/^#+ Topic /m).slice(1);
    for (const block of blocks) {
      const id = block.match(/^(\d+\.\d+):/)![1];
      const topic = topics.find((t) => t.id === id)!;
      assert.ok(topic.why && topic.objectives.length, id);
      for (const [, q] of block.matchAll(/^- \[ \] (.+)$/gm))
        assert.ok(topic.questions.includes(q), id + ": " + q);
      for (const [, title, , summary] of block.matchAll(
        /\*\*\d+\. \[([^\]]+)\]\(([^)]+)\)\*\*\s+?(?:\*\*)?Summary:(?:\*\*)? ([^\n]+)/g,
      )) {
        const reading = topic.readings.find((r) => r.title === title)!;
        assert.ok(reading, id + ": " + title);
        assert.ok(reading.summary.includes(summary), summary);
      }
    }
  }
  for (const id of ["3", "4", "5"])
    assert.ok(sections.find((s) => s.id === id)!.capstone);
  assert.equal(topics.find((t) => t.id === "6.6")!.questions.length, 11);
  assert.equal(topics.find((t) => t.id === "6.6")!.incomplete, false);
  assert.deepEqual(
    sections.map((s) => Number(s.id)),
    [...sections.map((s) => Number(s.id))].sort((a, b) => a - b),
  );
  assert.ok(
    topics
      .find((t) => t.id === "5.1")!
      .readings.find((r) => r.title.startsWith("ISO"))!.access,
  );
});

test("completion preserves all prior topics and adds every received reading and checklist", () => {
  const before = JSON.parse(
    readFileSync(
      new URL("./fixtures/curriculum-before-completion.json", import.meta.url),
      "utf8",
    ),
  );
  const unchanged = topics.filter(
    (t) => before.topicIds.includes(t.id) && t.id !== "6.6",
  );
  assert.equal(
    createHash("sha256").update(JSON.stringify(unchanged)).digest("hex"),
    before.unchangedTopicsHash,
  );
  const completed = topics.find((t) => t.id === "6.6")!;
  assert.deepEqual(
    completed.questions.slice(0, 4),
    before.original6_6.questions,
  );
  assert.deepEqual(completed.readings, before.original6_6.readings);
  const sources = [
    "09-modules-6-8.md",
    "10-modules-8-10.md",
    "11-module-10-continuation.md",
    "12-module-11.md",
    "13-module-11-capstone.md",
  ];
  let readings = 0;
  for (const file of sources) {
    let source = readFileSync(
      new URL("../docs/curriculum-source/" + file, import.meta.url),
      "utf8",
    );
    if (file.startsWith("09"))
      source = source
        .slice(source.indexOf("# Module 6:"))
        .split("## Topic 8.4:")[0];
    if (file.startsWith("10"))
      source = source
        .slice(source.indexOf("# Module 8:"))
        .split("## Topic 10.3:")[0];
    if (file.startsWith("11"))
      source = source.split("# Implementation Reminder")[0];
    if (file.startsWith("12"))
      source = source
        .slice(
          source.indexOf("# Module 11:", source.indexOf("# Module 11:") + 1),
        )
        .split("# Module 11 Capstone:")[0];
    if (file.startsWith("13"))
      source = source.split("# Final Instructions to Codex")[0];
    for (const [, question] of source.matchAll(/^- \[ \] (.+)$/gm))
      assert.ok(
        topics.some((t) => t.questions.includes(question)),
        question,
      );
    const blocks = source.split(/^#+ Topic /m).slice(1);
    for (const block of blocks) {
      const id = block.match(/^(\d+\.\d+):/)![1],
        t = topics.find((t) => t.id === id)!;
      for (const [, title, , summary] of block.matchAll(
        /\*\*\d+\. \[([^\]]+)\]\(([^)]+)\)\*\*\s+(?:\*\*)?Summary:(?:\*\*)? ([^\n]+)/g,
      )) {
        readings++;
        const reading = t.readings.find((r) => r.title === title)!;
        assert.ok(reading, id + ": " + title);
        assert.ok(reading.summary.includes(summary), id + ": " + summary);
      }
      assert.ok(t.why && t.objectives.length, id);
    }
  }
  assert.equal(readings, 119);
  assert.equal(
    topics.find((t) => t.id === "10.6")!.readings.length,
    2,
    "distinct assignments at the same NEC URL retain separate checks",
  );
  assert.deepEqual(
    sections.map((s) => Number(s.id)),
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
  assert.ok(!topics.some((t) => t.incomplete));
  for (const id of ["6", "7", "8", "9"])
    assert.ok(sections.find((s) => s.id === id)!.capstone);
  const final = topics.find((t) => t.id === "11.11")!;
  assert.equal(final.deliverableCount, 15);
  assert.equal(final.questions.length, 33);
  assert.ok(final.exercise!.includes("15. **Recommended next steps:**"));
  assert.ok(
    final.exercise!.includes(
      "8. Distinguish conclusions supported by evidence",
    ),
  );
  assert.equal(topics.find((t) => t.id === "10.10")!.questions.length, 12);
  assert.ok(!JSON.stringify(sections).includes("Instructions to Codex"));
  assert.ok(!JSON.stringify(sections).includes("Implementation Reminder"));
  const progress = emptyValue();
  progress.questions["11.11:q1"] = true;
  progress.questions["11.11:q33"] = true;
  progress.notes = "My preliminary engineering assessment";
  assert.deepEqual(validateValue(final.id, progress), progress);
  assert.throws(() =>
    validateValue(final.id, {
      ...progress,
      questions: { "11.11:q34": true },
    }),
  );
});

test("topic completion records the local date independently and survives backups", () => {
  const value = { ...emptyValue(), notes: "Keep these notes" };
  const done = setTopicCompletion(value, true, new Date(2026, 11, 15, 23, 59));
  assert.equal(done.completedOn, "2026-12-15");
  assert.deepEqual(done.readings, {});
  assert.deepEqual(done.questions, {});
  assert.equal(
    setTopicCompletion(done, true, new Date(2026, 11, 16)).completedOn,
    "2026-12-15",
  );
  const undone = setTopicCompletion(done, false);
  assert.equal(undone.completedOn, null);
  assert.equal(undone.notes, value.notes);
  assert.equal(
    setTopicCompletion(undone, true, new Date(2026, 11, 17)).completedOn,
    "2026-12-17",
  );
  assert.deepEqual(
    parseBackup(
      JSON.stringify({
        format: "sf-curriculum-explorer",
        version: 1,
        topics: [{ topic: "1.1", value: done }],
      }),
    )[0].value,
    done,
  );
  assert.deepEqual(validateValue("1.1", value), value);
  for (const completedOn of [
    true,
    "2026-02-30",
    "2026-12-15T00:00:00Z",
    "invalid",
  ])
    assert.throws(() => validateValue("1.1", { ...value, completedOn }));
});
