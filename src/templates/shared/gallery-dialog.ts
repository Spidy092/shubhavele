// Small native-modal controller for existing catalogue sample photo galleries.
// Explicit controls preserve each sample's design and navigation. This does
// not fetch media, change captions or move content into the modal.
export function bindGalleryDialog(
  dialog: HTMLDialogElement | null,
  closeButton: HTMLButtonElement | null,
  additionalActions: (HTMLButtonElement | null)[] = [],
) {
  let trigger: HTMLElement | null = null;
  let previousOverflow: string | null = null;

  const restore = () => {
    if (!dialog) return;
    dialog.hidden = true;
    if (previousOverflow !== null) {
      document.documentElement.style.overflow = previousOverflow;
      previousOverflow = null;
    }
    trigger?.focus({ preventScroll: true });
    trigger = null;
  };

  const open = (source: HTMLElement) => {
    if (!dialog || dialog.open || !closeButton || !dialog.contains(closeButton) ||
        typeof dialog.showModal !== 'function') return false;
    trigger = source;
    dialog.hidden = false;
    try {
      // Native top-layer modal behavior makes background controls inert.
      dialog.showModal();
      previousOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      closeButton.focus({ preventScroll: true });
      return true;
    } catch {
      restore();
      return false;
    }
  };

  const close = () => {
    if (!dialog?.open) return;
    dialog.close();
    restore();
  };

  closeButton?.addEventListener('click', close);
  dialog?.addEventListener('click', event => {
    if (event.target === dialog) close();
  });
  dialog?.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog?.addEventListener('close', () => {
    // An older asynchronous close event must not affect a reopened dialog.
    if (!dialog.open) restore();
  });
  dialog?.addEventListener('keydown', event => {
    if (!dialog.open || event.key !== 'Tab') return;
    const actions = [closeButton, ...additionalActions].filter(
      (button): button is HTMLButtonElement => Boolean(button && dialog.contains(button) &&
        !button.disabled && !button.hidden && button.getClientRects().length),
    );
    if (!actions.length) return;
    const active = actions.indexOf(document.activeElement as HTMLButtonElement);
    if ((event.shiftKey && active <= 0) ||
        (!event.shiftKey && (active < 0 || active === actions.length - 1))) {
      event.preventDefault();
      (event.shiftKey ? actions[actions.length - 1] : actions[0]).focus({ preventScroll: true });
    }
  });
  return { open, close };
}
