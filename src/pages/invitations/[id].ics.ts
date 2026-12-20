import type { APIRoute } from 'astro';
import { templates } from '../../templates/shared/catalogue';
import { buildICS } from '../../templates/shared/ics';

export function getStaticPaths() {
  return templates
    .filter((template) => template.category === 'wedding' || ('calendar' in template && template.calendar))
    .map((template) => ({ params: { id: template.id }, props: { template } }));
}

export const GET: APIRoute = ({ props }) => {
  const template = props.template;
  const ics = buildICS({
    id: template.id,
    date: template.date,
    endDate: template.endDate,
    category: template.category,
    appendWedding: template.category === 'wedding',
    title: template.title,
    venue: template.venue,
    city: template.category === 'new-year' ? template.city : undefined,
    description: template.description,
  });
  return new Response(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
  });
};
