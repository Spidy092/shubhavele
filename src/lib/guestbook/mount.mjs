import { mountGuestbook } from "./panel.mjs";

export function mountInvitationGuestbook(root, options) {
  const { view, id, locale, reviewed, subscribe, account, invitation } =
    options;
  const owner = view === "owner";
  if (
    (!owner && view !== "guest") ||
    typeof id !== "string" ||
    !/^[\w-]+$/.test(id) ||
    (owner && !account) ||
    typeof subscribe !== "function"
  )
    throw new TypeError("Missing guestbook context");
  return mountGuestbook(root, {
    endpoint: (owner ? "/api/invitations/" : "/i/") + id + "/guestbook",
    locale,
    reviewed,
    subscribe,
    ...(owner ? { account, invitation } : {}),
  });
}
