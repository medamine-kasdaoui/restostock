import type { FinanceFlow } from './finance';

const DAY = 86_400_000;
const HORIZON = 7;
const MIN_DAYS = 35;
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY;
const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

export type BalancePoint = { date: string; balance: number };
export type Projection = BalancePoint & { lower: number; upper: number };

// Ridge regression on trend and weekday. Standardize time to weeks and
// regularize slopes and weekday effects, but not the intercept.
function fit(values: number[], firstDay: number) {
  const features = (index: number) => [
    1, (index - values.length) / 7,
    ...Array.from({ length: 7 }, (_, k) => Number((firstDay + index) % 7 === k)),
  ];
  const n = 9;
  const matrix = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => Number(i === j && i > 0) * 2));
  values.forEach((value, i) => {
    const x = features(i);
    for (let a = 0; a < n; a++) {
      matrix[a][n] += x[a] * value;
      for (let b = 0; b < n; b++) matrix[a][b] += x[a] * x[b];
    }
  });
  // The ridge penalty makes the normal matrix positive definite.
  for (let k = 0; k < n; k++) {
    const pivot = matrix[k][k];
    for (let j = k; j <= n; j++) matrix[k][j] /= pivot;
    for (let i = 0; i < n; i++) {
      if (i === k) continue;
      const factor = matrix[i][k];
      for (let j = k; j <= n; j++) matrix[i][j] -= factor * matrix[k][j];
    }
  }
  return (index: number) => features(index).reduce((sum, v, i) => sum + v * matrix[i][n], 0);
}

export function cashForecast(flows: FinanceFlow[], cash: number, asOf: string, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year:'numeric',month:'2-digit',day:'2-digit' });
  const localDay = (date: string) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(date)).map(p => [p.type,p.value]));
    return dayNumber([parts.year,parts.month,parts.day].join('-'));
  };
  const today = localDay(asOf);
  const daily = new Map<number, number>();
  for (const flow of flows) {
    if (flow.method !== 'CASH' || flow.date > asOf) continue;
    const day = localDay(flow.date);
    daily.set(day, (daily.get(day) ?? 0) + flow.amount);
  }
  const start = Math.max(today - 84, Math.min(today, ...daily.keys()));
  const values = Array.from({ length: today - start }, (_, i) => daily.get(start + i) ?? 0);
  const history: BalancePoint[] = [];
  let balance = cash;
  for (let day = today; day >= Math.max(start, today - 13); day--) {
    history.unshift({ date: isoDay(day), balance });
    balance -= daily.get(day) ?? 0;
  }
  const future: Projection[] = [];
  const activeDays = [...daily.keys()].filter(day => day >= start && day < today).length;
  const result = { history, future, days: values.length, activeDays, asOf, cash };
  if (values.length < MIN_DAYS || activeDays < 8 ||
      ![...daily.keys()].some(d => d >= today - 14 && d < today)) return result;

  // Replay earlier forecasts without using later observations. At each origin
  // skip the incomplete current day just as we do for the live projection.
  const errors = Array.from({length:HORIZON}, () => [] as number[]);
  for (let origin = 14; origin + HORIZON < values.length; origin++) {
    const estimate = fit(values.slice(0, origin), start);
    let error = 0;
    for (let h = 1; h <= HORIZON; h++) {
      error += values[origin+h] - estimate(origin+h);
      errors[h-1].push(Math.abs(error));
    }
  }
  const estimate = fit(values, start);
  let projected = cash;
  for (let h = 1; h <= HORIZON; h++) {
    projected += Math.round(estimate(values.length + h));
    const sample = errors[h-1].sort((a,b) => a-b);
    const width = Math.ceil(sample[Math.ceil(sample.length * 0.8)-1]);
    future.push({ date: isoDay(today+h), balance: projected, lower: projected-width, upper: projected+width });
  }
  return result;
}
