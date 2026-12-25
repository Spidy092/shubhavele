export function wireWeddingRsvp(root: HTMLElement, celebrate: () => void) {
  const form = root.querySelector<HTMLFormElement>('[data-rsvp]');
  const attending = form?.querySelector<HTMLElement>('[data-attending]');
  const status = form?.querySelector<HTMLElement>('[data-rsvp-status]');
  const submit = form?.querySelector<HTMLButtonElement>('button[type=submit]');
  const invitation = form?.dataset.rsvpId;
  if (!form || !attending || !status || !submit || !invitation) return;
  const choices = [...form.querySelectorAll<HTMLInputElement>('[name=events]')];
  const key = `shubhavele-rsvp:${invitation}`;
  let responseId: string = crypto.randomUUID?.() ?? "";
  try {
    responseId = localStorage.getItem(key) || responseId;
    if (responseId) localStorage.setItem(key, responseId);
  } catch {
    // A private browser can keep the id alive for retries on this page.
  }
  form.hidden = false;
  form.addEventListener('change', () => {
    attending.hidden = new FormData(form).get('attendance') !== 'yes';
    status.textContent = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!responseId) {
      status.textContent = "Use the secure preview link to send your reply.";
      return;
    }
    const values = new FormData(form);
    const attendingWedding = values.get('attendance') === 'yes';
    const events = attendingWedding ? values.getAll('events') : [];
    if (attendingWedding && choices.length && !events.length) {
      status.textContent = 'Choose at least one event you’ll attend.';
      choices[0].focus();
      return;
    }
    submit.disabled = true;
    status.textContent = 'Sending your reply…';
    try {
      const response = await fetch('/api/rsvp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invitation, responseId, attending: attendingWedding, events,
          guests: attendingWedding ? Number(values.get('guests')) : 0,
          wish: String(values.get('wish') ?? '').trim(),
        }),
      });
      if (!response.ok) throw new Error('Save failed');
      status.textContent = attendingWedding ? 'RSVP saved. We’ll see you at the wedding!' : 'RSVP saved. Thank you for letting us know.';
      submit.textContent = 'Update RSVP';
      if (attendingWedding) celebrate();
    } catch {
      status.textContent = 'Your reply couldn’t be saved. Please try again.';
    } finally {
      submit.disabled = false;
    }
  });
}
