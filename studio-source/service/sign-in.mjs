// The browser calls the shared auth routes on this origin. This Worker never handles credentials.
export function signInPage(request, path, enabled, sections = {}) {
  if (!enabled || request.method !== "GET") return null;
  const script = path === "/desk/sign-in/client.js";
  const home = path === "/desk/home/";
  if (!script && !home && path !== "/desk/sign-in/") return null;
  const navigation = [
    ["/desk/", "Gallery delivery and photo selection", true],
    ["/desk/operations/", "Enquiries, bookings and staff", sections.operations],
    [
      "/desk/directory/",
      "Studio profile, clients and projects",
      sections.directory,
    ],
    ["/desk/events/", "Event QR and guest photo delivery", sections.events],
    ["/desk/costing/", "Event costing", sections.costing],
  ]
    .filter(([, , shown]) => shown)
    .map(([href, title]) => `<li><a href="${href}">${title}</a></li>`)
    .join("");
  const title = home ? "Studio dashboard" : "Studio sign-in";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"></head>
  <body><main><header><small>SHUBHAVELE · PHOTOGRAPHY STUDIO</small><h1>${title}</h1></header>
  <section><p role="status" id="notice" aria-live="polite">Checking shared account access…</p>
  <div id="account" hidden>
  <div id="workspaces" hidden><h2>Your Studio workspaces</h2><ul id="workspace-names"></ul>
  <nav aria-label="Studio modules"><ul>${navigation}</ul></nav></div>
  <a id="desk" href="/desk/" hidden>Open photographer desk</a>
  <a id="overview" href="/desk/home/" hidden>Open Studio dashboard</a>
  ${sections.operations ? '<a id="apply" href="/desk/operations/" hidden>Request Studio access</a>' : ""}
  <a id="operator" href="/activate/team/" hidden>Manage Studio activation</a><button id="logout">Sign out</button></div>
  <form id="password" hidden><label>Email<input type="email" name="email" autocomplete="username" required></label>
  <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
  <button>Sign in</button></form>
  <button id="google" hidden>Continue with Google</button>
  <p><a href="/app/">Shared account setup, email verification and password recovery</a></p>
  <button id="retry">Check Studio access</button>
  <noscript><p>Enable JavaScript to sign in, or visit the shared Shubhavele account page.</p></noscript>
  </section></main><script src="/desk/sign-in/client.js" defer></script></body></html>`;
  return new Response(script ? "(" + client.toString() + ")()" : html, {
    headers: {
      "content-type":
        (script ? "text/javascript" : "text/html") + "; charset=utf-8",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
      "content-security-policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    },
  });
}

function client() {
  const $ = (id) => document.getElementById(id);
  const home = location.pathname === "/desk/home/";
  const form = $("password"),
    google = $("google"),
    account = $("account");
  const notice = (text) => {
    $("notice").textContent = text;
  };
  let epoch = 0,
    busy = false;
  const fetchJson = async (path, body) => {
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      throw Object.assign(Error("Request failed"), { status: response.status });
    return response.json();
  };
  const hide = () => {
    $("workspaces").hidden = $("overview").hidden = true;
    if ($("apply")) $("apply").hidden = true;
    $("workspace-names").replaceChildren();
    account.hidden =
      form.hidden =
      google.hidden =
      $("desk").hidden =
      $("operator").hidden =
        true;
    form.reset();
  };
  async function refresh(ticket) {
    hide();
    const session = await fetchJson("/api/session").catch((error) => {
      if (error.status === 401) return null;
      throw error;
    });
    if (ticket !== epoch) return;
    if (session) {
      account.hidden = false;
      $("desk").hidden = !session.studios.length || home;
      $("overview").hidden = !session.studios.length || home;
      if (home && session.studios.length) {
        $("workspaces").hidden = false;
        for (const studio of session.studios) {
          const li = document.createElement("li");
          li.textContent = studio.name;
          $("workspace-names").append(li);
        }
      }
      $("operator").hidden = session.teamAdmin !== true;
      if ($("apply"))
        $("apply").hidden =
          !!session.studios.length || session.teamAdmin === true;
      notice(
        session.studios.length || session.teamAdmin
          ? "Your verified account is ready."
          : "Your account has no active Studio workspace. Open your team-issued activation link or contact the Shubhavele team.",
      );
      return;
    }
    if (home) {
      notice("Sign in to check your Studio workspace access.");
      const link = document.createElement("a");
      link.href = "/desk/sign-in/";
      link.textContent = " Open Studio sign-in";
      $("notice").append(link);
      return;
    }
    const available = await fetchJson("/api/auth/capabilities");
    if (ticket !== epoch) return;
    form.hidden = available.password !== true;
    google.hidden = available.google !== true;
    notice(
      form.hidden && google.hidden
        ? "Sign-in is unavailable on this origin. Ask the Shubhavele team for the approved TEST link."
        : "Use the verified Shubhavele account the team approved for Studio access.",
    );
  }
  function run(action, fallback) {
    if (busy) return;
    const ticket = ++epoch;
    busy = true;
    for (const control of document.querySelectorAll("button,input"))
      control.disabled = true;
    notice("Checking access…");
    (async () => {
      try {
        await action(ticket);
      } catch {
        if (ticket === epoch) notice(fallback);
      } finally {
        if (ticket === epoch) {
          busy = false;
          for (const control of document.querySelectorAll("button,input"))
            control.disabled = false;
        }
      }
    })();
  }
  $("retry").onclick = () =>
    run(
      refresh,
      "Could not check access. Check your connection and try again.",
    );
  form.onsubmit = (event) => {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(form));
    run(async (ticket) => {
      try {
        await fetchJson("/api/auth/sign-in/email", {
          email,
          password,
          callbackURL: "/app/",
        });
      } finally {
        form.elements.password.value = "";
      }
      await refresh(ticket);
    }, "Sign-in failed. Check your email and password, or use shared account recovery.");
  };
  google.onclick = () =>
    run(async (ticket) => {
      const { url } = await fetchJson("/api/auth/sign-in/social", {
        provider: "google",
        callbackURL: "/app/",
      });
      if (ticket !== epoch) return;
      const destination = new URL(url);
      if (
        destination.origin !== "https://accounts.google.com" ||
        destination.username ||
        destination.password
      )
        throw Error("Unexpected provider");
      location.assign(destination.href);
    }, "Google sign-in could not start. Use the shared account page or try again.");
  $("logout").onclick = () =>
    run(async (ticket) => {
      hide();
      await fetchJson("/api/auth/sign-out", {});
      if (home && ticket === epoch) {
        location.replace("/desk/sign-in/");
        return;
      }
      await refresh(ticket);
    }, "Sign-out could not be confirmed. Check your connection and refresh before leaving this device.");
  document.addEventListener("visibilitychange", () => {
    if (!home) return;
    if (document.hidden) {
      epoch++;
      busy = false;
      hide();
      notice("Access will be checked when you return.");
    } else window.dispatchEvent(new Event("pageshow"));
  });
  window.addEventListener("pagehide", () => {
    epoch++;
    busy = false;
    hide();
  });
  window.addEventListener("pageshow", () => {
    busy = false;
    for (const control of document.querySelectorAll("button,input"))
      control.disabled = false;
    $("retry").click();
  });
}
