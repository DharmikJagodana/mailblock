import { handle } from '@/lib/server/http';
import { paged } from '@/lib/server/paging';
import { components } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };
export const GET = handle(async (req: Request, { params }: Ctx) => paged(await components.versions((await params).id), req));
