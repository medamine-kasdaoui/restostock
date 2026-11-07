export interface OrderBoardApiResponse {
  items?: unknown;
  [key: string]: unknown;
}

export function normalizeOrderBoardResponse<T extends OrderBoardApiResponse>(response: T): T & { items: Array<Record<string, unknown> & { lines: Array<Record<string, unknown> & { options: unknown[] }>; availableActions: unknown[]; payments: unknown[]; incidents: unknown[] }>; toClose: Array<Record<string, unknown> & { lines: Array<Record<string, unknown> & { options: unknown[] }>; availableActions: unknown[]; payments: unknown[]; incidents: unknown[] }> };
export function hasCompletionAction(actions: unknown): boolean;
