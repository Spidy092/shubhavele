// Naadu formal V8 Customer editor controls. The future existing editor mount
// supplies the exact locally enabled server manifest, stored pins, current
// verified draft context and the actual shared canonical contract functions.
// No route, authority, storage, publication, media or review implementation.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.exec(value)?.[0] === value;
const copy = value => structuredClone(value);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const reject = code => { throw Object.assign(new TypeError(code), { code }); };
const cap = 32;
const partyLimits = Object.freeze({ name: 180, role: 160, honorific: 160 });
const badText = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const requiredContract = ['matchesNaaduFormalV8Pins', 'matchesNaaduFormalV8Manifest',
  'normalizeNaaduFormalV8Draft', 'validateNaaduFormalV8Transition', 'copyNaaduFormalV8Binding'];

export function formalEditorAvailable(context, contract) {
  try {
    return context?.localEnabled === true && id(context.projectId) && context.draft?.templateId === 'naadu'
      && requiredContract.every(key => typeof contract?.[key] === 'function')
      && contract.matchesNaaduFormalV8Pins(context.pins)
      && contract.matchesNaaduFormalV8Pins(context.draft._versions)
      && contract.matchesNaaduFormalV8Manifest(context.manifest);
  } catch { return false; }
}
function canonical(context, contract) {
  if (!formalEditorAvailable(context, contract)) reject('formal_editor_unavailable');
  return contract.normalizeNaaduFormalV8Draft(context.draft, { projectId: context.projectId });
}
const bindingFor = (draft, sectionId) => draft.formalBindings.find(binding => binding.sectionId === sectionId);
export function isFormalEditorSection(context, contract, sectionId) {
  try { return id(sectionId) && Boolean(bindingFor(canonical(context, contract), sectionId)); }
  catch { return false; }
}
const emptyBinding = sectionId => ({ kind: 'formal-invitation', version: 1, sectionId, parties: [], functionIds: [] });
const emptySection = sectionId => ({ id: sectionId, type: 'text', enabled: true,
  title: '', text: '', imageAssetId: '', imageAlt: '', images: [] });
const freeze = value => {
  if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
};

// Pair operations for the existing editor's formal text slot. Its existing
// mounted handler remains responsible for current selection, focus, touch(),
// save acknowledgement, and same-tab undo lifetime. Never apply partial pair.
export function planFormalSectionChange(context, contract, action, options = {}) {
  const before = canonical(context, contract), next = copy(context.draft);
  const { projectId } = context;
  const existing = sectionId => {
    if (!id(sectionId)) reject('invalid_formal_section');
    const index = next.sections.findIndex(section => section.id === sectionId);
    const binding = bindingFor(before, sectionId);
    if (index < 0 || !binding) reject('formal_binding_required');
    return { index, binding };
  };
  const free = sectionId => {
    if (!id(sectionId) || next.sections.some(s => s.id === sectionId)) reject('invalid_formal_section_id');
    if (next.sections.length >= cap) reject('formal_section_capacity');
  };
  let receipt = null;
  switch (action) {
    case 'add': {
      const sectionId = options.sectionId;
      free(sectionId);
      next.sections.push(emptySection(sectionId));
      next.formalBindings.push(emptyBinding(sectionId));
      break;
    }
    case 'duplicate': {
      const { index, binding } = existing(options.sectionId);
      const sectionId = options.newSectionId;
      free(sectionId);
      const cloned = contract.copyNaaduFormalV8Binding(binding, sectionId, { projectId });
      next.sections.splice(index + 1, 0, { ...copy(next.sections[index]), id: sectionId, enabled: false });
      next.formalBindings.push(cloned);
      break;
    }
    case 'delete': {
      const { index, binding } = existing(options.sectionId);
      receipt = freeze({
        projectId, sectionId: options.sectionId, index,
        beforeId: next.sections[index - 1]?.id ?? null, afterId: next.sections[index + 1]?.id ?? null,
        section: copy(next.sections[index]), binding: copy(binding),
      });
      next.sections.splice(index, 1);
      next.formalBindings = next.formalBindings.filter(b => b.sectionId !== receipt.sectionId);
      break;
    }
    case 'undo': {
      const old = options.receipt;
      if (!old || old.projectId !== projectId || old.section?.id !== old.sectionId ||
          old.binding?.sectionId !== old.sectionId || !Number.isSafeInteger(old.index) || old.index < 0) reject('invalid_formal_undo');
      free(old.sectionId);
      const prior = next.sections.findIndex(s => s.id === old.beforeId);
      const after = next.sections.findIndex(s => s.id === old.afterId);
      const position = after >= 0 && prior < after ? after : prior >= 0 && after < 0 ? prior + 1 : Math.min(old.index, next.sections.length);
      next.sections.splice(position, 0, copy(old.section));
      next.formalBindings.push(copy(old.binding));
      break;
    }
    case 'move': {
      const { index } = existing(options.sectionId);
      const to = options.position;
      if (!Number.isInteger(to) || to < 0 || to >= next.sections.length) reject('invalid_formal_position');
      if (to !== index) next.sections.splice(to, 0, ...next.sections.splice(index, 1));
      break;
    }
    case 'visibility': {
      const { index } = existing(options.sectionId);
      if (typeof options.enabled !== 'boolean') reject('invalid_formal_visibility');
      next.sections[index].enabled = options.enabled;
      break;
    }
    default: reject('unknown_formal_action');
  }
  // Validate the whole pair, including any retained missing function IDs. A
  // newly invalid copied/restored reference is not silently dropped. Return
  // only the section/binding patch; do not normalize unrelated draft fields.
  const accepted = contract.validateNaaduFormalV8Transition(context.draft, next, { projectId });
  return { sections: next.sections, formalBindings: accepted.formalBindings, receipt };
}

const element = (doc, tag, text, className) => {
  const node = doc.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const button = (doc, text, aria) => {
  const node = element(doc, 'button', text, 'studio-button');
  node.type = 'button';
  if (aria) node.setAttribute('aria-label', aria);
  return node;
};

/**
 * Construct actual DOM controls for an existing exact formal binding.
 * readCurrent() provides the live draft after any existing save clone;
 * isCurrent() fences the exact mounted selection/owner in the future caller;
 * onApply() synchronously commits only the binding patch and invokes the
 * existing draft touch/save UX, not an independent save. No sample facts.
 */
export function createFormalInvitationEditor({ doc = globalThis.document, sectionId, contract, readCurrent, isCurrent, onApply }) {
  if (!doc || !id(sectionId) || typeof readCurrent !== 'function' || typeof isCurrent !== 'function' || typeof onApply !== 'function') return null;
  let initial;
  try {
    initial = readCurrent();
    if (isCurrent(initial) !== true || !isFormalEditorSection(initial, contract, sectionId)) return null;
  } catch { return null; }
  const projectId = initial.projectId;
  let staging = null, disposed = false;
  const current = () => {
    if (disposed) reject('formal_editor_stale');
    const context = readCurrent();
    if (context?.projectId !== projectId || isCurrent(context) !== true) reject('formal_editor_stale');
    const draft = canonical(context, contract), binding = bindingFor(draft, sectionId);
    if (!binding) reject('formal_editor_stale');
    return { context, draft, binding };
  };
  // The existing section already has a bordered card. Do not nest multiple
  // padded cards/fieldsets that consume the narrow editor's readable width.
  const panel = element(doc, 'div', null, 'studio-form');
  panel.dataset.formalEditor = sectionId;
  panel.setAttribute('role', 'group');
  const heading = element(doc, 'p');
  heading.id = 'formal-' + sectionId + '-heading';
  heading.append(element(doc, 'strong', 'Formal invitation details'));
  panel.setAttribute('aria-labelledby', heading.id);
  panel.append(heading);
  panel.append(element(doc, 'p', 'Use section controls for title, wording, visibility and order.', 'studio-small'));
  const status = element(doc, 'p', '', 'studio-small');
  status.setAttribute('role', 'status');
  const list = element(doc, 'div', null, 'studio-form');
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', 'Inviting people');
  const add = button(doc, 'Add inviting person');
  const formArea = element(doc, 'div', null, 'studio-form');
  formArea.hidden = true;
  const functions = element(doc, 'div', null, 'studio-form');
  functions.setAttribute('role', 'group');
  functions.setAttribute('aria-labelledby', 'formal-' + sectionId + '-functions');
  panel.append(list, add, formArea, functions, status);
  const message = (text, error = false) => {
    status.textContent = text;
    status.className = error ? 'studio-small studio-error' : 'studio-small';
  };
  const stale = () => message('This formal invitation changed. Reopen the section before applying edits.', true);
  const apply = (nextBinding, oldBinding, context) => {
    const next = copy(context.draft);
    const i = next.formalBindings.findIndex(item => item.sectionId === sectionId);
    if (i < 0) reject('formal_editor_stale');
    next.formalBindings[i] = nextBinding;
    const accepted = contract.validateNaaduFormalV8Transition(context.draft, next, { projectId });
    const result = bindingFor(accepted, sectionId);
    if (!result || isCurrent(context) !== true) reject('formal_editor_stale');
    if (onApply({ projectId, sectionId, expectedBinding: copy(oldBinding), nextBinding: copy(result) }) !== true) reject('formal_editor_stale');
    if (!equal(current().binding, result)) reject('formal_editor_stale');
    message('Applied to draft.');
  };
  const focusParty = index => {
    const actions = [...list.querySelectorAll('[data-formal-edit]')];
    (actions[Math.min(index, actions.length - 1)] || add).focus();
  };
  function drawParties() {
    const { binding } = current();
    list.replaceChildren();
    if (!binding.parties.length) { const empty = element(doc, 'p', 'No inviting people added.', 'studio-small'); empty.setAttribute('role', 'listitem'); list.append(empty); }
    const renderedParties = copy(binding.parties);
    renderedParties.forEach((person, i) => {
      const li = element(doc, 'div', null, 'studio-form');li.setAttribute('role', 'listitem');
      const name = element(doc, 'p', [person.honorific, person.name].filter(Boolean).join(' '), 'studio-small'); name.dir = 'auto';li.append(name);
      if (person.role) { const role = element(doc, 'p', person.role, 'studio-small');role.dir = 'auto';li.append(role); }
      const actions = element(doc, 'div', null, 'studio-actions');
      const edit = button(doc, 'Edit', 'Edit inviting person ' + (i + 1)); edit.dataset.formalEdit = String(i);
      const remove = button(doc, 'Remove', 'Remove inviting person ' + (i + 1));
      edit.addEventListener('click', () => beginPerson(i, renderedParties));
      remove.addEventListener('click', () => {
        if (staging) return message('Apply or cancel the current person first.', true);
        try {
          const live = current();
          if (!equal(live.binding.parties, renderedParties)) return stale();
          const next = copy(live.binding);
          next.parties.splice(i, 1);
          apply(next, live.binding, live.context);
          drawParties(); focusParty(i);
        } catch { stale(); }
      });
      actions.append(edit, remove);li.append(actions);list.append(li);
    });
    add.disabled = binding.parties.length >= cap;
  }
  function closePerson(index) {
    staging = null;
    formArea.hidden = true;
    formArea.replaceChildren();
    if (index === null && !add.disabled) add.focus();
    else focusParty(index ?? 0);
  }
  function beginPerson(index = null, renderedParties = null) {
    if (staging) return message('Apply or cancel the current person first.', true);
    try {
      const { binding } = current();
      if (index === null && binding.parties.length >= cap) return message('You can add up to 32 inviting people.', true);
      // The displayed index identifies that rendered party, not any later
      // same-context row occupying the index. Equivalent save clones are OK.
      if (index !== null && (!equal(binding.parties, renderedParties) || !binding.parties[index])) return stale();
      const person = index === null ? { name: '', role: '', honorific: '' } : copy(binding.parties[index]);
      staging = { index, parties: copy(binding.parties) };
      formArea.replaceChildren();
      formArea.hidden = false;
      formArea.append(element(doc, 'p', index === null ? 'Add inviting person' : 'Edit inviting person ' + (index + 1)));
      const fields = {}, hints = {};
      for (const key of ['name', 'role', 'honorific']) {
        const label = element(doc, 'label', key === 'name' ? 'Name (required)' : key === 'role' ? 'Role (optional)' : 'Honorific (optional)');
        const input = element(doc, 'input');
        input.type = 'text'; input.maxLength = partyLimits[key]; input.value = person[key];
        input.dir = 'auto'; input.autocomplete = 'off';
        if (key === 'name') input.required = true;
        const hint = element(doc, 'span', '', 'studio-small studio-error');
        hint.id = 'formal-' + sectionId + '-' + key + '-error'; hint.hidden = true;
        input.setAttribute('aria-describedby', hint.id);
        input.addEventListener('input', () => { hint.hidden = true; hint.textContent = ''; input.removeAttribute('aria-invalid'); });
        fields[key] = input; hints[key] = hint;
        label.append(input, hint); formArea.append(label);
      }
      const actions = element(doc, 'div', null, 'studio-actions');
      const applyButton = button(doc, index === null ? 'Add person to draft' : 'Apply person changes');
      const cancel = button(doc, 'Cancel');
      function commit() {
        if (!staging) return;
        const entry = {};
        for (const key of ['name', 'role', 'honorific']) {
          const input = fields[key], value = input.value;
          const error = key === 'name' && !value.trim() ? 'Enter a name.'
            : value.length > partyLimits[key] ? 'Use up to ' + partyLimits[key] + ' characters.'
              : badText.test(value) ? 'Remove non-printing characters.' : '';
          if (error) {
            input.setAttribute('aria-invalid', 'true'); hints[key].textContent = error; hints[key].hidden = false; input.focus();
            return message('Correct the highlighted field. Nothing was applied.', true);
          }
          entry[key] = value.trim();
        }
        try {
          const live = current();
          if (!equal(live.binding.parties, staging.parties)) return stale();
          const next = copy(live.binding);
          const savedIndex = index === null ? next.parties.length : index;
          if (index === null) next.parties.push(entry); else next.parties[index] = entry;
          apply(next, live.binding, live.context);
          drawParties();closePerson(savedIndex);
        } catch { stale(); }
      }
      applyButton.addEventListener('click', commit);
      cancel.addEventListener('click', () => { closePerson(index); message('Person changes cancelled.'); });
      // This component sits inside the existing draft form. Enter applies the
      // explicit person edit, not an unrelated form submission.
      for (const input of Object.values(fields)) input.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
      });
      actions.append(applyButton, cancel);formArea.append(actions);
      fields.name.focus();
    } catch { stale(); }
  }
  function drawFunctions(focusId = null) {
    const { draft, binding } = current();
    const legend = element(doc, 'p');legend.id = 'formal-' + sectionId + '-functions';legend.append(element(doc, 'strong', 'Include existing functions'));
    functions.replaceChildren(legend);
    functions.append(element(doc, 'p', 'Choose functions from your invitation. Hidden functions stay hidden.', 'studio-small'));
    const selected = new Set(binding.functionIds), ids = new Set(draft.ceremonies.map(c => c.id));
    if (!draft.ceremonies.length) functions.append(element(doc, 'p', 'No functions available. Add a function in your invitation first.', 'studio-small'));
    for (const c of draft.ceremonies) {
      const label = element(doc, 'label', null, 'studio-check');
      const input = element(doc, 'input');
      input.type = 'checkbox'; input.checked = selected.has(c.id);
      input.disabled = !input.checked && selected.size >= cap;input.dataset.formalFunction = c.id;
      input.style.flexShrink = '0'; // Existing checkbox size, never squeeze beside a long label.
      const text = element(doc, 'span', (c.title || 'Untitled function') + (c.enabled ? '' : ' (hidden)'), 'studio-small');text.dir = 'auto';
      label.append(input, text);functions.append(label);
      input.addEventListener('change', () => {
        try {
          const live = current(), next = copy(live.binding);
          if (!live.draft.ceremonies.some(row => row.id === c.id)) { drawFunctions(); return stale(); }
          if (input.checked && !next.functionIds.includes(c.id)) next.functionIds.push(c.id);
          else if (!input.checked) next.functionIds = next.functionIds.filter(value => value !== c.id);
          apply(next, live.binding, live.context);drawFunctions(c.id);
        } catch { input.checked = selected.has(c.id);stale(); }
      });
    }
    let missingIndex = 0;
    for (const ref of binding.functionIds) if (!ids.has(ref)) {
      missingIndex++;
      const row = element(doc, 'div', null, 'studio-actions');
      row.append(element(doc, 'span', 'A selected function is missing. Remove its reference to resolve this.', 'studio-small studio-error'));
      const remove = button(doc, 'Remove missing reference', 'Remove missing function reference ' + missingIndex);
      remove.addEventListener('click', () => {
        try {
          const live = current(), next = copy(live.binding);
          if (live.draft.ceremonies.some(c => c.id === ref) || !next.functionIds.includes(ref)) return stale();
          next.functionIds = next.functionIds.filter(value => value !== ref);
          apply(next, live.binding, live.context);drawFunctions();
          (functions.querySelector('button, input') || add).focus();
        } catch { stale(); }
      });
      row.append(remove);functions.append(row);
    }
    if (focusId) [...functions.querySelectorAll('input')].find(input => input.dataset.formalFunction === focusId)?.focus();
  }
  add.addEventListener('click', () => beginPerson());
  try { drawParties(); drawFunctions(); } catch { return null; }
  return Object.freeze({
    element: panel,
    // The future existing editor must apply/cancel or guard navigation while
    // this staged edit exists. It is not committed draft content or a save.
    hasPendingEdits: () => Boolean(staging),
    dispose: () => { disposed = true; staging = null; panel.remove(); },
  });
}
