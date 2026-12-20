export function sanitizeGuestName(raw: string | null): string {
  if (!raw) return 'Guest';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || !/^[\p{L}\p{M}\s'-]+$/u.test(cleaned)) return 'Guest';
  const bounded = cleaned.slice(0, 60).trim();
  return bounded || 'Guest';
}

// Share only the original demo. Guest parameters, local edits and scene hashes stay private.
export async function shareDemo() {
  const url = window.location.origin + window.location.pathname;
  try {
    if (navigator.share) await navigator.share({ title: document.title, url });
    else {
      await navigator.clipboard.writeText(url);
      return 'copied';
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    return url;
  }
}
