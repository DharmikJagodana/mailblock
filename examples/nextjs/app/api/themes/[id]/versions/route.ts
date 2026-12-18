import { handle } from '@/lib/server/http';
import { themes } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => themes.versions((await params).id));
