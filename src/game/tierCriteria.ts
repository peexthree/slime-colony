// Трехъярусная проверка баланса LUMIVORE (аналог 3-tier simulation у OpenGame):
// один и тот же забег прогоняется тремя зондами разного мастерства, и баланс
// считается годным, только если ярусы расходятся предсказуемо:
//   reference - кайт-ИИ с приоритетной прокачкой ветки: доходит до вехи прогресса;
//   weak      - случайное блуждание и случайные карточки: буксует, но не бесполезен;
//   idle      - стоит на месте: не выигрывает и умирает чисто.
// Все пороги относительные (сравнения ярусов между собой), а не абсолютные цифры
// винрейта: кривая масштабов сдвигается при ребалансе, а инвариант «сила с навыком
// растет» должен держаться всегда. Абсолютный только минимум прогресса reference:
// без опыта и без убийства хотя бы одного врага зонд не считается валидным.
import type { HeadlessAggregate, PlayerSkill } from './headlessHarness';

export interface TierInput {
  reference: HeadlessAggregate;
  weak: HeadlessAggregate;
  idle: HeadlessAggregate;
  /** Длина окна прогона в секундах игрового времени */
  windowSec: number;
}

export interface TierCheck {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface TierRatios {
  weakSurvivalVsRef: number;
  idleSurvivalVsRef: number;
  weakKillsVsRef: number;
  idleKillsVsRef: number;
}

export interface TierReport {
  pass: boolean;
  checks: TierCheck[];
  ratios: TierRatios;
}

export const TIER_SKILLS: PlayerSkill[] = ['reference', 'weak', 'idle'];

function ratio(num: number, den: number): number {
  return den > 0 ? num / den : num > 0 ? Infinity : 0;
}

function fmt(v: number): string {
  return Number.isFinite(v) ? v.toFixed(2) : 'inf';
}

/** Оценить тройку агрегатов по ярусам. Чистая функция без симуляции - покрыта юнит-тестами. */
export function evaluateSkillTiers(input: TierInput): TierReport {
  const { reference: r, weak: w, idle: i, windowSec } = input;
  const ratios: TierRatios = {
    weakSurvivalVsRef: ratio(w.medianSurvivalSec, r.medianSurvivalSec),
    idleSurvivalVsRef: ratio(i.medianSurvivalSec, r.medianSurvivalSec),
    weakKillsVsRef: ratio(w.meanKills, r.meanKills),
    idleKillsVsRef: ratio(i.meanKills, r.meanKills),
  };

  // Веха на коротком окне (2 мин) - вторая шкала физически недостижима по biomassGoal,
  // поэтому засчитываем и выживание до конца окна - зонд доказал прогресс убийствами и временем.
  const reachedMilestone = r.maxScale >= 2 || (windowSec > 0 && r.medianSurvivalSec >= 0.95 * windowSec);
  const checks: TierCheck[] = [
    {
      id: 'reference_progress',
      label: 'reference достигает вехи прогресса (шкала >= 2 либо конец окна, и есть убийства)',
      pass: reachedMilestone && r.meanKills > 0,
      detail: `maxScale=${r.maxScale}, median=${fmt(r.medianSurvivalSec)}s/окно ${fmt(windowSec)}s, meanKills=${fmt(r.meanKills)}`,
    },
    {
      id: 'reference_beats_idle_time',
      label: 'reference живет заметно дольше idle (медиана x1.5)',
      pass: r.medianSurvivalSec > i.medianSurvivalSec * 1.5,
      detail: `median ref=${fmt(r.medianSurvivalSec)}s idle=${fmt(i.medianSurvivalSec)}s`,
    },
    {
      id: 'idle_never_wins',
      label: 'idle не выигрывает ни разу',
      pass: i.winrate === 0,
      detail: `idle winrate=${fmt(i.winrate)}`,
    },
    {
      id: 'idle_dies_cleanly',
      label: 'idle умирает в большинстве прогонов (deathRate >= 0.8 при окне от 60 с)',
      // При коротких окнах (< 60 с) враг может не дойти до стоящей особи - требование мягче:
      // смерть не обязательна, но выигрыша тоже быть не должно (покрыто idle_never_wins).
      pass: windowSec < 60 ? true : i.deathRate >= 0.8,
      detail: `idle deathRate=${fmt(i.deathRate)} при окне ${fmt(windowSec)}s`,
    },
    {
      id: 'weak_struggles',
      label: 'weak буксует относительно reference (медиана строго меньше, винрейт не выше)',
      pass: w.medianSurvivalSec < r.medianSurvivalSec && w.winrate <= r.winrate,
      detail: `median weak=${fmt(w.medianSurvivalSec)}s ref=${fmt(r.medianSurvivalSec)}s, winrate weak=${fmt(w.winrate)} ref=${fmt(r.winrate)}`,
    },
    {
      id: 'weak_not_useless',
      label: 'weak убивает больше, чем idle (частичный прогресс реален)',
      pass: w.meanKills > i.meanKills && w.meanKills > 0,
      detail: `meanKills weak=${fmt(w.meanKills)} idle=${fmt(i.meanKills)}`,
    },
    {
      id: 'idle_kills_low',
      label: 'idle добывает не больше 30% убийств reference',
      pass: ratios.idleKillsVsRef <= 0.3,
      detail: `idle/ref kills=${fmt(ratios.idleKillsVsRef)}`,
    },
  ];

  return { pass: checks.every((c) => c.pass), checks, ratios };
}
