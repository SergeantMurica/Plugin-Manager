const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const context = { first: "Taylor", rep: "Test Rep", two: "$240", three: "$320", build: "a $3,000 build", variant: 0, order: "MPC12345" };

test("each warranty tone has distinct first, second and last no-answer messages with correct prices", async () => {
  const { VARIANTS } = await import(pathToFileURL(path.join(__dirname, "lib", "scripts.js")));
  for (const variant of VARIANTS) {
    const messages = ["first", "second", "last"].map((attempt) => variant.nudge({ ...context, attempt }));
    assert.equal(new Set(messages).size, 3, variant.name);
    for (const message of [...messages, variant.pitch(context), variant.overcome(context), variant.accept(context)]) {
      assert.doesNotMatch(message, /undefined|\?\?|PC that's a brick|almost ready/);
      assert.match(message, /Taylor/);
    }
    for (const message of messages) {
      assert.match(message, /\$240/);
      assert.match(message, /\$320/);
      assert.match(message, /before pickup or delivery/);
    }
    assert.match(messages[2], /leave the coverage decision with you/);
  }
});

test("warranty and Regular response types render for all existing wording choices", async () => {
  const { TEXTS, EMAILS, WORDINGS } = await import(pathToFileURL(path.join(__dirname, "..", "outreach", "lib", "scripts.js")));
  for (const type of Object.keys(TEXTS)) {
    assert.equal(new Set(TEXTS[type].map((t) => t.id)).size, TEXTS[type].length);
    assert.equal(new Set(EMAILS[type].map((t) => t.id)).size, EMAILS[type].length);
    for (let variant = 0; variant < WORDINGS.length; variant++) {
      for (const template of [...TEXTS[type], ...EMAILS[type]]) {
        assert.doesNotMatch(template.body({ ...context, variant }), /undefined|\?\?/);
      }
    }
  }
  const nudge = TEXTS.warranty.find((t) => t.id === "nudge");
  assert.notEqual(nudge.body({ ...context, attempt: "first" }), nudge.body({ ...context, attempt: "last" }));
  for (const type of ["financing", "abandoned"]) {
    for (const id of ["budget-concern", "tech-check", "reconnect", "callback"]) {
      const template = TEXTS[type].find((t) => t.id === id);
      const wordings = WORDINGS.map((_, variant) => template.body({ ...context, variant }));
      assert.equal(new Set(wordings).size, WORDINGS.length, `${type}:${id}`);
    }
  }
});
