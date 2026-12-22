// Plugin Manager owns the palette and shared preference for all extension views.

(() => {
const DEFAULT_THEME = "graphite";

const THEMES = [
  {
    id: "graphite",
    name: "Graphite",
    bg: "#191c20",
    panel: "#22262b",
    line: "#697583",
    text: "#e8edf2",
    muted: "#aab4c0",
    accent: "#91b5da",
    accentText: "#aecbeb",
    onAccent: "#152536",
    secondary: "#9cabc4",
    orange: "#e5ad7f",
    ok: "#8fc7a5",
    warn: "#dfbf7d",
    bad: "#ed9b98",
  },
  {
    id: "carbon",
    name: "Carbon",
    bg: "#080b0f",
    panel: "#11161c",
    line: "#62707e",
    text: "#f0f4f8",
    muted: "#b6c0cc",
    accent: "#a8bed6",
    accentText: "#cfdeed",
    onAccent: "#101b28",
    secondary: "#bdc2db",
    orange: "#e9b894",
    ok: "#a0d4b5",
    warn: "#ead197",
    bad: "#f3aaa9",
  },
  {
    id: "mono",
    name: "Mono",
    bg: "#000000",
    panel: "#101010",
    line: "#6e6e6e",
    text: "#f5f5f5",
    muted: "#bdbdbd",
    accent: "#d9d9d9",
    accentText: "#ffffff",
    onAccent: "#111111",
    secondary: "#bfbfbf",
    orange: "#d8b69c",
    ok: "#a6d5b6",
    warn: "#e5cc94",
    bad: "#edaaa7",
  },
  {
    id: "violet",
    name: "Violet",
    bg: "#0d0c10",
    panel: "#19171f",
    line: "#797180",
    text: "#f1edf7",
    muted: "#c0b8cf",
    accent: "#bca3ef",
    accentText: "#d9c7ff",
    onAccent: "#21152f",
    secondary: "#a8bcdc",
    orange: "#edb99b",
    ok: "#a1d5bc",
    warn: "#e9cf98",
    bad: "#f1a9b7",
  },
  {
    id: "forest",
    name: "Forest",
    bg: "#090e0b",
    panel: "#141e18",
    line: "#6b7d6f",
    text: "#eef4ec",
    muted: "#b6c6b7",
    accent: "#a6c7a0",
    accentText: "#cee4c6",
    onAccent: "#132215",
    secondary: "#c1c7a5",
    orange: "#e5b595",
    ok: "#a6d4ba",
    warn: "#e5cd94",
    bad: "#f0aca4",
  },
  {
    id: "blueprint",
    name: "Blueprint",
    bg: "#0a111d",
    panel: "#121e30",
    line: "#657f9f",
    text: "#edf3ff",
    muted: "#b2c2d9",
    accent: "#99b7ff",
    accentText: "#bbceff",
    onAccent: "#172740",
    secondary: "#91c6d2",
    orange: "#e6af86",
    ok: "#8bcebd",
    warn: "#e9c581",
    bad: "#f1a1ac",
  },
  {
    id: "oxide",
    name: "Oxide",
    bg: "#110e0e",
    panel: "#1c1717",
    line: "#806b6b",
    text: "#f4eded",
    muted: "#c8b6b4",
    accent: "#ed8f8a",
    accentText: "#ffb5ad",
    onAccent: "#281211",
    secondary: "#d2bca7",
    orange: "#edb58d",
    ok: "#a1d2b0",
    warn: "#edca8a",
    bad: "#ffa8a8",
  },
  {
    id: "paper",
    name: "Paper",
    light: true,
    bg: "#f5f7fa",
    panel: "#ffffff",
    line: "#758290",
    text: "#17212f",
    muted: "#48576b",
    accent: "#2457a6",
    accentText: "#193f80",
    onAccent: "#ffffff",
    secondary: "#5c587b",
    orange: "#8d4f20",
    ok: "#286244",
    warn: "#805b12",
    bad: "#a03535",
  },
  {
    id: "linen",
    name: "Linen",
    light: true,
    bg: "#f1eee8",
    panel: "#fffdf8",
    line: "#827c72",
    text: "#262522",
    muted: "#5d5951",
    accent: "#41413d",
    accentText: "#252622",
    onAccent: "#ffffff",
    secondary: "#5b6651",
    orange: "#8c4d2e",
    ok: "#42613c",
    warn: "#805a14",
    bad: "#9a3830",
  },
];

// Keep saved selections when replacing the old palettes.
const LEGACY_THEMES = {
  meta: "oxide", "meta-red": "oxide", nightreaper: "forest",
  black: "mono", fallout: "blueprint", "new-vegas": "linen", limestone: "linen",
  white: "paper", daylight: "paper", "hot-pink": "oxide",
  hyperbeast: "oxide", ember: "oxide", phoenix: "oxide",
};

function isTheme(id) {
  return THEMES.some((t) => t.id === id);
}

function resolveTheme(id) {
  return isTheme(id) ? id : LEGACY_THEMES[id];
}

const KEY = "pm.theme";
function apply(id) {
  const p = THEMES.find((theme) => theme.id === resolveTheme(id)) || THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = p.id;
  root.style.colorScheme = p.light ? "light" : "dark";
  const values = {
    bg: p.bg, surface: p.panel, panel: p.panel, line: p.line, border: p.line,
    fg: p.text, ink: p.text, text: p.text, muted: p.muted, dim: p.muted,
    placeholder: p.muted, accent: p.accent, acid: p.accent,
    "accent-ink": p.onAccent, "on-accent": p.onAccent,
    secondary: p.secondary, orange: p.orange, brand: p.accent,
    ok: p.ok, warn: p.warn, bad: p.bad, danger: p.bad, idle: p.muted,
    "muted-hover": p.text, "mark-fg": p.text, "on-ok": p.bg,
    "text-1": p.text, "text-2": p.muted,
    ups: p.orange, fedex: p.secondary,
    control: `color-mix(in srgb, ${p.bg}, ${p.panel} 55%)`,
    "surface-hover": `color-mix(in srgb, ${p.text} 6%, ${p.panel})`,
    "surface-active": `color-mix(in srgb, ${p.accent} 14%, ${p.panel})`,
    "panel-2": `color-mix(in srgb, ${p.text} 5%, ${p.panel})`,
    "line-hover": p.muted, "accent-hover": p.accentText,
    "accent-dark": p.accent, "scroll": p.line, "scroll-hover": p.muted,
    "accent-border": `color-mix(in srgb, ${p.accent} 45%, transparent)`,
    "mark-bg": `color-mix(in srgb, ${p.accent} 24%, ${p.panel})`,
  };
  for (const key of ["accent", "ok", "warn", "bad", "idle"]) {
    values[`${key}-soft`] = `color-mix(in srgb, ${values[key]} 10%, ${p.panel})`;
  }
  values["ups-soft"] = `color-mix(in srgb, ${p.orange} 10%, ${p.panel})`;
  values["fedex-soft"] = `color-mix(in srgb, ${p.secondary} 10%, ${p.panel})`;
  for (const [key, value] of Object.entries(values)) root.style.setProperty(`--${key}`, value);
  const picker = document.getElementById("pm-theme");
  if (picker) picker.value = p.id;
  return p.id;
}

async function select(id) {
  if (!isTheme(id)) throw new Error(`Unknown Plugin Manager theme: ${id}`);
  await chrome.storage.local.set({ [KEY]: id });
  apply(id);
}

const ready = chrome.storage.local.get([KEY, "warranty-tool-theme", "techbay-tool-theme", "settings"])
  .then(async (stored) => {
    const id = apply([stored[KEY], stored["warranty-tool-theme"],
      stored["techbay-tool-theme"], stored.settings?.theme]
      .map(resolveTheme).find(Boolean) || DEFAULT_THEME);
    if (stored[KEY] !== id) await chrome.storage.local.set({ [KEY]: id });
    return id;
  });
ready.catch((error) => {
  console.error("[Plugin Manager] Theme loading failed:", error);
  document.addEventListener("DOMContentLoaded", () => {
    const status = document.createElement("p");
    status.setAttribute("role", "alert");
    status.textContent = `Theme could not be loaded: ${error.message}`;
    document.body.prepend(status);
  }, { once: true });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[KEY]) apply(changes[KEY].newValue);
});
globalThis.PluginManagerTheme = { themes: THEMES, ready, select };
})();
