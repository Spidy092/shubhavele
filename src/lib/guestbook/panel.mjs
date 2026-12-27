import { copy } from "./locales.mjs";
export function mountGuestbook(
  root,
  { endpoint, account, invitation, locale, reviewed, subscribe },
) {
  const { lang, text: t } = copy(locale, reviewed),
    owner = !!account;
  const url = new URL(endpoint, location.origin);
  if (url.origin !== location.origin) throw new Error("Same origin required");
  root.replaceChildren();
  root.className = "gb " + (owner ? "gb-owner" : "gb-guest");
  root.lang = lang;
  function add(parent, tag, text = "", cls = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    parent.append(el);
    return el;
  }
  const head = add(root, "header");
  if (owner) add(head, "small", invitation);
  add(head, "h2", t.title);
  const status = add(root, "div", "", "gb-status"),
    content = add(root, "div");
  status.setAttribute("role", "status");
  status.tabIndex = -1;
  let state = "pending",
    after = 0,
    busy = false,
    sequence = 0,
    draft = "",
    accepted = false,
    key = crypto.randomUUID(),
    revision;
  function button(parent, label, run, cls = "") {
    const el = add(parent, "button", label, cls);
    el.type = "button";
    el.onclick = () => {
      if (!busy) run();
    };
    return el;
  }
  function reset() {
    key = crypto.randomUUID();
    draft = "";
    accepted = false;
  }
  async function request(body, notice = "", focus = true) {
    const token = ++sequence;
    busy = true;
    content.inert = true;
    status.textContent = body ? t.saving : t.loading;
    if (focus) status.focus({ preventScroll: true });
    url.search = new URLSearchParams({ state, after });
    try {
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          ...(owner
            ? { "x-invitation-context": encodeURIComponent(account) }
            : {}),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      if ([401, 403, 404, 410].includes(response.status)) {
        if (sequence !== token) return;
        reset();
        after = 0;
        content.replaceChildren();
        status.textContent = t.unavailable;
        button(content, t.refresh, () => request());
        return;
      }
      const data = await response.json();
      if (sequence !== token) return;
      if (response.status === 409) {
        accepted = false;
        key = crypto.randomUUID();
        after = 0;
        return request(undefined, t.stale);
      }
      if (response.status === 400 && body && !owner) {
        status.textContent = t.invalid;
        return;
      }
      if (!response.ok) throw Error();
      if (body) {
        reset();
        after = 0;
        content.replaceChildren();
        return request(undefined, owner ? t.saved : t.received);
      }
      if (!owner && !/^[a-f0-9]{64}$/.test(data.noticeRef)) throw Error();
      const current = owner ? data.version : data.noticeRef;
      if (revision !== current) {
        if (revision !== undefined) reset();
        accepted = false;
        key = crypto.randomUUID();
        revision = current;
      }
      status.textContent = notice;
      render(data);
    } catch {
      if (sequence !== token) return;
      content.replaceChildren();
      status.textContent = [notice, t.error].join(" ");
      button(content, t.retry, () => request(body, notice), "gb-main");
      button(content, t.refresh, () => request());
    } finally {
      if (sequence === token) {
        busy = false;
        content.inert = false;
      }
    }
  }
  function render(d) {
    content.replaceChildren();
    if (owner) {
      const controls = add(content, "div", "", "gb-row");
      add(controls, "strong", d.enabled ? t.on : t.off);
      button(controls, d.enabled ? t.disable : t.enable, () => {
        if (!d.enabled || confirm(t.hide))
          request({
            version: d.version,
            generation: d.generation,
            key: crypto.randomUUID(),
            enabled: !d.enabled,
          });
      });
      add(content, "p", d.policy + " · " + d.consent);
      const tabs = add(content, "div", "", "gb-row");
      for (const tab of ["pending", "approved", "history"]) {
        button(
          tabs,
          t[tab] + (tab === "history" ? "" : " · " + (d.counts[tab] || 0)),
          () => {
            state = tab;
            after = 0;
            request();
          },
        ).setAttribute("aria-pressed", String(tab === state));
      }
    } else {
      add(content, "p", t.intro);
      const form = add(content, "form"),
        label = add(form, "label", t.label),
        field = add(label, "textarea");
      field.rows = 4;
      field.dir = "auto";
      field.value = draft;
      const count = add(form, "small", "", "gb-count");
      const consent = add(form, "label", "", "gb-consent"),
        box = add(consent, "input");
      box.type = "checkbox";
      box.checked = accepted;
      add(consent, "span", d.consent);
      const update = () =>
        (count.textContent = [...draft].length + " / " + d.max);
      update();
      field.oninput = () => {
        draft = field.value;
        key = crypto.randomUUID();
        update();
      };
      box.onchange = () => (accepted = box.checked);
      add(form, "button", t.send, "gb-main").type = "submit";
      form.onsubmit = (e) => {
        e.preventDefault();
        if (busy) return;
        if (!draft.trim() || [...draft].length > d.max || !accepted) {
          status.textContent = t.invalid;
          (!draft.trim() || accepted ? field : box).focus();
          return;
        }
        request({ body: draft, key, consent: accepted, version: d.version, noticeRef: d.noticeRef });
      };
    }
    const row = add(content, "div", "", "gb-row");
    add(row, "h3", owner ? t[state] : t.wishes);
    button(row, t.refresh, () => {
      after = 0;
      request();
    });
    if (!d.items.length) add(content, "p", t.empty);
    for (const [index, item] of d.items.entries()) {
      const card = add(content, "article");
      card.setAttribute(
        "aria-label",
        (owner ? t[state] : t.wishes) + " " + (index + 1),
      );
      if (owner)
        add(
          card,
          "small",
          t[item.state] + " · " + new Date(item.updated).toLocaleString(lang),
        );
      if (item.body) add(card, "p", item.body).dir = "auto";
      if (owner && item.state !== "deleted") {
        const actions = add(card, "div", "", "gb-row");
        for (const [label, target] of [
          ...(state === "pending"
            ? [
                ["approve", "approved"],
                ["reject", "rejected"],
              ]
            : state === "approved"
              ? [["remove", "removed"]]
              : []),
          ["delete", "deleted"],
        ]) {
          button(
            actions,
            t[label],
            () => {
              if (label === "approve" || confirm(t.confirm))
                request({
                  key: crypto.randomUUID(),
                  version: d.version,
                  id: item.id,
                  expected: item.version,
                  state: target,
                });
            },
            label === "approve" ? "gb-main" : "",
          );
        }
      }
    }
    if (after)
      button(content, t.first, () => {
        after = 0;
        request();
      });
    if (d.next)
      button(content, t.next, () => {
        after = d.next;
        request();
      });
  }
  function clear() {
    sequence++;
    content.replaceChildren();
    status.textContent = "";
  }
  function refresh() {
    if (document.hidden) clear();
    else request(undefined, "", false);
  }
  // The host signals access or moderation changes without sharing message data.
  const unsubscribe = subscribe?.(() => {
    clear();
    reset();
    after = 0;
    refresh();
  });
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", refresh);
  refresh();
  return () => {
    clear();
    reset();
    unsubscribe?.();
    root.replaceChildren();
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pagehide", clear);
    window.removeEventListener("pageshow", refresh);
  };
}
