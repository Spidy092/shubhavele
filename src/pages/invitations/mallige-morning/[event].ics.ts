import type { APIRoute } from 'astro';
import { templates } from '../../../templates/shared/catalogue';
import { malligeEvents, type Template } from '../../../templates/shared/details';
import { buildICS } from '../../../templates/shared/ics';
type Event = ReturnType<typeof malligeEvents>[number];
export function getStaticPaths() {
  const template = templates.find(item => item.id === 'mallige-morning');
  if (!template) return [];
  return malligeEvents(template).map(event => ({params:{event:event.id},props:{event,template}}));
}
export const GET: APIRoute = ({props}) => {
  const {event,template} = props as {event:Event;template:Template};
  return new Response(buildICS({id:`${template.id}-${event.id}`,date:event.date,title:`${template.title} · ${event.label}`,description:event.dressCode ? `Dress code: ${event.dressCode}` : '',venue:event.venue,appendWedding:false}),{headers:{'Content-Type':'text/calendar; charset=utf-8'}});
};
