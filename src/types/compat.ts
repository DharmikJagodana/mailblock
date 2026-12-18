import type { ClientId, IssueLevel } from './enums';

export interface CompatIssue {
  feature: string;
  level: IssueLevel;
  clients: ClientId[];
  /** What the reader sees in those clients, and what to do. */
  message: string;
  /** How many times it was found. */
  count: number;
}

export interface CompatReport {
  issues: CompatIssue[];
  /** Issues per client, for a client-by-client view. */
  byClient: Record<ClientId, { name: string; errors: number; warnings: number; infos: number }>;
}
