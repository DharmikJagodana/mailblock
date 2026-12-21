import { handle } from '@/lib/server/http';
import { paged } from '@/lib/server/paging';
import { themes } from '@/lib/server/store';

export const GET = handle(async (req: Request) => paged(await themes.list(), req));
