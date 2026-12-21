UI DENSITY PLAN — give the writing area the majority of the screen

Goal: in the default (non-focus) Write view, the editor should own roughly
75-80% of the window height. Focus mode should become an optional extra, not a
requirement for comfortable writing. No information or action is removed; the
chrome gets shorter and denser, with detail exposed on demand.

This is a plan only. No source files have been changed.

1. CURRENT VERTICAL BUDGET (default Write view, rich editor)

Measured from src/App.css and the imported Crepe theme; approximate px at a
900px-tall window:

  .topbar                     >= 72   (App.css:65-74, min-height 72px)
  .metric-strip               up to 230 (App.css:274-278, max min(230px,35vh))
  .document-header            >= 75   (App.css:608-616)
  .tag-editor                 ~38     (App.css:767-775, when tags exist)
  .milkdown-top-bar           44      (Crepe common/top-bar.css:1-13)
  .workspace-grid bottom margin 16    (App.css:404-414)
  .statusbar                  34      (App.css:39-46, fixed grid row)
  ----------------------------------------------
  total chrome               ~509    -> editor ~391 (43%) at 900px,
                                        ~259 (34%) at 768px.

Root cause: .app-shell (App.css:39-46) gives the top bar and activity strip
their own content-sized grid rows, and .editor-panel (App.css:601-606) stacks
three more fixed-height rows above .writing-surface (App.css:876-880), which is
the only flex:1 child. Every fixed pixel above it is a pixel the editor loses.

2. TARGET BUDGET

  combined top rail           52
  Now-writing header          44
  tag/feeling chips           inline (0 extra rows)
  Crepe formatting bar        36 (or hover-revealed, phase 2)
  workspace bottom margin     8
  statusbar                   34
  ----------------------------------------------
  total chrome               ~174    -> editor ~726 (81%) at 900px,
                                        ~594 (77%) at 768px.

Acceptance target: <= 190px of chrome above the editor in default Write mode,
and >= 70% editor height at 768px. Reuse the existing 760x640 browser check
(tests/writingControls.browser.cjs:242-256) to confirm no horizontal overflow.

3. DESIGN PRINCIPLES

- Compress, do not delete. Today/week/month/year numbers, goals, pace, tags,
  timer, rename, mode switch and Save all remain reachable.
- Progressive disclosure: one-line summaries by default; full metric cards,
  month/year detail and secondary actions behind a click, hover or keyboard.
- One compact density everywhere, not a special "focus" hack. Existing focus
  mode keeps working and gets simpler (section 8).
- Preserve accessibility: aria-labels on icon-only buttons, visible focus
  rings, real <button> elements, >= 28-32px click targets where feasible.
- Keep analytics mode unchanged: its larger cards and charts live in the
  analytics page, where they are the content rather than overhead.

4. CHANGES BY AREA

4.1 Combine the top bar and activity strip into one compact rail

Files: App.tsx:620-697, ActivityStrip.tsx:1-46, App.css:39-74, 274-318.

- Give .topbar a fixed 52px height (replace min-height:72px) and reduce
  vertical padding; brand tagline ("Build a writing practice") is hidden by
  default and shown as the brand's title/tooltip.
- Shrink .page-tabs buttons to 0 12px and .topbar-actions buttons to a ~32px
  control height (.primary-button/.secondary-button currently min-height 38px
  at App.css:243-251). Keep "Change folder" labelled; "New file" and "Refresh"
  may become icon+tooltip below 1100px, with labels retained at wide widths.
- The SessionTimer (src/SessionTimerWidget.tsx) gets a slim variant: clock and
  progress bar only, with presets/reset inside a popover; full widget stays in
  settings and focus views.
- Replace the two large cards in ActivityStrip with a single inline summary:
  "Today +612 net · This week +3,180 net" on one line, with a small "Activity"
  disclosure that opens the existing MetricCard grid in a popover (reuse the
  existing .more-activity <details>, styled as a floating panel). This removes
  the 230px .metric-strip row in Write mode while keeping all numbers.
- In App.tsx:696-697 keep compact={true} for analytics/focus and add a third
  "inline" variant for Write mode, or simply use the compact strip everywhere
  and add the popover to it — one component, less branching.
- Change .app-shell grid to rows: auto 0 minmax(0,1fr) 34px (or remove the
  activity row entirely and render the inline strip inside .topbar). Prefer
  the latter: one row, one source of truth for height. Drop --activity-height
  and .compact-activity where no longer needed; update App.tsx:604-611.

4.2 Slim the "Now writing" header

Files: App.tsx:770-813, App.css:608-651, 675-699, 767-775, 810-818.

- .document-header: min-height 44px, padding 6px 18px, single row.
- Drop the "Now writing" eyebrow in the DOM (App.css:618-625) and use the
  editable title as the row's label; aria-label on InlineNameEditor already
  identifies it. If the eyebrow is kept for context, make it a visually hidden
  sr-only label rather than a rendered 14px line.
- Show the filename as a subtle suffix/tooltip next to the title instead of a
  second line (.document-filename, App.css:639-643); keep click-to-rename on
  both title and filename.
- Replace the "Rename" and "Markdown source"/"Rich editor" text buttons with
  icon buttons + title/aria-label (rename is already available by clicking the
  title directly). Save stays a labelled primary button, disabled until dirty.
  Focus toggle stays in this row.
- Move tags and the optional Feeling row into compact chips on the same header
  row, with an overflow "+N" popover when they do not fit. If that proves too
  cramped at 760px, keep one 32px disclosure row that opens the existing
  .tag-editor/.emotion-editor in a popover instead of permanently occupying
  vertical space.

4.3 Crepe formatting bar

Files: RichMarkdownEditor.tsx:43-54, App.css (new override), Crepe
common/top-bar.css:1-13.

- Override .milkdown .milkdown-top-bar in App.css to min-height 36px,
  padding 0 10px, flex-wrap: nowrap with horizontal scroll for narrow windows.
- Phase 2 option: hide it when the editor is not hovered/focused
  (opacity/pointer-events with a :focus-within/:hover reveal). Keep it keyboard
  reachable and do not use display:none, so toolbars cannot vanish for
  keyboard users. Only do this if the 36px version still feels heavy.

4.4 Reclaim the remaining margins/padding

Files: App.css:404-414, 890-892, 916-926.

- .workspace-grid margin: 0 24px 16px -> 0 16px 8px.
- .writing-surface .cm-scroller padding: 30px -> 24px top.
- .rich-editor .ProseMirror padding: 30px 36px 70px -> 24px 36px 48px.
- These are small but free ~24px without touching functionality.

4.5 Focus mode (phase 2)

Files: App.tsx:501-514, 604-611, 703, 783-796; App.css:416-428.

Focus mode currently keeps the top bar and Now-writing bar (App.css:416-423),
so after 4.1-4.4 there is little left to hide. Redefine it as: hide the top
rail, document header, tag row and status bar, leaving only the writing
surface plus a small always-visible "Exit focus" affordance (corner pill or a
keyboard shortcut shown on brief hover). Escape still exits
(App.tsx:508-510). Keep the session timer reachable via a shortcut if enabled.

4.6 Optional user preference (phase 3)

Files: src/settings.ts:7-32, 34-98; src/SettingsPanel.tsx; tests/settings.test.ts.

- Add `compactChrome: boolean` (default true) so users who prefer the old
  roomy headers can opt out; validateSettings must accept missing/undefined as
  true for already-saved settings. Add a SettingsPanel toggle and a test for
  the default and for migration of saved settings.
- Defer this until the compact layout is validated; avoid adding a setting
  before the visual design is settled.

5. IMPLEMENTATION ORDER

1. App.css only: fixed 52px topbar, 44px document-header, tighter grid/margins.
   Quick visual check of the result with no JSX churn.
2. ActivityStrip.tsx + App.tsx: inline activity rail with a details/popover for
   full metrics; remove the dedicated activity grid row.
3. App.tsx document header: icon actions, inline tags/filename, smaller header.
4. App.css Crepe override (36px bar) and editor padding trim.
5. Focus mode rework (4.5).
6. Optional setting (4.6).

6. RISKS AND MITIGATIONS

- Dense icon rows hurt discoverability: use title/aria-label on every icon and
  keep the most common actions (Save, focus, mode switch) visually distinct.
- Small click targets: keep >= 32px where possible; verify with keyboard tab
  order and the 760px layout, where the header currently wraps to a column
  (App.css:1561-1569) — ensure it no longer wraps at that width.
- Dark theme (src/theme.css:33-52, 64-77, 185-203): any new popover/panel
  background must use the existing dark tokens.
- Demo banner (App.css:48-59) adds an extra grid row; ensure the new single-
  row rail does not break .has-demo-banner or the demo screenshots.
- Crepe theme specificity: override with an equally specific selector and keep
  the import order (App.css imported after Crepe CSS in App.tsx:44-48).
- No horizontal overflow at 760x640; keep the existing browser check.

7. TESTING CHECKLIST

- Measure heights in the browser: top chrome <= 190px, editor >= 70% of a
  768px-tall window in Write mode, both rich and Markdown source.
- All activity numbers still visible (summary + popover), including negative
  net values and unset goals.
- Rename via title and via filename, tag editing, feeling check-in, mode
  switch, Save, focus toggle and Escape all still work.
- Timer preset/reset reachable in the slim variant; theme toggle and settings
  dialog still work.
- 760x640 and wide layouts: no horizontal scroll, no wrapped/clipped header.
- Dark theme: popovers and icon buttons legible.
- npm test, npm run build, and the browser test all pass.
