import { Fragment, useState } from "react";
import { EMOTION_GROUPS, collapsedEmotions } from "./documentIdentity";

type EmotionPickerProps = {
  selected: string[];
  onToggle: (emotion: string) => void;
};

// The feeling chips plus the "See more emotions" disclosure (issue #22).
// Collapsed shows exactly the original eleven feelings — the same chips and
// height as before the vocabulary grew — plus any feeling the open document
// already carries, so an active selection is never hidden. Expanded shows the
// whole fifty under six group headings, scroll-guarded so neither the header
// nor the meta popover can grow without bound.
export function EmotionPicker({ selected, onToggle }: EmotionPickerProps) {
  const [expanded, setExpanded] = useState(false);
  const known = new Set(EMOTION_GROUPS.flatMap((group) => group.emotions));
  // Feelings a document carries that are not in the vocabulary: older or
  // hand-edited front matter. They are always selected, so they always show.
  const documentOnly = selected.filter((emotion) => !known.has(emotion));

  function chip(emotion: string) {
    const active = selected.includes(emotion);
    return (
      <button
        key={emotion}
        type="button"
        className={active ? "emotion-chip selected" : "emotion-chip"}
        aria-pressed={active}
        onClick={() => onToggle(emotion)}
      >
        {emotion}
      </button>
    );
  }

  return (
    <div className={expanded ? "emotion-picker expanded" : "emotion-picker"}>
      <div id="emotion-chips" className="emotion-chips" role="group" aria-labelledby="document-emotion-label">
        {expanded
          ? EMOTION_GROUPS.map((group) => (
            <Fragment key={group.label}>
              <span className="emotion-group-label" role="heading" aria-level={3}>
                {group.label}
              </span>
              {group.emotions.map(chip)}
            </Fragment>
          ))
          : collapsedEmotions(selected).map(chip)}
        {expanded && documentOnly.length > 0 && (
          <Fragment>
            <span className="emotion-group-label" role="heading" aria-level={3}>
              From this document
            </span>
            {documentOnly.map(chip)}
          </Fragment>
        )}
      </div>
      <button
        type="button"
        className="emotion-more"
        aria-expanded={expanded}
        aria-controls="emotion-chips"
        onClick={() => setExpanded((current) => !current)}
      >
        {expanded ? "See fewer emotions" : "See more emotions"}
      </button>
    </div>
  );
}
