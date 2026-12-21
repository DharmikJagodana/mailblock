import { handle } from '@/lib/server/http';
import { themes } from '@/lib/server/store';

export const GET = handle(async () => themes.list());
