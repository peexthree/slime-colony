// HUD: чип генома, ДНК-панель, шкала бытия, кулдауны оружий, резонанс,
// HP/XP/таймер/волна/убийства, босс-бар, статус-пилюли и фаза сцены.
import { t, getLocale } from '../i18n';
import { dnaName, hybridName, scaleName, scaleSub, trNode } from '../i18n/gameData';
import {
  CYSTS, DASH, DNA_LEVELS, DnaBranch, HYBRIDS, MANDIBLES, MAX_EQUIPPED_WEAPONS,
  NOVA, RING, CALL, SCALES, SPIKES, WEAPON_BRANCH, WEAPON_MAX_LVL, WEAPON_UNLOCK_LEVEL,
  type WeaponId,
} from '../engine/types';
import { FOREIGN_BRANCH_PENALTY, equippedWeaponCount } from '../game/progression';
import { effAtkSpd, dnaLvl, maxTail, RESONANCE_WINDOW } from '../game/state';
import { NODE_NAMES, NODE_POS_EFFECTS, NODE_NEG_EFFECTS } from '../game/nodes';
import { biomeFxChipInfo, biomeTideVignette, FX_ICO, FX_LABEL_KEY } from '../game/biomeFx';
import type { BiomeFxKind } from '../engine/types';
import type { RunState } from '../game/state';
import type { Ctx } from '../game/context';

/** Формат времени MM:SS */
export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------- Рамка сцены: биом-палитра каждой из 15 локаций (синхронно с SCALE_FORM) ----------

const STAGE_BIOMES: { bg: string; rgb: string }[] = [
  { bg: '#03141c', rgb: '102, 252, 241' },   // 1 капля
  { bg: '#0c1c05', rgb: '154, 230, 110' },   // 2 агара
  { bg: '#051c12', rgb: '87, 230, 169' },    // 3 тракт
  { bg: '#04161c', rgb: '56, 189, 248' },    // 4 лимфа
  { bg: '#040f24', rgb: '77, 141, 255' },    // 5 океан
  { bg: '#14161a', rgb: '226, 232, 240' },   // 6 кость
  { bg: '#0d0620', rgb: '139, 92, 246' },    // 7 синапсы
  { bg: '#1a1303', rgb: '251, 191, 36' },    // 8 выдох
  { bg: '#031a10', rgb: '52, 211, 153' },    // 9 тайги
  { bg: '#1c0d04', rgb: '249, 115, 22' },    // 10 ржавые дюны
  { bg: '#1c0b03', rgb: '255, 138, 61' },    // 11 разлом
  { bg: '#061722', rgb: '125, 211, 252' },   // 12 полярный щит
  { bg: '#052026', rgb: '165, 243, 252' },   // 13 небесный планктон
  { bg: '#1b0620', rgb: '240, 171, 252' },   // 14 ионосфера
  { bg: '#130424', rgb: '168, 85, 247' },    // 15 фрактал
];

/** Перекрасить рамку сцены в биом текущей шкалы */
export function updateStageBiome(ctx: Ctx, scId: number): void {
  const theme = STAGE_BIOMES[Math.max(0, Math.min(SCALES.length - 1, scId - 1))];
  const stage = ctx.dom.stage;
  stage.style.background = theme.bg;
  stage.style.borderColor = `rgba(${theme.rgb}, 0.35)`;
  stage.style.boxShadow = `0 0 60px rgba(${theme.rgb}, 0.12), inset 0 0 80px rgba(0, 0, 0, 0.6)`;
}

// ---------- Чип генома, ДНК-панель, шкала бытия ----------

/** Чип генома в HUD: активный гибрид сильнее, иначе лидер по ДНК-уровням */
export function updateBranchChip(ctx: Ctx): void {
  const branchChipEl = ctx.dom.branchChipEl;
  const hy = HYBRIDS.find((h) => h.id === ctx.mainGenome);
  if (hy) {
    const hybridSlug = hy.id.replace(/_/g, '-');
    branchChipEl.innerHTML = `<svg class="chip-ico" viewBox="0 0 48 48" aria-hidden="true"><use href="#ico-hybrid-${hybridSlug}"/></svg> ${hybridName(hy.id)}`;
    branchChipEl.dataset.branch = 'hybrid';
    return;
  }
  const b = ctx.mainGenome;
  branchChipEl.innerHTML = b === 'neutral'
    ? t('hud_specimen')
    : `<svg class="chip-ico" viewBox="0 0 32 32" aria-hidden="true"><use href="#ico-${b}"/></svg> ${dnaName(b as DnaBranch)}`;
  branchChipEl.dataset.branch = b;
}

/** ДНК-панель: прогресс каждого генома к следующему уровню */
export function updateDnaHud(ctx: Ctx): void {
  for (const b of ['vermis', 'chimera', 'mycelium', 'symbiont'] as DnaBranch[]) {
    const row = document.getElementById(`dna-${b}`);
    if (!row) continue;
    const fill = row.querySelector('.dna-fill') as HTMLElement;
    const lvlEl = row.querySelector('.dna-lvl') as HTMLElement;
    const lvl = dnaLvl(ctx, b);
    const th = DNA_LEVELS;
    const cur = ctx.dnaXp[b];
    const prev = lvl === 0 ? 0 : th[lvl - 1];
    const next = lvl >= 3 ? th[2] : th[lvl];
    const frac = lvl >= 3 ? 1 : Math.max(0, Math.min(1, (cur - prev) / Math.max(1, next - prev)));
    fill.style.width = `${(frac * 100).toFixed(1)}%`;
    lvlEl.textContent = lvl >= 3 ? '3+★' : String(lvl);
    row.dataset.max = lvl >= 3 ? '1' : '0';
  }
}

/** Шкала бытия: имя масштаба и заполнение биомассы до Титана */
export function updateScaleHud(ctx: Ctx): void {
  const sc = SCALES[ctx.scaleIdx];
  ctx.dom.scaleChipEl.textContent = `${t('hud_scale')} ${sc.id} — ${scaleName(sc.id)}`;
  ctx.dom.scaleChipEl.title = scaleSub(sc.id);
  const goal = sc.biomassGoal;
  const frac = Math.min(1, ctx.biomass / goal);
  ctx.dom.bioFillEl.style.width = `${(frac * 100).toFixed(1)}%`;
  ctx.dom.bioFillEl.classList.toggle('titan-ready', frac >= 1);
}

// ---------- Кулдауны оружий ----------

interface SlotCache {
  ring: HTMLElement;
  lvlEl: HTMLElement;
  bg?: string;
  lbl?: string;
  title?: string;
  locked?: boolean;
  ready?: boolean;
}
const slotCache = new WeakMap<HTMLElement, SlotCache>();

function setSlot(el: HTMLElement | null, frac: number, lvl: number, labelOverride?: string, tooltip?: string): void {
  if (!el) return;
  let sc = slotCache.get(el);
  if (!sc) {
    sc = {
      ring: el.querySelector('.wh-ring') as HTMLElement,
      lvlEl: el.querySelector('.wh-lvl') as HTMLElement,
    };
    slotCache.set(el, sc);
  }
  const clamped = Math.max(0, Math.min(1, frac));
  const deg = Math.round(clamped * 360);
  const bg = `conic-gradient(var(--cyan) ${deg}deg, rgba(255,255,255,0.1) 0deg)`;
  if (sc.bg !== bg) {
    sc.bg = bg;
    sc.ring.style.background = bg;
  }
  const lbl = labelOverride ?? (lvl > 0 ? t('wh_lvl', { lvl }) : t('wh_locked'));
  if (sc.lbl !== lbl) {
    sc.lbl = lbl;
    sc.lvlEl.textContent = lbl;
  }
  if (tooltip && sc.title !== tooltip) {
    sc.title = tooltip;
    el.title = tooltip;
  }
  const isLocked = lvl === 0;
  if (sc.locked !== isLocked) {
    sc.locked = isLocked;
    el.classList.toggle('locked', isLocked);
  }
  const isReady = clamped >= 1 && lvl > 0;
  if (sc.ready !== isReady) {
    sc.ready = isReady;
    el.classList.toggle('ready', isReady);
  }
}

/** Слоты оружий и навыков: кольца перезарядки + подписи блокировок */
export function updateWeaponHud(ctx: Ctx): void {
  const wSlots = ctx.dom.wSlots;
  const wlvl = ctx.wlvl;
  const slotsFull = equippedWeaponCount(wlvl) >= MAX_EQUIPPED_WEAPONS;
  const mainBranch = mainBranchSafe(ctx);
  const lockedLabel = (id: WeaponId): string | undefined => {
    if (wlvl[id] > 0) return undefined;
    if (slotsFull) return t('wh_slot_cap');
    const foreign = mainBranch !== null && WEAPON_BRANCH[id] !== mainBranch;
    const req = WEAPON_UNLOCK_LEVEL[id] + (foreign ? FOREIGN_BRANCH_PENALTY : 0);
    return req > 1 ? t('wh_unlock_lvl', { lvl: req }) : t('wh_locked');
  };
  const spIdx = Math.min(WEAPON_MAX_LVL - 1, Math.max(0, wlvl.spikes - 1));
  const spMax = SPIKES.cd[spIdx] / effAtkSpd(ctx);
  setSlot(wSlots.spikes, wlvl.spikes > 0 ? 1 - Math.max(0, ctx.spikesCd) / spMax : 0, wlvl.spikes, lockedLabel('spikes'), t('w_name_spikes'));
  setSlot(wSlots.orbs, 1, wlvl.orbs, lockedLabel('orbs'), t('w_name_orbs'));
  const nvIdx = Math.min(WEAPON_MAX_LVL - 1, Math.max(0, wlvl.nova - 1));
  const nvMax = (NOVA.cd[nvIdx] * ctx.biolabNovaCdMul * (ctx.genes.has('supercharge') ? 1.6 : 1)) / effAtkSpd(ctx);
  setSlot(wSlots.nova, wlvl.nova > 0 ? 1 - Math.max(0, ctx.novaCd) / nvMax : 0, wlvl.nova, lockedLabel('nova'), t('w_name_nova'));
  setSlot(wSlots.aura, 1, wlvl.aura, lockedLabel('aura'), t('w_name_aura'));

  const mandIdx = Math.min(WEAPON_MAX_LVL - 1, Math.max(0, wlvl.mandibles - 1));
  const mandMax = MANDIBLES.cd[mandIdx] / effAtkSpd(ctx);
  setSlot(wSlots.mandibles, wlvl.mandibles > 0 ? 1 - Math.max(0, ctx.mandiblesCd) / mandMax : 0, wlvl.mandibles, lockedLabel('mandibles'), t('w_name_mandibles'));

  const cystIdx = Math.min(WEAPON_MAX_LVL - 1, Math.max(0, wlvl.cysts - 1));
  const cystMax = CYSTS.cd[cystIdx] / effAtkSpd(ctx);
  setSlot(wSlots.cysts, wlvl.cysts > 0 ? 1 - Math.max(0, ctx.cystsCd) / cystMax : 0, wlvl.cysts, lockedLabel('cysts'), t('w_name_cysts'));

  const dashReady = ctx.dashCd <= 0;
  const dashMaxCd = Math.max(0.8, DASH.cd + ctx.dailyDashCdDelta);
  setSlot(
    wSlots.dash,
    1 - Math.max(0, ctx.dashCd) / dashMaxCd,
    1,
    dashReady ? t('wh_dash_key') : `${ctx.dashCd.toFixed(1)}s`,
    t('w_name_dash')
  );
  const callReady = ctx.callCd <= 0;
  setSlot(
    wSlots.call,
    1 - Math.max(0, ctx.callCd) / CALL.cd,
    1,
    callReady ? t('wh_call_key') : `${Math.ceil(ctx.callCd)}s`,
    t('w_name_call')
  );
  const ringReady = ctx.ringCd <= 0;
  setSlot(
    wSlots.ring,
    1 - Math.max(0, ctx.ringCd) / RING.cooldown,
    ctx.pathHistory.length >= 24 ? 1 : 0,
    ringReady ? t('wh_ring_key') : `${ctx.ringCd.toFixed(1)}s`,
    t('w_name_ring')
  );
}

/** Локальный импорт через параметр, чтобы не тянуть цикл: доминирующая ветка */
function mainBranchSafe(ctx: RunState): DnaBranch | null {
  const g = ctx.mainGenome;
  if (g === 'neutral') return null;
  if (HYBRIDS.some((h) => h.id === g)) return null;
  return g as DnaBranch;
}

// ---------- Резонанс ----------

/** Панель Симбиотического Резонанса: множитель, серия, окно таймера */
export function updateResonanceHud(ctx: Ctx): void {
  const resHudEl = ctx.dom.resHudEl;
  if (!resHudEl) return;
  const active = ctx.resonanceTimer > 0 && ctx.resonanceStreak >= 2;
  resHudEl.classList.toggle('show', active);
  resHudEl.classList.toggle('tier-mid', ctx.resonanceMult >= 1.5 && ctx.resonanceMult < 2.5);
  resHudEl.classList.toggle('tier-high', ctx.resonanceMult >= 2.5);
  if (ctx.dom.resMultEl) ctx.dom.resMultEl.textContent = `x${ctx.resonanceMult.toFixed(1)}`;
  if (ctx.dom.resStreakEl) ctx.dom.resStreakEl.textContent = String(ctx.resonanceStreak);
  if (ctx.dom.resBarFillEl) {
    const pct = Math.max(0, Math.min(100, (ctx.resonanceTimer / RESONANCE_WINDOW) * 100));
    ctx.dom.resBarFillEl.style.width = `${pct}%`;
  }
}

// ---------- Фаза сцены и кнопка паузы ----------

/** data-phase сцены: menu / gameover / paused / playing (синхронизирует виньетку и фон) */
export function syncStagePhase(ctx: Ctx): void {
  const dom = ctx.dom;
  const anyModal =
    dom.intro.classList.contains('show') ||
    dom.biolabOverlay.classList.contains('show') ||
    Boolean(dom.dailyModal?.classList.contains('show')) ||
    Boolean(dom.achievementsModal?.classList.contains('show')) ||
    Boolean(dom.codexModal?.classList.contains('show')) ||
    Boolean(dom.helpModal?.classList.contains('show')) ||
    Boolean(dom.settingsModal?.classList.contains('show')) ||
    Boolean(dom.pauseModal?.classList.contains('show')) ||
    dom.upgradeModal.classList.contains('show') ||
    dom.modal.classList.contains('show');
  if (!ctx.started) {
    dom.stage.dataset.phase = 'menu';
  } else if (ctx.gameOver) {
    dom.stage.dataset.phase = 'gameover';
  } else if (ctx.paused || anyModal) {
    dom.stage.dataset.phase = 'paused';
  } else {
    dom.stage.dataset.phase = 'playing';
  }
  syncPauseButton(ctx);
}

/**
 * inert всему фону сцены, пока открыта модалка: фокус с клавиатуры больше
 * не уходит из модалки на HUD под затемнением (визуальный аудит 2026-12-10).
 * active = сама модалка (или null - снять inert со всех детей сцены).
 */
export function setStageInert(ctx: Ctx, active: HTMLElement | null): void {
  const stage = ctx.dom.stage;
  for (const child of Array.from(stage.children)) {
    const el = child as HTMLElement & { inert?: boolean };
    const inert = Boolean(active && el !== active && !el.contains(active));
    try { el.inert = inert; } catch { /* движки без inert просто пропускаем */ }
  }
}

/** Циклический Tab внутри открытой модалки (один глобальный слушатель) */
let focusTrapInstalled = false;
export function installFocusTrap(): void {
  if (focusTrapInstalled) return;
  focusTrapInstalled = true;
  const modalIds = ['pause-modal', 'intro', 'biolab', 'daily-modal', 'achievements-modal', 'codex', 'help-modal', 'settings-modal', 'upgrade', 'modal'];
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    let modal: HTMLElement | null = null;
    for (const id of modalIds) {
      const el = document.getElementById(id);
      if (el?.classList.contains('show')) { modal = el; break; }
    }
    if (!modal) return;
    const focusable = Array.from(
      modal.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null || el === (document.activeElement as HTMLElement | null));
    if (focusable.length === 0) { e.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

/** Иконка кнопки паузы: play/pause */
export function syncPauseButton(ctx: Ctx): void {
  const { pauseBtn, pauseBtnUse } = ctx.dom;
  if (pauseBtnUse) pauseBtnUse.setAttribute('href', ctx.paused ? '#ico-play' : '#ico-pause');
  if (pauseBtn) pauseBtn.setAttribute('aria-pressed', ctx.paused ? 'true' : 'false');
}

// ---------- Основной HUD-синк (каждый шаг симуляции) ----------

interface HudCache {
  hpW?: string;
  hpTxt?: string;
  xpW?: string;
  lvlTxt?: string;
  timerTxt?: string;
  waveTxt?: string;
  killsTxt?: string;
  tailTxt?: string;
  tailW?: string;
  tailState?: string;
  nodesKey?: string;
  bossShow?: boolean;
  bossTitan?: boolean;
  bossName?: string;
  bossIco?: string;
  bossHpW?: string;
  bossHpTxt?: string;
}
const hudCache = new WeakMap<Ctx['dom'], HudCache>();

/** Полный синк боевого HUD: полосы, счётчики, чипы узлов, босс-бар, статусы, BGM */
export function updateHud(ctx: Ctx): void {
  const dom = ctx.dom;
  let hc = hudCache.get(dom);
  if (!hc) {
    hc = {};
    hudCache.set(dom, hc);
  }
  const hpW = `${Math.max(0, (ctx.player.hp / ctx.maxHp) * 100).toFixed(1)}%`;
  if (hc.hpW !== hpW) { hc.hpW = hpW; dom.hpFillEl.style.width = hpW; }
  const hpTxt = `${Math.ceil(ctx.player.hp)}/${ctx.maxHp}`;
  if (hc.hpTxt !== hpTxt) { hc.hpTxt = hpTxt; dom.hpNumEl.textContent = hpTxt; }
  const xpPct = `${Math.min(100, (ctx.xp / ctx.xpNext) * 100).toFixed(1)}%`;
  if (dom.xpConduitFillEl && hc.xpW !== xpPct) { hc.xpW = xpPct; dom.xpConduitFillEl.style.width = xpPct; }
  const lvlTxt = `${t('hud_lvl')} ${ctx.level}`;
  if (hc.lvlTxt !== lvlTxt) { hc.lvlTxt = lvlTxt; dom.levelEl.textContent = lvlTxt; }
  const timerTxt = fmtTime(ctx.gameTime);
  if (hc.timerTxt !== timerTxt) { hc.timerTxt = timerTxt; dom.timerEl.textContent = timerTxt; }
  const waveTxt = `${t('hud_cycle')} ${Math.floor(ctx.gameTime / 30) + 1}`;
  if (hc.waveTxt !== waveTxt) { hc.waveTxt = waveTxt; dom.waveEl.textContent = waveTxt; }
  const killsTxt = `x${ctx.kills}`;
  if (hc.killsTxt !== killsTxt) { hc.killsTxt = killsTxt; dom.killsEl.textContent = killsTxt; }
  // Хвост-ресурс: счётчик + цвет состояния + мигание при голоде
  const tailTxt = `${Math.round(ctx.tailLen)}/${Math.round(maxTail(ctx))}`;
  if (hc.tailTxt !== tailTxt) { hc.tailTxt = tailTxt; dom.tailNumEl.textContent = tailTxt; }
  const tailW = `${Math.min(100, (ctx.tailLen / maxTail(ctx)) * 100).toFixed(1)}%`;
  if (hc.tailW !== tailW) { hc.tailW = tailW; dom.tailFillEl.style.width = tailW; }
  if (hc.tailState !== ctx.tailState) { hc.tailState = ctx.tailState; dom.hpWrapEl.dataset.state = ctx.tailState; }
  dom.hpWrapEl.classList.toggle('hunger', ctx.sinceSoul > 3);
  // Захваченные узлы: иконки прямо в HUD с тултипами (dirty-check по ключам)
  let nodesKey = `${getLocale()}:`;
  for (const n of ctx.bioNodes) {
    if (n.owner === 1) nodesKey += `${n.kind},`;
  }
  if (hc.nodesKey !== nodesKey) {
    hc.nodesKey = nodesKey;
    let chip = '';
    for (const n of ctx.bioNodes) {
      if (n.owner === 1) {
        const tn = trNode(n.kind, NODE_NAMES[n.kind], NODE_POS_EFFECTS[n.kind], NODE_NEG_EFFECTS[n.kind]);
        chip += `<svg class="chip-node-ico" viewBox="0 0 32 32" title="${tn.name}: ${tn.pos}"><use href="#ico-node-${n.kind}"/></svg>`;
      }
    }
    dom.nodesChipEl.innerHTML = chip || `<span class="dim">${t('no_nodes')}</span>`;
  }

  updateBossHud(ctx, hc);
  updateStatusChips(ctx);

  // BGM адаптивная интенсивность
  ctx.svc.sfx.setBgmIntensity(SCALES[ctx.scaleIdx].id, ctx.titanPending || ctx.enemies.some((e) => e.type === 'boss'));

  // Кулдауны оружий и зова
  updateWeaponHud(ctx);
  // Дрон тревоги звучит только в критике хвоста
  ctx.svc.sfx.setTailDrone(ctx.tailState === 'crit');

  // Органическая низкоуровневая виньетка при критическом здоровье (без стробоскопа)
  // + мигание виньетки-телеграфа фрактальных приливов шкалы 15 (общий механизм hurt)
  const hpRatio = ctx.player.hp / ctx.maxHp;
  const fxFlashes = ctx.settings.screenFlashes !== 'off';
  const lowHp = hpRatio < 0.35 && fxFlashes;
  const tideBlink = biomeTideVignette(ctx) && fxFlashes;
  dom.hurtEl.classList.toggle('low-hp', lowHp || tideBlink);

  // Чип активного биом-модификатора (рядом со статус-чипами)
  updateBiomeFxChip(ctx);
}

/** Босс-бар активного Стража Цикла или Титана Масштаба */
function updateBossHud(ctx: Ctx, hc: HudCache): void {
  const dom = ctx.dom;
  const activeBoss = ctx.enemies.find((e) => e.titan && e.hp > 0 && e.infected <= 0)
    ?? ctx.enemies.find((e) => e.type === 'boss' && e.hp > 0 && e.infected <= 0);
  if (dom.bossHudEl && dom.bossNameEl && dom.bossHpTextEl && dom.bossHpFillEl) {
    if (activeBoss) {
      if (hc.bossShow !== true) { hc.bossShow = true; dom.bossHudEl.classList.add('show'); }
      const isTitan = Boolean(activeBoss.titan);
      if (hc.bossTitan !== isTitan) { hc.bossTitan = isTitan; dom.bossHudEl.classList.toggle('titan', isTitan); }
      const sc = SCALES[ctx.scaleIdx];
      const baseName = activeBoss.titan ? `${t('boss_titan')} · ${scaleName(sc.id)}` : t('boss_guardian');
      const fullName = activeBoss.enragedPhase ? `${baseName} · ${t('boss_enraged')}` : baseName;
      if (hc.bossName !== fullName) { hc.bossName = fullName; dom.bossNameEl.textContent = fullName; }
      const ico = activeBoss.titan ? '#ico-macro-scale' : '#ico-skull-hazard';
      if (dom.bossHudIcoUse && hc.bossIco !== ico) { hc.bossIco = ico; dom.bossHudIcoUse.setAttribute('href', ico); }
      const bPct = Math.max(0, Math.min(100, (activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100));
      const hpW = `${bPct.toFixed(1)}%`;
      if (hc.bossHpW !== hpW) { hc.bossHpW = hpW; dom.bossHpFillEl.style.width = hpW; }
      const hpTxt = `${Math.ceil(activeBoss.hp)}/${Math.round(activeBoss.maxHp)}`;
      if (hc.bossHpTxt !== hpTxt) { hc.bossHpTxt = hpTxt; dom.bossHpTextEl.textContent = hpTxt; }
    } else if (hc.bossShow !== false) {
      hc.bossShow = false;
      dom.bossHudEl.classList.remove('show');
    }
  }
}

/** Тактические статус-пилюли (обновляются только при смене состояния) */
function updateStatusChips(ctx: Ctx): void {
  const statusChipsEl = ctx.dom.statusChipsEl;
  if (!statusChipsEl) return;
  const stagnating = ctx.idleTime > 2.5;
  const key = `${ctx.trailOwn ? 1 : 0}${ctx.trailEnemy ? 1 : 0}${ctx.neuralLinkActive ? 1 : 0}${ctx.bloomBuffT > 0 ? 1 : 0}${ctx.relicCarapace && ctx.carapaceShieldReady ? 1 : 0}${ctx.ampOwned ? 1 : 0}${stagnating ? 1 : 0}:${getLocale()}`;
  if (key !== ctx.lastStatusKey) {
    ctx.lastStatusKey = key;
    const pills: string[] = [];
    const pillIco = (id: string) => `<svg viewBox="0 0 32 32" aria-hidden="true"><use href="#${id}"/></svg>`;
    if (ctx.trailOwn) pills.push(`<span class="status-pill" style="color:var(--cyan)">${pillIco('ico-chip-haste')}${t('status_own_strain')}</span>`);
    if (ctx.trailEnemy) pills.push(`<span class="status-pill" style="color:var(--red)">${pillIco('ico-chip-poison')}${t('status_enemy_strain')}</span>`);
    if (ctx.neuralLinkActive) pills.push(`<span class="status-pill" style="color:#00ff9d">${pillIco('ico-chip-regen')}${t('status_neural')}</span>`);
    if (ctx.bloomBuffT > 0) pills.push(`<span class="status-pill" style="color:var(--lime)">${pillIco('ico-chip-frenzy')}${t('status_bloom')}</span>`);
    if (ctx.relicCarapace && ctx.carapaceShieldReady) pills.push(`<span class="status-pill" style="color:#00ff9d">${pillIco('ico-chip-shield')}${t('status_carapace')}</span>`);
    if (ctx.ampOwned) pills.push(`<span class="status-pill" style="color:var(--amber)">${pillIco('ico-chip-armor')}${t('status_freeze')}</span>`);
    if (stagnating) pills.push(`<span class="status-pill" style="color:#ff8599">${pillIco('ico-skull-hazard')}${t('status_stagnation')}</span>`);
    statusChipsEl.innerHTML = pills.join('');
  }
}

// ---------- Биом-модификатор: чип активности ----------

/** Цвет чипа по виду модификатора (инлайн - без правок CSS) */
const FX_CHIP_COLOR: Record<BiomeFxKind, string> = {
  flow: 'var(--cyan)',
  ribs: '#e2e8f0',
  wind: 'var(--lime)',
  slick: '#7dd3fc',
  tide: '#c084fc',
};

/** Лениво созданный чип модификатора: живёт рядом со статус-чипами (dom.ts не трогаем) */
let fxChipEl: HTMLElement | null = null;
let fxChipKey = '';

/** Чип активного биом-модификатора: имя правила + подсветка фазы активности/телеграфа */
function updateBiomeFxChip(ctx: Ctx): void {
  const info = biomeFxChipInfo(ctx);
  const anchor = ctx.dom.statusChipsEl;
  if (!info) {
    if (fxChipEl) {
      fxChipEl.textContent = '';
      fxChipEl.style.opacity = '0';
      fxChipKey = '';
    }
    return;
  }
  if (!fxChipEl) {
    fxChipEl = document.createElement('span');
    fxChipEl.className = 'status-pill';
    fxChipEl.id = 'biome-fx-chip';
    fxChipEl.setAttribute('aria-live', 'off');
    anchor?.parentElement?.appendChild(fxChipEl);
  }
  // Текст меняем только при смене состояния: чип обновляется каждый шаг симуляции
  const key = `${info.kind}:${info.active ? 1 : 0}:${info.warn ? 1 : 0}:${getLocale()}`;
  if (key !== fxChipKey) {
    fxChipKey = key;
    fxChipEl.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><use href="#${FX_ICO[info.kind]}"/></svg>${info.warn ? '! ' : ''}${t(FX_LABEL_KEY[info.kind])}`;
  }
  fxChipEl.style.color = info.warn ? 'var(--amber)' : info.active ? FX_CHIP_COLOR[info.kind] : 'rgba(154, 230, 110, 0.5)';
  fxChipEl.style.opacity = info.active || info.warn ? '1' : '0.55';
}

