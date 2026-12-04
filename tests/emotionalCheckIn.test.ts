import assert from "node:assert/strict";
import test from "node:test";
import {
  EMOTIONS,
  emotionFrontMatterLines,
  formatEmotionList,
  normalizeEmotions,
  readEmotionFrontMatter,
  sameEmotions,
} from "../src/documentIdentity.ts";

test("offers 'content' alongside the original feelings", () => {
  assert.ok(EMOTIONS.includes("content"));
  for (const emotion of ["happy", "sad", "focused", "anxious", "inspired", "tired", "grateful", "stressed", "creative", "motivated"]) {
    assert.ok(EMOTIONS.includes(emotion));
  }
});

test("reads every front-matter shape an existing document may carry", () => {
  assert.deepEqual(normalizeEmotions("happy"), ["happy"]);
  assert.deepEqual(normalizeEmotions("focused, tired"), ["focused", "tired"]);
  assert.deepEqual(normalizeEmotions("[focused, tired]"), ["focused", "tired"]);
  assert.deepEqual(normalizeEmotions(["focused", "tired"]), ["focused", "tired"]);
  assert.deepEqual(normalizeEmotions('"happy"'), ["happy"]);
  assert.deepEqual(normalizeEmotions(" focused, focused , tired "), ["focused", "tired"]);
  assert.deepEqual(normalizeEmotions(undefined), []);
  assert.deepEqual(normalizeEmotions(""), []);
  // An unrecognized legacy value is preserved, not silently dropped.
  assert.deepEqual(normalizeEmotions("melancholy"), ["melancholy"]);
});

test("keeps a single feeling as the legacy scalar and writes several as a list", () => {
  assert.equal(formatEmotionList(["happy"]), "happy");
  assert.equal(formatEmotionList(["focused", "tired"]), "[focused, tired]");
  assert.equal(formatEmotionList([]), "");
  assert.equal(formatEmotionList(["focused", "focused", "tired"]), "[focused, tired]");
  assert.ok(sameEmotions(["a", "b"], ["a", "b"]));
  assert.ok(!sameEmotions(["a", "b"], ["b", "a"]));
  assert.ok(!sameEmotions(["a"], ["a", "b"]));
});

test("front matter round-trips several feelings and their shared reason", () => {
  const lines = emotionFrontMatterLines(["focused", "tired"], "a long, quiet morning");
  assert.deepEqual(lines, [
    "emotion: [focused, tired]",
    "emotion_reason: a long, quiet morning",
  ]);
  assert.deepEqual(readEmotionFrontMatter(["tags: [journal]", ...lines].join("\n")), {
    emotion: ["focused", "tired"],
    emotionReason: "a long, quiet morning",
  });
});

test("front matter preserves a single legacy emotion and clears the reason with it", () => {
  const single = emotionFrontMatterLines(["happy"], "sunny");
  assert.deepEqual(single, ["emotion: happy", "emotion_reason: sunny"]);
  assert.deepEqual(readEmotionFrontMatter(single.join("\n")), {
    emotion: ["happy"],
    emotionReason: "sunny",
  });
  assert.deepEqual(readEmotionFrontMatter("emotion: melancholy\n"), {
    emotion: ["melancholy"],
    emotionReason: undefined,
  });
  assert.deepEqual(emotionFrontMatterLines([], undefined), []);
  assert.deepEqual(readEmotionFrontMatter(""), { emotion: [], emotionReason: undefined });
});
