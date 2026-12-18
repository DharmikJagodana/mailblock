import { handle } from '@/lib/server/http';
import { templates } from '@/lib/server/store';

export const GET = handle(async () => templates.list());
