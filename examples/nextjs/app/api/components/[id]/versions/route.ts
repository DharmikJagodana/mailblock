import { handle } from '@/lib/server/http';
import { components } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => components.versions((await params).id));
