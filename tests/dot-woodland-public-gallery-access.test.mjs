import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('src/templates/woodland-birthday/Invitation.astro');
const css = read('src/templates/woodland-birthday/styles.css');
const gallery = source.slice(source.indexOf('<!-- 6. From the Woods (Gallery) -->'), source.indexOf('<!-- 6b. Bark/leaf-green scratch'));
const dialog = source.match(/<dialog\b[^>]*\bdata-wb-lightbox\b[\s\S]*?<\/dialog>/)?.[0] ?? '';

test('gallery links open existing artwork natively, including without script', () => {
  assert.match(gallery, /<a\s+href=\{item.src\}\s+class="wb-gallery-trigger"[\s\S]*?data-full=\{item.src\}[\s\S]*?data-caption=\{item.caption\}/);
  assert.match(gallery, /<img\s+src=\{item.src\}\s+srcset=\{srcsetFor\(item.src\)\}[\s\S]*?alt=\{item.alt\}/);
  assert.match(gallery, /<\/a>\s*<figcaption>\{item.caption\}<\/figcaption>/);
  assert.match(gallery, /Open any picture to view it full size/);
  assert.doesNotMatch(gallery, /<button\b|Tap any picture to view it full size/);
  const demo = JSON.parse(read('src/templates/woodland-birthday/demo.json'));
  const detailsArt = demo.gallery?.[0] ?? demo.art;
  const picnicArt = demo.gallery?.[1] ?? demo.story?.art ?? demo.art;
  assert.ok([demo.art.src, detailsArt.src, picnicArt.src].every(path => /^\/art\/[^/]+\.webp$/.test(path)));
});

test('native dialog is closed by default and keeps the original caption and artwork target', () => {
  assert.ok(dialog, 'native dialog exists');
  assert.match(dialog, /aria-label="Enlarged artwork"/);
  assert.match(dialog, /<button\b[^>]*data-wb-lb-close[^>]*aria-label="Close"/);
  assert.match(dialog, /<img data-wb-lb-img alt=""/);
  assert.match(dialog, /<p class="wb-lightbox-caption" data-wb-lb-caption/);
  assert.doesNotMatch(dialog.match(/<dialog\b[^>]*>/)[0], /\bhidden\b/);
  assert.match(css, /\.wb-lightbox:not\(\[open\]\)\s*\{\s*display:\s*none/);
  assert.match(css, /\.wb-lightbox\s*\{[^}]*max-width:\s*none;[^}]*max-height:\s*none;[^}]*overflow:\s*auto;/);
});

// Execute the actual bounded leaf listener block with DOM-shaped nodes only:
// it does not start a browser or load the artwork. The only AST syntax removed
// is the fixed template's TypeScript DOM selector generic and local annotations.
function setup(mode = 'success') {
  const start = source.indexOf('/* ---------- Gallery lightbox ---------- */');
  const end = source.indexOf('/* ---------- Floating music button visibility', start);
  const block = source.slice(start, end)
    .replace(/<HTML(?:Dialog|Image|Button|Anchor)Element>/g, '')
    .replace(/<HTMLElement>/g, '')
    .replace(/:\s*(?:HTMLAnchorElement|HTMLElement)\s*\|\s*null/g, '')
    .replace(/\(trigger:\s*(?:HTMLAnchorElement|HTMLElement)\)/g, '(trigger)');
  const makeNode = () => {
    const listeners = new Map();
    return {
      listeners, focused: 0,
      addEventListener(type, fn) {
        const entries = listeners.get(type) ?? [];
        entries.push(fn);
        listeners.set(type, entries);
      },
      dispatch(type, overrides = {}) {
        const event = {
          target: this, button: 0, defaultPrevented: false,
          metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
          preventDefault() { this.defaultPrevented = true; },
          ...overrides,
        };
        for (const fn of listeners.get(type) ?? []) fn(event);
        return event;
      },
      focus() { this.focused++; },
    };
  };
  const lightbox = { ...makeNode(), open: false, hidden: true, opened: 0, closed: 0 };
  if (mode !== 'unsupported') {
    lightbox.showModal = () => {
      if (mode === 'throw') throw new Error('Cannot show modal');
      if (mode === 'not-open') return;
      lightbox.open = true;
      lightbox.opened++;
    };
    lightbox.close = () => {
      if (!lightbox.open) return;
      lightbox.open = false;
      lightbox.closed++;
      lightbox.dispatch('close');
    };
  }
  const image = { ...makeNode(), src: '', alt: '' };
  const caption = { ...makeNode(), textContent: '' };
  const closer = makeNode();
  const trigger = {
    ...makeNode(),
    dataset: { full: '/art/example-woodland.webp', caption: 'Sample caption' },
    getAttribute(name) { return name === 'href' ? this.dataset.full : null; },
    querySelector(name) { return name === 'img' ? { alt: 'Sample illustration' } : null; },
  };
  const nodes = {
    '[data-wb-lightbox]': lightbox,
    '[data-wb-lb-img]': image,
    '[data-wb-lb-caption]': caption,
    '[data-wb-lb-close]': closer,
  };
  if (mode === 'missing-image') delete nodes['[data-wb-lb-img]'];
  const root = {
    querySelector(selector) { return nodes[selector] ?? null; },
    querySelectorAll(selector) { return selector === '[data-wb-gallery-item]' ? [trigger] : []; },
  };
  const document = makeNode();
  new Function('root', 'document', block)(root, document);
  return { trigger, lightbox, image, caption, closer, document };
}

test('ordinary click on complete native modal consumes link and presents exact image text', () => {
  const { trigger, lightbox, image, caption, closer } = setup();
  const event = trigger.dispatch('click');
  assert.equal(event.defaultPrevented, true);
  assert.equal(lightbox.opened, 1);
  assert.equal(image.src, trigger.dataset.full);
  assert.equal(image.alt, 'Sample illustration');
  assert.equal(caption.textContent, trigger.dataset.caption);
  assert.equal(closer.focused, 1);
});

test('modified, non-primary and already-prevented clicks do not invoke enhancement', () => {
  for (const eventProps of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{defaultPrevented:true}]) {
    const { trigger, lightbox, image } = setup();
    const event = trigger.dispatch('click', eventProps);
    assert.equal(event.defaultPrevented, eventProps.defaultPrevented === true);
    assert.equal(lightbox.opened, 0);
    assert.equal(image.src, '');
  }
});

test('unavailable, incomplete or failing native modal leaves the anchor default untouched', () => {
  for (const mode of ['unsupported','throw','not-open','missing-image']) {
    const { trigger, lightbox, image } = setup(mode);
    assert.equal(trigger.dispatch('click').defaultPrevented, false);
    assert.equal(lightbox.open, false);
    assert.equal(image.src, '');
  }
});

test('Close, backdrop and simulated native Escape route through close event and restore opener', () => {
  for (const how of ['button', 'backdrop', 'native-cancel']) {
    const { trigger, lightbox, image, closer, document } = setup();
    assert.equal(trigger.dispatch('click').defaultPrevented, true);
    // Native dialog owns focus containment and cancel behavior. Stub only its
    // event contract here, not an actual browser or keyboard.
    lightbox.dispatch('click', {target: image});
    assert.equal(lightbox.open,true);
    if (how === 'button') closer.dispatch('click');
    else if (how === 'backdrop') lightbox.dispatch('click');
    else {
      const event = lightbox.dispatch('cancel');
      assert.equal(event.defaultPrevented,false);
      lightbox.close();
    }
    assert.equal(lightbox.open,false);
    assert.equal(trigger.focused,1);
    assert.equal(document.listeners.has('keydown'),false);
  }
});
