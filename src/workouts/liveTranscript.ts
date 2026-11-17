type Edit = { start: number; end: number; text: string[] };
const tokens = (text: string) => text.match(/\s+|[^\s]+/g) ?? [];

/** Token edits against one shared baseline; trim unchanged ends before alignment. */
function edits(before: string[], after: string[]): Edit[] {
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let endBefore = before.length, endAfter = after.length;
  while (endBefore > prefix && endAfter > prefix && before[endBefore - 1] === after[endAfter - 1]) { endBefore -= 1; endAfter -= 1; }
  const a = before.slice(prefix, endBefore), b = after.slice(prefix, endAfter);
  const width = b.length + 1;
  const lengths = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) {
    lengths[i * width + j] = a[i] === b[j] ? lengths[(i + 1) * width + j + 1] + 1
      : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
  }
  const result: Edit[] = []; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i += 1; j += 1; continue; }
    const start = i; const text: string[] = [];
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j < b.length && (i === a.length || lengths[i * width + j + 1] >= lengths[(i + 1) * width + j])) text.push(b[j++]);
      else i += 1;
    }
    result.push({ start: prefix + start, end: prefix + i, text });
  }
  return result;
}

/** Manual corrections win overlapping recognizer revisions; new speech still appends. */
export function mergeVoiceTranscript(previousSpeech: string, nextSpeech: string, currentText: string): string {
  if (currentText === previousSpeech) return nextSpeech;
  const baseline = tokens(previousSpeech), current = tokens(currentText);
  const manual = edits(baseline, current);
  const recognized = edits(baseline, tokens(nextSpeech));
  const mapped = (position: number, includeBoundaryInsertion: boolean) => position + manual.filter(edit =>
    edit.end < position || edit.end === position && (edit.start !== edit.end || includeBoundaryInsertion))
    .reduce((offset, edit) => offset + edit.text.length - (edit.end - edit.start), 0);
  for (const edit of recognized.reverse()) {
    const append = edit.start === baseline.length && edit.end === edit.start;
    const conflict = manual.some(change => edit.start === edit.end
      ? change.start <= edit.start && edit.start < change.end || change.start === edit.start && change.end === change.start
      : change.start < edit.end && change.end > edit.start || change.start === change.end && change.start > edit.start && change.start < edit.end);
    if (conflict && !append) continue;
    const start = append ? current.length : mapped(edit.start, true);
    const end = append ? current.length : mapped(edit.end, false);
    current.splice(start, end - start, ...edit.text);
  }
  return current.join('');
}
