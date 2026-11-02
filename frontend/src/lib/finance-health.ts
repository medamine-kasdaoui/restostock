/** Reponse de GET /api/finance/health (montants en unites mineures). */
export type HealthFactorId = 'runway' | 'margin' | 'receivables' | 'payables' | 'trend' | 'losses';
export type HealthFactor = { id: HealthFactorId; label: string; weight: number; score: number | null; value: string; advice: string };
export type HealthSeverity = 'high' | 'medium' | 'low';
export type HealthAnomaly = { id: string; type: string; severity: HealthSeverity; title: string; detail: string; amount: number; date: string; reference?: string };
export type HealthGrade = 'EXCELLENT' | 'GOOD' | 'FRAGILE' | 'CRITICAL';
export type FinanceHealth = {
  score: number | null;
  grade: HealthGrade | null;
  coverage: number;
  factors: HealthFactor[];
  anomalies: HealthAnomaly[];
  /** Jeu fictif de demonstration (?exemple=1). */
  example: boolean;
  generatedAt: string;
  currency: string;
  decimals: number;
  timezone: string;
  organizationName: string;
};
export type HealthExplanation = { answer: string; mode: 'ai' | 'deterministic'; model?: string; errorCode?: string };
