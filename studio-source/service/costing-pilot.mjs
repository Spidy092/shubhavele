import { eventEstimate } from "./commercial-review.mjs";

const eventFields = {
  start: "Start (UTC)",
  end: "End (UTC)",
  photos: "Photographs",
  originalBytes: "Original bytes per photo",
  derivedBytes: "Proof bytes per photo",
  months: "Retention months",
  downloadBytes: "Download bytes",
  writes: "Storage writes",
  reads: "Storage reads",
  processingMinutes: "Processing minutes",
  inferences: "Inference calls",
  supportMinutes: "Support minutes",
  extraGBMonth: "Extra GB-month",
};
const rateFields = {
  originalGBMonth: "Original storage per GB-month",
  derivedGBMonth: "Proof storage per GB-month",
  downloadGB: "Download per GB",
  writes: "Per storage write",
  reads: "Per storage read",
  processingMinutes: "Per processing minute",
  inferences: "Per inference call",
  supportMinutes: "Per support minute",
  extraGBMonth: "Extra storage per GB-month",
  gatewaySlots: "Per concurrent gateway slot",
};

async function api({
  request,
  db,
  actor,
  parts,
  first,
  all,
  json,
  jsonBody,
  reject,
  notFound,
}) {
  if (request.headers.get("x-studio-context") !== encodeURIComponent(actor))
    reject(403, "Refresh account");
  if (parts.length === 2 && request.method === "GET") {
    return json(
      await all(
        db,
        `SELECT s.id,s.name FROM photo_studios s
      JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject
      WHERE m.subject=? AND m.active=1 ORDER BY s.name,s.id`,
        actor,
      ),
    );
  }
  if (parts.length !== 3 || request.method !== "POST") notFound();
  const studio = parts[2];
  const permitted = () =>
    first(
      db,
      `SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m ON m.studio_id=s.id
   AND m.subject=s.owner_subject WHERE s.id=? AND m.subject=? AND m.active=1`,
      studio,
      actor,
    );
  if (!(await permitted())) notFound();
  const { events, rate } = await jsonBody(request);
  if (!Array.isArray(events) || events.length < 1 || events.length > 20)
    reject(400, "Choose one to twenty events");
  let estimate;
  try {
    estimate = eventEstimate(events, rate, Date.now());
  } catch {
    reject(
      400,
      "Check the dated rate sheet, event times and explicit unit amounts.",
    );
  }
  if (!(await permitted())) notFound();
  return json(estimate);
}
function page(path) {
  const js = path === "/desk/costing/app.js";
  if (!js && path !== "/desk/costing/") return;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Event costing · Shubhavele</title><link rel="stylesheet" href="/desk/style.css">
 <main><header><a href="/desk/">Photographer desk</a><h1>Event costing</h1></header>
 <p>Enter amounts from a dated rate sheet. Use estimated incremental usage after any allocated allowance.</p>
 <p id="status" role="status">Checking access…</p><form hidden><label>Workspace<select id="workspace" required></select></label>
 <fieldset id="rates"><legend>Rate sheet · millionths of the selected currency</legend></fieldset>
 <div id="events"></div><button id="add" type="button">Add event</button><button>Calculate estimate</button></form>
 <section id="output" aria-label="Estimate"></section></main><script src="/desk/costing/app.js"></script></html>`;
  return new Response(
    js
      ? "(" +
          client.toString() +
          ")(" +
          JSON.stringify(eventFields) +
          "," +
          JSON.stringify(rateFields) +
          ")"
      : html,
    {
      headers: {
        "content-type":
          (js ? "text/javascript" : "text/html") + "; charset=utf-8",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy":
          "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
      },
    },
  );
}
export const costingPilot = { api, page };

function client(eventFields, rateFields) {
  const form = document.querySelector("form"),
    rates = document.querySelector("#rates"),
    events = document.querySelector("#events");
  const workspace = document.querySelector("#workspace"),
    output = document.querySelector("#output"),
    status = document.querySelector("#status");
  let actor,
    sequence = 0;
  function append(parent, tag, text) {
    const child = document.createElement(tag);
    child.textContent = text || "";
    parent.append(child);
    return child;
  }
  function input(parent, name, label, type) {
    const field = append(append(parent, "label", label), "input");
    field.name = name;
    field.type = type;
    field.required = true;
    if (type === "number") {
      field.min = "0";
      field.step = "1";
    }
    return field;
  }
  for (const [name, label, type] of [
    ["currency", "Currency code", "text"],
    ["source", "Rate sheet reference", "text"],
    ["overage", "Overage treatment", "text"],
    ["validFrom", "Valid from (UTC)", "datetime-local"],
    ["validUntil", "Valid until (UTC)", "datetime-local"],
  ])
    input(rates, name, label, type);
  for (const [name, label] of Object.entries(rateFields))
    input(rates, name, label, "number");
  const date = (value) => Date.parse(value + "Z");
  const clear = () => {
    sequence++;
    output.replaceChildren();
  };
  function addEvent() {
    if (events.children.length >= 20) return;
    const block = append(events, "fieldset");
    append(block, "legend", "Event");
    for (const [name, label] of Object.entries(eventFields))
      input(
        block,
        name,
        label,
        ["start", "end"].includes(name) ? "datetime-local" : "number",
      );
    const remove = append(block, "button", "Remove event");
    remove.type = "button";
    remove.onclick = () => {
      if (events.children.length > 1) {
        block.remove();
        clear();
      }
    };
    clear();
  }
  function read(block) {
    return Object.fromEntries(
      Array.from(block.querySelectorAll("input"), (field) => [
        field.name,
        field.type === "number"
          ? field.valueAsNumber
          : field.type === "datetime-local"
            ? date(field.value)
            : field.value.trim(),
      ]),
    );
  }
  document.querySelector("#add").onclick = addEvent;
  form.oninput = clear;
  form.onchange = clear;
  form.onsubmit = async (event) => {
    event.preventDefault();
    clear();
    const ticket = sequence,
      values = read(rates),
      micros = Object.fromEntries(
        Object.keys(rateFields).map((name) => [name, values[name]]),
      );
    const payload = {
      events: Array.from(events.children, read),
      rate: { ...values, micros },
    };
    status.textContent = "Calculating…";
    try {
      const response = await fetch(
        "/api/costing/" + encodeURIComponent(workspace.value),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-studio-context": actor,
          },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json();
      if (ticket !== sequence) return;
      if (!response.ok) throw Error(result.error || "Estimate unavailable");
      const currency = (micros) => {
        const amount = BigInt(micros);
        return (
          result.currency +
          " " +
          amount / 1000000n +
          "." +
          String(amount % 1000000n).padStart(6, "0")
        );
      };
      append(output, "h2", "Estimated total " + currency(result.totalMicros));
      const breakdown = append(output, "details");
      append(breakdown, "summary", "Cost breakdown");
      const list = append(breakdown, "ul");
      for (const [name, rate] of Object.entries(result.costs))
        append(list, "li", rateFields[name] + " · " + currency(rate));
      append(
        output,
        "p",
        result.units.gatewaySlots + " simultaneous gateway slots",
      );
      append(
        output,
        "p",
        "Rate sheet " + result.source + " · " + result.overage,
      );
      append(
        output,
        "p",
        "Valid until " + new Date(result.validUntil).toISOString(),
      );
      status.textContent = "Planning estimate only. No spend authorized.";
    } catch (err) {
      if (ticket === sequence) status.textContent = err.message;
    }
  };
  async function open() {
    clear();
    form.hidden = true;
    try {
      const response = await fetch("/api/session");
      if (!response.ok) throw Error("Sign in to open the Studio desk.");
      const session = await response.json();
      actor = encodeURIComponent(session.subject);
      const studios = await fetch("/api/costing", {
        headers: { "x-studio-context": actor },
      });
      if (!studios.ok) throw Error("Studio access required.");
      workspace.replaceChildren(
        ...(await studios.json()).map((s) => new Option(s.name, s.id)),
      );
      if (!workspace.options.length) throw Error("Studio access required.");
      if (!events.children.length) addEvent();
      form.hidden = false;
      status.textContent = "";
    } catch (err) {
      status.textContent = err.message;
    }
  }
  window.onpagehide = () => {
    clear();
    form.hidden = true;
    form.reset();
  };
  window.onpageshow = open;
}
