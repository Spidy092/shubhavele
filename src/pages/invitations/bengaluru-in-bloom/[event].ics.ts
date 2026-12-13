import type { APIRoute } from 'astro';
import { buildICS, type CalendarEvent } from '../../../templates/shared/ics';
import { templates } from '../../../templates/shared/catalogue';
import type { BloomTemplate } from '../../../templates/bengaluru-in-bloom/parse';

export function getStaticPaths() {
  const template = templates.find(item => item.id === 'bengaluru-in-bloom') as BloomTemplate;
  return template.events.map(event => ({
    params: { event: event.id },
    props: {
      id: `${template.id}-${event.id}`,
      date: event.startsAt,
      title: `${template.title} · ${event.label}`,
      venue: event.venue,
      description: event.description ?? '',
      appendWedding: false,
    },
  }));
}

export const GET: APIRoute = ({ props }) => new Response(buildICS(props as CalendarEvent), {
  headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
});
