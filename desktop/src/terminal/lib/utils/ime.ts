// WebKit can report a Telex keystroke as a replacement of the whole word.
// The shell already has the prefix, so only rewrite the changed suffix.
function replacementKeys(previous: string, next: string) {
  const before = Array.from(previous);
  const after = Array.from(next);
  let common = 0;
  while (common < before.length && before[common] === after[common]) common++;
  return '\x7f'.repeat(before.length - common) + after.slice(common).join('');
}

export function bindTextReplacement(textarea: HTMLTextAreaElement, send: (data: string) => void) {
  let selected: string | undefined;
  const controller = new AbortController();
  const options = {signal: controller.signal};

  // The selection collapses by the time input fires. Leave ordinary typing
  // and IME composition events to xterm and only send completed edits.
  textarea.addEventListener('beforeinput', event => {
    selected = undefined;
    if (event.inputType !== 'insertReplacementText' || event.isComposing) return;
    const {value, selectionStart, selectionEnd} = textarea;
    if (selectionStart < selectionEnd && selectionEnd === value.length) {
      selected = value.slice(selectionStart);
    }
  }, options);

  textarea.addEventListener('input', event => {
    const previous = selected;
    selected = undefined;
    if (previous === undefined || textarea.readOnly || event.isComposing) return;
    if (event.inputType !== 'insertReplacementText' || event.data == null) return;
    const keys = replacementKeys(previous, event.data);
    if (keys) send(keys);
  }, options);

  return {dispose: () => controller.abort()};
}
