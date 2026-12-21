import { useEffect, useRef, useState } from "react";
import { suggestedFilename } from "./documentIdentity";
import { validateSettings, type Settings } from "./settings";

export function SettingsPanel({ settings, onSave, onClose }: {
  settings: Settings;
  onSave: (settings: Settings) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const [length, setLength] = useState(String(settings.filename.maxLength));
  const [goals, setGoals] = useState({
    today: String(settings.goals.today), week: String(settings.goals.week),
    month: String(settings.goals.month), year: String(settings.goals.year),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function close() {
    dialog.current?.close();
    onClose();
  }
  const limit = Number(length);
  const preview = suggestedFilename("Reflections on Discipline", new Date(), {
    includeDate: draft.filename.includeDate,
    maxLength: Number.isInteger(limit) && limit >= 20 && limit <= 120 ? limit : settings.filename.maxLength,
  });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await onSave(validateSettings({
        ...draft,
        filename: { ...draft.filename, maxLength: limit },
        goals: Object.fromEntries(
          (["today", "week", "month", "year"] as const).map((period) => [period, goals[period] === "" ? 0 : Number(goals[period])]),
        ),
      }));
      close();
    } catch (error) {
      setError(String(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="settings-panel" aria-labelledby="settings-heading"
      onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}
      onKeyDown={(event) => event.stopPropagation()}>
      <form onSubmit={submit}>
        <header className="settings-header">
          <h2 id="settings-heading">Settings</h2>
          <button type="button" className="icon-button" onClick={close} disabled={saving} aria-label="Close settings" title="Close settings">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <fieldset disabled={saving}>
          <legend>Appearance</legend>
          <label htmlFor="setting-theme">Colour theme</label>
          <select id="setting-theme" value={draft.theme} onChange={(event) =>
            setDraft(validateSettings({ ...draft, theme: event.currentTarget.value }))}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          <label className="settings-checkbox">
            <input type="checkbox" checked={draft.compactChrome} onChange={(event) =>
              setDraft({ ...draft, compactChrome: event.currentTarget.checked })} />
            Compact headers
          </label>
          <p>Use a slimmer top rail and document header so more of the window is writing space. Turn off for the original roomier layout.</p>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Writing</legend>
          <label className="settings-checkbox">
            <input type="checkbox" checked={draft.autosave} onChange={(event) =>
              setDraft({ ...draft, autosave: event.currentTarget.checked })} />
            Autosave
          </label>
          <p>Save writing and tags after two seconds without editing. You can still save immediately with Ctrl+S.</p>
          <label className="settings-checkbox">
            <input type="checkbox" checked={draft.showEmotionalCheckIn} onChange={(event) =>
              setDraft({ ...draft, showEmotionalCheckIn: event.currentTarget.checked })} />
            Emotional check-in
          </label>
          <p>Show an optional mood picker above the editor so you can note how a writing session felt. The choice is saved in the document's front matter and never required.</p>
          <label className="settings-checkbox">
            <input type="checkbox" checked={draft.showSessionTimer} onChange={(event) =>
              setDraft({ ...draft, showSessionTimer: event.currentTarget.checked })} />
            Writing session timer
          </label>
          <p>Show an optional Pomodoro-style countdown in the topbar to structure a focus session. Nothing is recorded or enforced; ignore it whenever you like.</p>
          <label htmlFor="setting-font-size">Editor text size: {draft.editorFontSize} px</label>
          <input id="setting-font-size" type="range" min={12} max={28} step={1}
            value={draft.editorFontSize} aria-valuetext={`${draft.editorFontSize} pixels`}
            onChange={(event) => setDraft({ ...draft, editorFontSize: Number(event.currentTarget.value) })} />
          <label htmlFor="setting-font-family">Editor font</label>
          <select id="setting-font-family" value={draft.editorFontFamily} onChange={(event) =>
            setDraft(validateSettings({ ...draft, editorFontFamily: event.currentTarget.value }))}>
            <option value="system">System default</option>
            <option value="serif">Serif</option>
            <option value="monospace">Monospace</option>
          </select>
          <div className="font-size-preview" data-editor-font={draft.editorFontFamily} style={{
            fontSize: `${draft.editorFontSize}px`,
          }}>A little space for your next idea.</div>
          <p>Applies to both editors. The rest of the interface stays the same size.</p>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Writing goals</legend>
          <p>Track net word growth (words added minus words deleted) in each calendar period. Set 0 to turn a goal off.</p>
          <div className="goal-settings-grid">
            {(["today", "week", "month", "year"] as const).map((period) => (
              <label key={period} htmlFor={`goal-${period}`}>
                {period === "today" ? "Daily" : period === "week" ? "Weekly" : period === "month" ? "Monthly" : "Yearly"} goal
                <input id={`goal-${period}`} type="number" min={0} max={10000000} step={1}
                  value={goals[period]} onChange={(event) => setGoals({ ...goals, [period]: event.currentTarget.value })} />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Spellcheck</legend>
          <label htmlFor="setting-spelling">Spelling language</label>
          <select id="setting-spelling" value={draft.spelling} onChange={(event) =>
            setDraft(validateSettings({ ...draft, spelling: event.currentTarget.value }))}>
            <option value="system">System default</option>
            <option value="en-GB">English (United Kingdom)</option>
            <option value="en-US">English (United States)</option>
            <option value="off">Off</option>
          </select>
          {draft.spelling === "system" ? <p>Uses your Windows or browser spelling settings.</p>
            : draft.spelling === "off" ? <p>Spelling checks are disabled in both editors.</p>
              : <>
                <p>{draft.spelling === "en-GB" ? "British English (-ise spellings)" : "US English"}, checked offline in both editors.</p>
                <p>Right-click an underlined word or press Alt+Enter for suggestions. Corrections are only applied when you choose one.</p>
              </>}
        </fieldset>
        <fieldset disabled={saving}>
          <legend>New filenames</legend>
          <label className="settings-checkbox">
            <input type="checkbox" checked={draft.filename.includeDate} onChange={(event) =>
              setDraft({ ...draft, filename: { ...draft.filename, includeDate: event.currentTarget.checked } })} />
            Include the date (yyyy-mm-dd)
          </label>
          <label htmlFor="setting-filename-length">Maximum generated filename length</label>
          <input id="setting-filename-length" type="number" required min={20} max={120} step={1}
            value={length} onChange={(event) => setLength(event.currentTarget.value)} />
          <p>20–120 characters, including the date and .md. These preferences affect suggestions for new files only. Existing files and custom names stay unchanged.</p>
          <output className="filename-preview" aria-label="Example filename">{preview}</output>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Documents</legend>
          <label htmlFor="setting-document-order">Default document order</label>
          <select id="setting-document-order" value={draft.documentOrder} onChange={(event) =>
            setDraft(validateSettings({ ...draft, documentOrder: event.currentTarget.value }))}>
            <option value="newest">Newest filename date first</option>
            <option value="oldest">Oldest filename date first</option>
          </select>
          <p>Dates at the start of filenames determine order. Undated documents come afterwards; the sidebar control can reverse the order.</p>
        </fieldset>
        {error && <p className="settings-error" role="alert">{error}</p>}
        <footer className="settings-actions">
          <button type="button" className="secondary-button" onClick={close} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save settings"}</button>
        </footer>
      </form>
    </dialog>
  );
}
