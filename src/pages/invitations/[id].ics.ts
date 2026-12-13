import type { APIRoute } from 'astro';
import { templates } from '../../templates/shared/catalogue';
import { buildICS } from '../../templates/shared/ics';

export function getStaticPaths() {
  return templates
    .filter((template) => template.category === 'wedding')
    .map((template) => ({ params: { id: template.id }, props: { template } }));
}

export const GET: APIRoute = ({ props }) => {
  const template = props.template;
  const ics = buildICS({
    id: template.id,
    date: template.date,
    title: template.title,
    venue: template.venue,
    description: template.description,
  });
  return new Response(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
};
