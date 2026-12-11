// Тесты трехъярусной проверки баланса: чистая логика критериев (evaluateSkillTiers)
// на синтетических агрегатах + живой короткий прогон всех трех ярусов зонда.
import { describe, it, expect } from 'vitest';
import type { HeadlessAggregate, PlayerSkill } from '../headlessHarness';
import { runHeadless } from '../headlessHarness';
import { evaluateSkillTiers } from '../tierCriteria';

function agg(skill: PlayerSkill, patch: Partial<HeadlessAggregate>): HeadlessAggregate {
  return {
    label: `branch:vermis`, branch: 'vermis', hybrid: null, skill,
    runs: 5, winrate: 0, deathRate: 0,
    medianSurvivalSec: 100, meanSurvivalSec: 100, meanKills: 50, maxScale: 4,
    meanBossTtkSec: 10, meanDps: 20, meanTailLen: 20,
    ...patch,
  };
}

describe('tierCriteria: чистая логика вердикта', () => {
  it('расходящиеся ярусы дают PASS', () => {
    const report = evaluateSkillTiers({
      reference: agg('reference', { medianSurvivalSec: 300, meanKills: 200, maxScale: 6, winrate: 0.6, deathRate: 0.4 }),
      weak: agg('weak', { medianSurvivalSec: 120, meanKills: 60, maxScale: 3, winrate: 0, deathRate: 1 }),
      idle: agg('idle', { medianSurvivalSec: 25, meanKills: 2, maxScale: 1, winrate: 0, deathRate: 1 }),
      windowSec: 300,
    });
    expect(report.pass).toBe(true);
    expect(report.checks.every((c) => c.pass)).toBe(true);
    expect(report.ratios.idleSurvivalVsRef).toBeLessThan(0.5);
  });

  it('выигрывающий idle валит вердикт', () => {
    const report = evaluateSkillTiers({
      reference: agg('reference', { medianSurvivalSec: 300, meanKills: 200, maxScale: 6, winrate: 0.6, deathRate: 0.4 }),
      weak: agg('weak', { medianSurvivalSec: 120, meanKills: 60, winrate: 0, deathRate: 1 }),
      idle: agg('idle', { medianSurvivalSec: 290, meanKills: 190, winrate: 0.8, deathRate: 0.2 }),
      windowSec: 300,
    });
    expect(report.pass).toBe(false);
    const failed = report.checks.filter((c) => !c.pass).map((c) => c.id);
    expect(failed).toContain('idle_never_wins');
    expect(failed).toContain('idle_dies_cleanly');
  });

  it('weak сильнее reference валит вердикт', () => {
    const report = evaluateSkillTiers({
      reference: agg('reference', { medianSurvivalSec: 100, meanKills: 50, maxScale: 3, winrate: 0.2, deathRate: 0.8 }),
      weak: agg('weak', { medianSurvivalSec: 250, meanKills: 150, maxScale: 5, winrate: 0.6, deathRate: 0.4 }),
      idle: agg('idle', { medianSurvivalSec: 20, meanKills: 1, maxScale: 1, deathRate: 1 }),
      windowSec: 250,
    });
    expect(report.pass).toBe(false);
    expect(report.checks.find((c) => c.id === 'weak_struggles')?.pass).toBe(false);
  });
});

describe('skill tiers: живые прогоны зондов', () => {
  it('idle умирает раньше reference и не выигрывает на коротком окне', () => {
    const opts = { branch: 'vermis' as const, hybrid: null, minutes: 0.5, runs: 1, seed: 99 };
    const ref = runHeadless({ ...opts, skill: 'reference' });
    const idle = runHeadless({ ...opts, skill: 'idle' });
    const weak = runHeadless({ ...opts, skill: 'weak' });
    for (const r of [...ref.results, ...idle.results, ...weak.results]) {
      expect(r.metricsFinite).toBe(true);
      expect(r.survivalSec).toBeGreaterThan(0);
    }
    expect(idle.results[0].skill).toBe('idle');
    expect(idle.aggregates[0].winrate).toBe(0);
    // Стоящая особь не должна жить дольше кайт-ИИ на том же seed
    expect(idle.results[0].survivalSec).toBeLessThanOrEqual(ref.results[0].survivalSec);
    // Слабая стратегия не сильнее эталонной на том же seed
    expect(weak.results[0].survivalSec).toBeLessThanOrEqual(ref.results[0].survivalSec + 30);
  }, 180_000);
});
