import assert from "node:assert/strict";
import test from "node:test";
import { defaultSettings, loadSettings, SETTINGS_KEY, validateSettings } from "../src/settings.ts";
import { suggestedFilename, documentFilename } from "../src/documentIdentity.ts";

const storage = (values: Record<string, string>) => ({ getItem: (key: string) => values[key] ?? null });

test("defaults to system spelling and migrates an existing theme preference", () => {
  assert.deepEqual(loadSettings(storage({})).settings, defaultSettings);
  assert.equal(loadSettings(storage({ "wrava.theme": "dark" })).settings.theme, "dark");
  assert.equal(loadSettings(storage({})).settings.spelling, "system");
  assert.equal(loadSettings(storage({})).settings.compactChrome, true);
});

test("older saved settings default to compact headers and can opt out", () => {
  const legacy = { ...defaultSettings } as Record<string, unknown>;
  delete legacy.compactChrome;
  assert.equal(validateSettings(legacy).compactChrome, true);
  assert.equal(validateSettings({ ...legacy, compactChrome: false }).compactChrome, false);
});

test("round-trips settings without letting legacy theme override them", () => {
  const settings = { ...defaultSettings, theme: "light", spelling: "en-GB", autosave: false, editorFontSize: 24, editorFontFamily: "serif", filename: { includeDate: false, maxLength: 40 } };
  assert.deepEqual(loadSettings(storage({ [SETTINGS_KEY]: JSON.stringify(settings), "wrava.theme": "dark" })).settings, settings);
});

test("older settings gain autosave and editor size without losing preferences", () => {
  const legacy = { theme: "dark", spelling: "en-GB", filename: { includeDate: false, maxLength: 40 } };
  // The migrated result is every current default with the legacy document's
  // own preferences kept on top, so new default fields do not belong here by
  // name and this assertion survives the next setting that is added.
  assert.deepEqual(loadSettings(storage({ [SETTINGS_KEY]: JSON.stringify(legacy) })).settings,
    { ...defaultSettings, ...legacy });
  for (const editorFontSize of [11, 29, 16.5, "16", null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, editorFontSize }));
  }
  for (const autosave of ["true", 1, null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, autosave }));
  }
});

test("invalid or inaccessible settings report errors explicitly", () => {
  for (const spelling of ["fr", ["en-GB"], null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, spelling }));
  }
  for (const maxLength of [19, 121, 30.5, "80", NaN]) {
    assert.throws(() => validateSettings({ ...defaultSettings, filename: { includeDate: true, maxLength } }));
  }
  for (const goals of [null, [], { today: -1, week: 0, month: 0, year: 0 },
    { today: 0, week: "200", month: 0, year: 0 }, { today: 0, week: 0, month: 0, year: Infinity },
    { today: 0, week: 0, month: 0, year: 10_000_001 }]) {
    assert.throws(() => validateSettings({ ...defaultSettings, goals }));
  }
  assert.throws(() => validateSettings({ ...defaultSettings, documentOrder: "modified" }));
  for (const editorFontFamily of ["comic-sans", 1, null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, editorFontFamily }));
  }
  for (const showEmotionalCheckIn of ["true", 1, null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, showEmotionalCheckIn }));
  }
  assert.equal(validateSettings({ ...defaultSettings, showEmotionalCheckIn: true }).showEmotionalCheckIn, true);
  for (const showSessionTimer of ["true", 1, null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, showSessionTimer }));
  }
  assert.equal(validateSettings({ ...defaultSettings, showSessionTimer: true }).showSessionTimer, true);
  for (const compactChrome of ["true", 1, null]) {
    assert.throws(() => validateSettings({ ...defaultSettings, compactChrome }));
  }
  assert.equal(validateSettings({ ...defaultSettings, compactChrome: false }).compactChrome, false);
  assert.match(loadSettings(storage({ [SETTINGS_KEY]: "not json" })).error ?? "", /Could not load/);
  assert.match(loadSettings({ getItem() { throw new Error("blocked"); } }).error ?? "", /blocked/);
});

test("filename preferences affect suggestions, with and without the date", () => {
  const date = new Date(2026, 8, 18);
  assert.equal(suggestedFilename("Reflections on Discipline", date, { includeDate: false, maxLength: 80 }), "reflections-on-discipline.md");
  for (const includeDate of [true, false]) {
    for (const maxLength of [20, 40, 80, 120]) {
      const name = suggestedFilename("A very long title ".repeat(20), date, { includeDate, maxLength });
      assert.ok(name.length <= maxLength);
      assert.equal(documentFilename(name), name);
      assert.equal(name.startsWith("2026-09-18_"), includeDate);
    }
  }
  assert.equal(suggestedFilename("CON", date, { includeDate: false, maxLength: 80 }), "note-con.md");
});
