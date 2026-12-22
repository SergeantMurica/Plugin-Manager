const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("./theme.js"), "utf8");

async function loadTheme(stored = {}) {
  const values = {};
  const root = { dataset: {}, style: { setProperty: (key, value) => { values[key] = value; } } };
  const picker = {};
  let changed;
  const context = vm.createContext({
    console,
    document: { documentElement: root, getElementById: () => picker },
    chrome: { storage: {
      local: {
        get: async () => stored,
        set: async (update) => { Object.assign(stored, update); },
      },
      onChanged: { addListener: (listener) => { changed = listener; } },
    } },
  });
  vm.runInContext(source, context);
  await context.PluginManagerTheme.ready;
  return { api: context.PluginManagerTheme, root, values, picker, stored, changed };
}

test("saved palettes migrate and persist without losing the selected family", async () => {
  for (const [old, replacement] of Object.entries({
    meta: "oxide", nightreaper: "forest", black: "mono",
    fallout: "blueprint", "new-vegas": "linen", limestone: "linen", white: "paper",
  })) {
    const { root, stored, picker } = await loadTheme({ "pm.theme": old });
    assert.equal(root.dataset.theme, replacement);
    assert.equal(stored["pm.theme"], replacement);
    assert.equal(picker.value, replacement);
  }
  const legacy = await loadTheme({ settings: { theme: "daylight" } });
  assert.equal(legacy.stored["pm.theme"], "paper");
  const current = await loadTheme({ "pm.theme": "blueprint", "warranty-tool-theme": "meta" });
  assert.equal(current.root.dataset.theme, "blueprint");
});

test("selection and storage events update every shared color alias and color scheme", async () => {
  const state = await loadTheme();
  await state.api.select("paper");
  assert.equal(state.stored["pm.theme"], "paper");
  assert.equal(state.root.style.colorScheme, "light");
  assert.equal(state.values["--ink"], state.values["--text"]);
  assert.equal(state.values["--border"], state.values["--line"]);
  assert.equal(state.values["--brand"], state.values["--accent"]);
  state.changed({ "pm.theme": { newValue: "oxide" } }, "local");
  assert.equal(state.root.dataset.theme, "oxide");
  assert.equal(state.root.style.colorScheme, "dark");
  state.changed({ "pm.theme": { newValue: "paper" } }, "sync");
  assert.equal(state.root.dataset.theme, "oxide");
  await assert.rejects(state.api.select("missing"), /Unknown Plugin Manager theme/);
  assert.equal(state.stored["pm.theme"], "paper");
});

function rgb(hex) {
  return hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255);
}

function contrast(a, b) {
  const luminance = (color) => color.map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test("all palettes meet readable text, status and control contrast", async () => {
  const { api } = await loadTheme();
  for (const theme of api.themes) {
    for (const surface of [theme.bg, theme.panel]) {
      for (const key of ["text", "muted", "accent", "accentText", "ok", "warn", "bad", "orange", "secondary"]) {
        assert.ok(contrast(rgb(theme[key]), rgb(surface)) >= 4.5, `${theme.name} ${key} on ${surface}`);
      }
      assert.ok(contrast(rgb(theme.line), rgb(surface)) >= 3, `${theme.name} control border on ${surface}`);
    }
    assert.ok(contrast(rgb(theme.onAccent), rgb(theme.accent)) >= 4.5, `${theme.name} button`);
    assert.ok(contrast(rgb(theme.onAccent), rgb(theme.accentText)) >= 4.5, `${theme.name} hovered button`);
    for (const key of ["accent", "ok", "warn", "bad"]) {
      const color = rgb(theme[key]);
      const soft = color.map((c, i) => c * 0.1 + rgb(theme.panel)[i] * 0.9);
      assert.ok(contrast(color, soft) >= 4.5, `${theme.name} ${key} on soft surface`);
    }
  }
});
