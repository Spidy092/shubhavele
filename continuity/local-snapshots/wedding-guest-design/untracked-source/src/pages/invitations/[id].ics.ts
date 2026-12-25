import type { APIRoute } from 'astro';
import { templates, type Template } from '../../lib/templates';
import { weddingCalendar } from '../../lib/wedding-calendar';

export function getStaticPaths() {
  return templates.filter(template => template.category === 'wedding')
    .map(template => ({ params: { id: template.id }, props: { template } }));
}

export const GET: APIRoute = ({ props }) => new Response(weddingCalendar(props.template as Template), {
  headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
});
