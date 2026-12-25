import type { APIRoute } from 'astro';
import { templates, weddingEvents } from '../lib/templates';

export const GET: APIRoute = () => Response.json(Object.fromEntries(
  templates.filter(template => template.category === 'wedding')
    .map(template => [template.id, weddingEvents(template).map(event => event.id)]),
));
