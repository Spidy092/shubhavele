import type { APIRoute } from 'astro';
import { templates, weddingEvents } from '../../../lib/templates';
import { weddingCalendar } from '../../../lib/wedding-calendar';

export function getStaticPaths() {
  return templates.filter(template => template.category === 'wedding').flatMap(template =>
    weddingEvents(template).map(event => ({
      params: { id: template.id, event: event.id },
      props: { event, title: template.title, invitation: template.id },
    })),
  );
}

export const GET: APIRoute = ({ props }) => {
  const { event, title, invitation } = props;
  return new Response(weddingCalendar({
    id: `${invitation}-${event.id}`, title, date: event.date, venue: event.venue,
    eventLabel: event.label, description: [event.note, event.dress && `Dress code: ${event.dress}`].filter(Boolean).join('\n'),
  }), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
};
