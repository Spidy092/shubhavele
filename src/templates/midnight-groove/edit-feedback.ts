type Control = HTMLInputElement | HTMLTextAreaElement;
type Inspection = { value: (name: string) => string; scheduleValid: boolean };
export function collectGrooveCorrectionFields<T extends Pick<Control, 'name' | 'hasAttribute' | 'willValidate' | 'validity'>>(fields: readonly T[], value: (name: string) => string, scheduleValid: boolean): T[] {
  return fields.filter(field =>
    (field.hasAttribute('required') && !value(field.name)) ||
    (field.willValidate && !field.validity.valid) ||
    (field.name === 'date' && !scheduleValid));
}
function visibleLabel(field: Control): string {
  const label = field.closest('label');
  return [...(label?.childNodes ?? [])]
    .filter(node => node.nodeType === Node.TEXT_NODE)
    .map(node => node.textContent ?? '').join('').trim();
}
export function createGrooveEditFeedback(editor: HTMLFormElement, status: HTMLElement, list: HTMLUListElement, invalidMessage: string, inspect: () => Inspection) {
  let epoch = 0;
  let pending = false;
  let checking = false;
  let signature = '';
  const fields = () => [...editor.querySelectorAll<Control>('input,textarea')];
  function clear() {
    epoch++;
    pending = false;
    signature = '';
    status.textContent = '';
    list.hidden = true;
    list.replaceChildren();
  }
  function show(state: Inspection, focus = false) {
    const invalid = collectGrooveCorrectionFields(fields(), state.value, state.scheduleValid);
    const entries = invalid.map(field => ({field, label: visibleLabel(field)})).filter(entry => entry.label);
    const next = JSON.stringify(entries.map(({field,label}) => [field.name,label]));
    if (status.textContent !== invalidMessage) status.textContent = invalidMessage;
    if (next !== signature) {
      signature = next;
      list.replaceChildren(...entries.map(({field,label}) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', () => field.focus());
        item.append(button);
        return item;
      }));
    }
    list.hidden = !entries.length;
    if (focus && invalid[0]) invalid[0].focus();
  }
  function checkNativeValidity() {
    checking = true;
    try { return editor.checkValidity(); }
    finally { checking = false; }
  }
  editor.addEventListener('invalid', event => {
    if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) || checking || pending) return;
    pending = true;
    const expected = epoch;
    window.setTimeout(() => {
      if (expected !== epoch) return;
      pending = false;
      const state = inspect();
      if (collectGrooveCorrectionFields(fields(), state.value, state.scheduleValid).length) show(state);
      else clear();
    }, 0);
  }, true);
  return {clear, show, checkNativeValidity};
}
