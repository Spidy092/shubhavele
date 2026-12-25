import { guestbook } from "./service.mjs";

// Select the surface in trusted router code, never from a request parameter.
// null delegates unrelated routes to the host.
export function routeGuestbook(request, db, surface, policy) {
  const path = new URL(request.url).pathname;
  const match =
    surface === "owner"
      ? /^\/api\/invitations\/([\w-]+)\/guestbook$/.exec(path)
      : surface === "guest" && /^\/i\/([\w-]+)\/guestbook$/.exec(path);
  if (!match) return null;
  return guestbook(request, db, { view: surface, id: match[1] }, policy);
}

// readCurrent must consult authoritative delivery state, including expiry.
// Inject #47 from the delivery host so the application bundle needs no access DB.
export function deliveryGate(publicId, readCurrent, controlledAuthority) {
  return async (request, ctx) => {
    if (new URL(request.url).pathname !== "/i/" + publicId + "/guestbook")
      return false;
    const live = await readCurrent(publicId);
    if (
      live?.kind !== "live" ||
      live.publicId !== publicId ||
      live.generation !== ctx.generation ||
      live.revision !== ctx.revision ||
      !(
        live.expiresAt === null ||
        (Number.isSafeInteger(live.expiresAt) && live.expiresAt > Date.now())
      )
    )
      return false;
    if (live.access === "public") return true;
    if (
      live.access !== "controlled" ||
      typeof controlledAuthority !== "function"
    )
      return false;
    const grant = await controlledAuthority(request, publicId, ctx.generation);
    return (
      grant?.publicId === publicId &&
      ["link", "password"].includes(grant.mode) &&
      grant.publicationGeneration === ctx.generation &&
      Number.isSafeInteger(live.accessRevision) &&
      live.accessRevision > 0 &&
      grant.accessRevision === live.accessRevision
    );
  };
}
