import { markdownLanguage } from "@codemirror/lang-markdown";
import type { FilenamePreferences } from "./settings";

export const MAX_GENERATED_FILENAME_LENGTH = 80;

// Recognized emotional check-in fields stored in YAML front matter. A check-in
// may hold several feelings under the same `emotion:` key, which keeps the
// single-value documents written by 0.1.3 readable and round-trippable.
export type EmotionalCheckIn = { emotion: string[]; emotionReason?: string };

// Emotions offered by the emotional check-in picker (Apple Journal style).
// The original eleven are the collapsed default; the full fifty appear under
// the "See more emotions" disclosure, grouped by tone. Feelings stay free
// strings in front matter, so growing this list never migrates a document.
export const CORE_EMOTIONS: string[] = [
  "happy",
  "sad",
  "focused",
  "anxious",
  "inspired",
  "tired",
  "grateful",
  "stressed",
  "creative",
  "motivated",
  "content",
];

export type EmotionGroup = { label: string; emotions: string[] };

// The whole vocabulary in six scannable groups (issue #22), drawn from
// Plutchik's wheel and Parrot's taxonomy with one word per intensity family.
// The groups partition the set: every feeling appears exactly once, the core
// eleven included.
export const EMOTION_GROUPS: EmotionGroup[] = [
  {
    label: "Bright & joyful",
    emotions: [
      "happy", "excited", "inspired", "motivated", "creative",
      "proud", "amused", "delighted", "enthusiastic", "playful",
    ],
  },
  {
    label: "Calm & content",
    emotions: [
      "content", "calm", "peaceful", "relaxed", "grateful",
      "hopeful", "satisfied", "secure", "relieved", "rested",
    ],
  },
  {
    label: "Focused & driven",
    emotions: [
      "focused", "determined", "curious", "interested",
      "energetic", "confident", "absorbed", "eager",
    ],
  },
  {
    label: "Warm & connected",
    emotions: ["loving", "caring", "connected", "nostalgic", "sentimental", "wistful"],
  },
  {
    label: "Low & heavy",
    emotions: [
      "sad", "tired", "lonely", "disappointed", "melancholy",
      "drained", "bored", "discouraged", "guilty",
    ],
  },
  {
    label: "Tense & troubled",
    emotions: ["anxious", "stressed", "overwhelmed", "restless", "frustrated", "worried", "angry"],
  },
];

// Flat list of every feeling: the original eleven first in their historical
// order, then the rest in group order. Derived from the groups above so the
// two lists can never drift apart.
export const EMOTIONS: string[] = [
  ...new Set([...CORE_EMOTIONS, ...EMOTION_GROUPS.flatMap((group) => group.emotions)]),
];

// The chips shown while the disclosure is collapsed: the original eleven plus
// any feeling the open document already carries, so an active selection is
// never hidden behind "See more emotions".
export function collapsedEmotions(selected: string[]): string[] {
  const core = new Set(CORE_EMOTIONS);
  return [...CORE_EMOTIONS, ...selected.filter((emotion) => !core.has(emotion))];
}

// Accepts the scalar (`emotion: happy`), comma-separated (`emotion: happy, tired`)
// and inline-list (`emotion: [happy, tired]`) forms, as well as the arrays the
// backends now return. Unknown values are kept so an existing document's check-in
// is never silently dropped when it is opened and saved again.
export function normalizeEmotions(values: string | string[] | null | undefined): string[] {
  const items = Array.isArray(values) ? values : values == null ? [] : [values];
  const result: string[] = [];
  for (const item of items) {
    const raw = String(item).trim().replace(/^\[/, "").replace(/\]$/, "");
    for (const part of raw.split(",")) {
      const value = part.trim().replace(/^["']|["']$/g, "");
      if (value && !result.includes(value)) result.push(value);
    }
  }
  return result;
}

// A single feeling stays a plain scalar — exactly the 0.1.3 format — while
// several are written as an inline YAML list, like `tags:`.
export function formatEmotionList(values: string[]): string {
  const normalized = normalizeEmotions(values);
  if (normalized.length === 0) return "";
  return normalized.length === 1 ? normalized[0] : `[${normalized.join(", ")}]`;
}

export function sameEmotions(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

// The in-browser backend stores metadata as plain inline YAML. Keeping its
// emotion handling here means the demo and the file format share one reader
// and writer, and both can be tested without a Tauri runtime.
export function readEmotionFrontMatter(frontMatter: string): EmotionalCheckIn {
  const lines = frontMatter.split(/\r?\n/);
  const emotionLine = lines.find((line) => line.trim().startsWith("emotion:"));
  const reasonLine = lines.find((line) => line.trim().startsWith("emotion_reason:"));
  const reasonValue = reasonLine?.slice(reasonLine.indexOf(":") + 1).trim().replace(/^["']|["']$/g, "");
  return {
    emotion: emotionLine ? normalizeEmotions(emotionLine.slice(emotionLine.indexOf(":") + 1)) : [],
    emotionReason: reasonValue || undefined,
  };
}

export function emotionFrontMatterLines(emotions: string[], reason?: string): string[] {
  const normalized = normalizeEmotions(emotions);
  if (normalized.length === 0) return [];
  const lines = [`emotion: ${formatEmotionList(normalized)}`];
  const trimmedReason = reason?.trim();
  if (trimmedReason) lines.push(`emotion_reason: ${trimmedReason}`);
  return lines;
}

export function documentFilename(name: string) {
  const stem = name.trim().replace(/\.md$/i, "").trim();
  if (!stem) throw new Error("Enter a name for the new document.");
  if (/[<>:"/\\|?*\x00-\x1f]/.test(stem) || stem.endsWith(".")) {
    throw new Error("Use a file name without slashes or Windows-reserved characters.");
  }
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(stem)) {
    throw new Error("That name is reserved by Windows. Choose another name.");
  }
  if (stem.length + 3 > 255) throw new Error("Use a file name of at most 255 characters including .md.");
  return `${stem}.md`;
}

export function localDatePrefix(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function suggestedFilename(title: string, date = new Date(), preferences: FilenamePreferences = { includeDate: true, maxLength: MAX_GENERATED_FILENAME_LENGTH }) {
  const prefix = preferences.includeDate ? `${localDatePrefix(date)}_` : "";
  const rawSlug = title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "untitled";
  const slug = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(rawSlug) ? `note-${rawSlug}` : rawSlug;
  const shortened = Array.from(slug).slice(0, preferences.maxLength - prefix.length - 3)
    .join("").replace(/-+$/, "");
  return `${prefix}${shortened}.md`;
}

export function titleMarkdown(title: string) {
  const trimmed = title.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) throw new Error("Enter a title on a single line.");
  return trimmed.replace(/[\\`*_[\]<>#~]/g, "\\$&");
}

export function splitMarkdownDocument(markdown: string) {
  const match = markdown.match(/^(---(?:\r?\n))[\s\S]*?(\r?\n---(?:\r?\n|$))/);
  const boundary = match?.[0].length ?? 0;
  return { frontMatter: markdown.slice(0, boundary), body: markdown.slice(boundary) };
}

// Rejoin the halves `splitMarkdownDocument` took apart. The rich editor owns the body,
// so every save and every keystroke re-glues the two — and the split is not symmetric:
// a metadata-only document ends at the closing `---` with no trailing newline, so a bare
// concatenation produces `---\n---Hello.`. That no longer matches a closing fence, so the
// next split reads the whole file as body and the next save writes the document without
// its metadata. Separate the halves with the document's own line ending, exactly as
// `withWritingTitle` already does for the same hazard.
export function joinMarkdownBody(content: string, body: string) {
  const { frontMatter } = splitMarkdownDocument(content);
  if (!frontMatter) return body;
  if (frontMatter.endsWith("\n")) return frontMatter + body;
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  return frontMatter + newline + body;
}

function firstHeading(body: string) {
  const tree = markdownLanguage.parser.parse(body);
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === "ATXHeading1" || node.name === "SetextHeading1") return node;
  }
  return null;
}

export function writingTitle(content: string) {
  const { body } = splitMarkdownDocument(content);
  const heading = firstHeading(body);
  if (!heading) return "";
  let title = "";
  const ignored = new Set(["HeaderMark", "EmphasisMark", "CodeMark", "LinkMark", "URL"]);
  // Inline text between syntax nodes is not represented by leaf nodes.
  let from = heading.from;
  const marks: { from: number; to: number }[] = [];
  heading.node.cursor().iterate((node) => {
    if (ignored.has(node.name)) {
      marks.push({ from: node.from, to: node.to });
      return false;
    }
  });
  for (const mark of marks) {
    title += body.slice(from, mark.from);
    from = mark.to;
  }
  title += body.slice(from, heading.to);
  return title.replace(/\\([\\`*_[\]<>#~])/g, "$1").trim();
}

export function withWritingTitle(content: string, title: string) {
  const text = titleMarkdown(title);
  const { frontMatter, body } = splitMarkdownDocument(content);
  const heading = firstHeading(body);
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const replacement = `# ${text}`;
  if (heading) {
    const end = body[heading.to - 1] === "\r" ? heading.to - 1 : heading.to;
    return frontMatter + body.slice(0, heading.from) + replacement + body.slice(end);
  }
  return `${frontMatter}${frontMatter && !frontMatter.endsWith("\n") ? newline : ""}${replacement}${newline}${newline}${body}`;
}
