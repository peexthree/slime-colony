// Слой эффектов LUMIVORE: пульс-кольца, вспышки полигона, пятна био-крови,
// призрачный шлейф рывка, снаряды и души, цифры урона, био-радар и параллакс боке/снега.
// Все частицы живут в спрайтовых пулах: нулевые аллокации в горячем кадре.
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { SCALES } from '../engine/types';
import { RenderState, RenderTextures } from './views';
import { SpritePool, SpritePoolRegistry } from './SpritePool';

/** Пульс-кольцо: расходящийся ударный круг */
interface PulseRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: number;
  alpha: number;
}

/** Данные частицы глубокого боке (плавающие клетки вне фокуса) */
interface BokehParticle {
  baseX: number;
  baseY: number;
  r: number;
  phase: number;
  alpha: number;
}

/** Данные частицы планктонной взвеси (морской снег перед линзой) */
interface SnowParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  alpha: number;
}

export class VfxLayer {
  private rings: PulseRing[] = [];
  /** Вспышки полигона Кольца Смерти */
  private polys: { pts: { x: number; y: number }[]; life: number; color: number }[] = [];
  /** Анимации убийства/укола кончиком хвоста */
  private tailKills: { tipX: number; tipY: number; tx: number; ty: number; r: number; color: number; life: number; maxLife: number }[] = [];
  private tailStrikeTimer = 0;
  private tailStrikeX = 0;
  private tailStrikeY = 0;
  /** Пятна биомассы на месте погибших врагов */
  private splats: { x: number; y: number; r: number; color: number; life: number; maxLife: number }[] = [];
  /** Призрачный шлейф Фазового рывка */
  private afterimages: { x: number; y: number; r: number; life: number; color: number }[] = [];
  private afterimageCd = 0;
  /** Всплывающие цифры урона: пул Text-объектов.
   *  Раньше здесь был самодельный кэш canvas-текстур: браузер под давлением
   *  памяти вытесняет backing store офскрин-канвасов, Pixi перезаливает мусор
   *  при повторном использовании - цифры «размывались и заплывали» в кляксы
   *  (отзыв плейтеста). Text перерисовывает глифы всегда корректно. */
  private dmgPool: SpritePool<Text>;
  private dmgLive: { x: number; y: number; vy: number; life: number; color: number; txt: string; value: number; big: boolean }[] = [];
  /** Частицы взрыва смерти врага: короткий разлет осколков в цвете врага */
  private bursts: { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: number; size: number }[] = [];

  /** Глубокий параллакс: пул боке-клеток и их данные */
  private bokehPool: SpritePool<Sprite>;
  private bokehData: BokehParticle[] = [];
  /** Передний план: пул планктонной взвеси и её данные */
  private snowPool: SpritePool<Sprite>;
  private snowData: SnowParticle[] = [];

  constructor(
    /** Корневой мировой контейнер: цифры урона живут поверх слоёв */
    private readonly world: Container,
    private readonly bgBokeh: Container,
    private readonly fgSnow: Container,
    private readonly fxUnder: Graphics,
    private readonly fxOver: Graphics,
    private readonly morphOverLayer: Container,
    private readonly registry: SpritePoolRegistry,
    private readonly tex: RenderTextures,
  ) {
    // Пул цифр урона: Text-объекты с жирной мультяшной обводкой
    this.dmgPool = new SpritePool<Text>(() => {
      const tx = new Text({
        text: '',
        style: {
          fontFamily: '"Fredoka", "Nunito", "Rubik", "Segoe UI", sans-serif',
          fontSize: 15,
          fontWeight: '900',
          fill: 0xffffff,
          stroke: { color: 0x160e26, width: 4, join: 'round' },
        },
      });
      tx.anchor.set(0.5);
      this.world.addChild(tx);
      return tx;
    });

    // Процедурные частицы микромира: глубокие клетки боке и планктонный морской снег
    this.bokehPool = new SpritePool<Sprite>(() => {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.bgBokeh.addChild(sp);
      return sp;
    });
    for (let i = 0; i < 28; i++) {
      const color = i % 3 === 0 ? 0x0e7490 : i % 3 === 1 ? 0x1e3a8a : 0x064e3b;
      const sp = this.bokehPool.acquire();
      sp.tint = color;
      sp.visible = false;
      this.bokehData.push({
        baseX: (i * 137.5) % 2400,
        baseY: ((i * 223.7) % 2400),
        r: 32 + (i % 7) * 8,
        phase: i * 0.8,
        alpha: 0.045 + (i % 5) * 0.012,
      });
    }

    this.snowPool = new SpritePool<Sprite>(() => {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.fgSnow.addChild(sp);
      return sp;
    });
    for (let i = 0; i < 35; i++) {
      const sp = this.snowPool.acquire();
      sp.tint = 0x9df5ff;
      sp.visible = false;
      this.snowData.push({
        x: (i * 91.3) % 2400,
        y: (i * 127.1) % 2400,
        r: 1.2 + (i % 3) * 0.7,
        vy: 0.4 + (i % 4) * 0.25,
        alpha: 0.12 + (i % 4) * 0.06,
      });
    }
  }

  // ================= Публичные спавн-методы (вызываются фасадом) =================

  /** Ударное пульс-кольцо в точке */
  spawnPulse(x: number, y: number, color: number, maxRadius = 90): void {
    if (this.rings.length > 14) this.rings.shift();
    this.rings.push({ x, y, radius: 8, maxRadius, color, alpha: 0.42 });
  }

  /** Вспышка полигона Кольца Смерти: обводка + слабая заливка, тает за ~0.55 сек */
  spawnPoly(pts: { x: number; y: number }[], color: number): void {
    if (this.polys.length > 6) this.polys.shift();
    this.polys.push({ pts, life: 0.55, color });
  }

  /** Пятно био-крови на месте смерти */
  spawnSplat(x: number, y: number, color: number): void {
    if (this.splats.length > 60) this.splats.shift();
    this.splats.push({ x, y, r: 8 + Math.random() * 10, color, life: 2.2, maxLife: 2.2 });
  }

  /** Эффект убийства/укола кончиком хвоста: хлыстовой росчерк, всплеск и втягивание биомассы */
  spawnTailKill(tipX: number, tipY: number, tx: number, ty: number, r = 16, color = 0x66fcf1): void {
    if (this.tailKills.length > 16) this.tailKills.shift();
    this.tailKills.push({ tipX, tipY, tx, ty, r, color, life: 0.34, maxLife: 0.34 });
    this.tailStrikeTimer = 0.32;
    this.tailStrikeX = tx;
    this.tailStrikeY = ty;
  }

  /** Удар хвостом по цели без убийства: запускает анимацию хлыста, если прошлый удар уже доигран */
  triggerTailStrike(tx: number, ty: number): void {
    if (this.tailStrikeTimer > 0.06) return;
    this.tailStrikeTimer = 0.32;
    this.tailStrikeX = tx;
    this.tailStrikeY = ty;
  }

  /** Текущий импульс выпада жала на кончике хвоста (0..1) */
  getTailStrikePulse(): number {
    return Math.max(0, Math.min(1, this.tailStrikeTimer / 0.32));
  }

  /** Полное состояние удара хвостом: прогресс 0..1 (1 = начало) и точка цели */
  getTailStrike(): { p: number; tx: number; ty: number } {
    return { p: this.getTailStrikePulse(), tx: this.tailStrikeX, ty: this.tailStrikeY };
  }

  /** Взрыв смерти: осколки в цвете врага разлетаются из точки убийства.
   *  Раньше смерть была только сменой тинта на красный - удар не ощущался. */
  spawnBurst(x: number, y: number, color: number, count = 6): void {
    for (let i = 0; i < count; i++) {
      if (this.bursts.length > 220) this.bursts.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 110;
      const life = 0.35 + Math.random() * 0.3;
      this.bursts.push({
        x, y,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 18,
        life, maxLife: life,
        color,
        size: 5 + Math.random() * 8,
      });
    }
  }

  /** Всплывающая цифра урона над врагом. Повторные хиты по одной точке
   *  вливаются в живую цифру суммой (аудит: 40 цифр капа-очередью жрали
   *  старые), крупный урон рисуется крупнее, crit - золотым и крупным. */
  pushDamage(x: number, y: number, value: number, color: number, crit = false): void {
    const hitColor = crit ? 0xffd166 : color;
    for (const d of this.dmgLive) {
      if (Math.abs(d.x - x) < 24 && Math.abs(d.y - y) < 24) {
        d.value += value;
        d.txt = String(Math.round(d.value));
        d.color = hitColor;
        d.big = d.big || crit || d.value >= 60;
        d.life = 0.6;
        d.vy = -34;
        return;
      }
    }
    if (this.dmgLive.length > 40) this.dmgLive.shift();
    this.dmgLive.push({
      x, y, vy: -34, life: 0.6, color: hitColor,
      txt: String(Math.round(value)), value, big: crit || value >= 60,
    });
  }

  // ================= Обновление за кадр =================

  /** Глубокий параллакс микромира (боке плавающих клеток в толще жидкости - спрайтовый пул) */
  updateBokehParallax(state: RenderState, time: number): void {
    this.bokehPool.releaseAll();
    const showParallax = state.settings?.parallax !== false && !!state.cam;
    const cam = state.cam;
    if (!showParallax || !cam) return;
    const pCamX = cam.x * 0.32;
    const pCamY = cam.y * 0.32;
    const wW = cam.worldW || 1200;
    const wH = cam.worldH || 1200;
    const texR = Math.max(1, this.tex.glow.width * 0.5);
    for (let i = 0; i < this.bokehData.length; i++) {
      const b = this.bokehData[i];
      const sp = this.bokehPool.acquire();
      const driftX = Math.sin(time * 0.2 + b.phase) * 35;
      const driftY = Math.cos(time * 0.18 + b.phase) * 35;
      let bx = (b.baseX + driftX + pCamX) % wW;
      let by = (b.baseY + driftY + pCamY) % wH;
      if (bx < 0) bx += wW;
      if (by < 0) by += wH;
      const pulse = 1 + Math.sin(time * 0.5 + b.phase) * 0.08;
      sp.position.set(bx, by);
      sp.scale.set((b.r * 1.6 * pulse) / texR);
      sp.alpha = b.alpha * 1.4;
    }
  }

  /** Планктонная взвесь / морской снег перед линзой объектива (спрайтовый пул) */
  updateSnowParallax(state: RenderState, time: number): void {
    this.snowPool.releaseAll();
    const cam = state.cam;
    if (state.settings?.parallax === false || !cam) return;
    const fgCamX = -cam.x * 0.32;
    const fgCamY = -cam.y * 0.32;
    const wW = cam.worldW || 1200;
    const wH = cam.worldH || 1200;
    const texR = Math.max(1, this.tex.glow.width * 0.5);
    for (let i = 0; i < this.snowData.length; i++) {
      const sn = this.snowData[i];
      const sp = this.snowPool.acquire();
      let sx = (sn.x + Math.sin(time * 0.7 + sn.y * 0.04) * 14 + fgCamX) % wW;
      let sy = (sn.y + (time * 16 * sn.vy) + fgCamY) % wH;
      if (sx < 0) sx += wW;
      if (sy < 0) sy += wH;
      sp.position.set(sx, sy);
      sp.scale.set((sn.r * 2.2) / texR);
      sp.alpha = sn.alpha * (0.6 + Math.sin(time * 2 + sn.x) * 0.35);
    }
  }

  /** Пятна био-крови от погибших врагов (мультяшные кляксы с обводкой) */
  updateSplats(dt: number): void {
    for (let j = this.splats.length - 1; j >= 0; j--) {
      const sp = this.splats[j];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.splats.splice(j, 1);
        continue;
      }
      const a = Math.min(1, sp.life / sp.maxLife);
      this.fxUnder.circle(sp.x, sp.y, sp.r)
        .fill({ color: sp.color, alpha: 0.34 * a })
        .stroke({ width: 1.8, color: 0x160e26, alpha: 0.45 * a });
      const ang = (sp.x * 0.13 + sp.y * 0.07) % (Math.PI * 2);
      const sx = sp.x + Math.cos(ang) * (sp.r * 1.18);
      const sy = sp.y + Math.sin(ang) * (sp.r * 1.18);
      this.fxUnder.circle(sx, sy, sp.r * 0.34)
        .fill({ color: sp.color, alpha: 0.32 * a })
        .stroke({ width: 1.4, color: 0x160e26, alpha: 0.4 * a });
    }
  }

  /** Фазовый рывок: мультяшные пузырьки-шлейфы за организмом */
  updateDashTrail(state: RenderState, dt: number): void {
    const px = state.player.x;
    const py = state.player.y;
    const form = state.morph ? SCALES[state.morph.scaleId - 1] : null;
    const formGlow = form?.glow ?? 0x66fcf1;
    this.afterimageCd -= dt;
    if (state.dashing && this.afterimageCd <= 0) {
      this.afterimageCd = 0.028;
      if (this.afterimages.length > 10) this.afterimages.shift();
      this.afterimages.push({ x: px, y: py, r: state.player.r, life: 0.28, color: formGlow });
    }
    for (let j = this.afterimages.length - 1; j >= 0; j--) {
      const af = this.afterimages[j];
      af.life -= dt;
      if (af.life <= 0) {
        this.afterimages.splice(j, 1);
        continue;
      }
      const frac = af.life / 0.28;
      this.fxUnder.circle(af.x, af.y, af.r * (0.72 + frac * 0.42))
        .fill({ color: af.color, alpha: 0.34 * frac })
        .stroke({ width: 2.4, color: 0x160e26, alpha: 0.55 * frac });
    }
  }

  /** Дуги Тесла-сети (Ионный Колосс) и лазеры Пси-сети */
  updateBeams(state: RenderState): void {
    for (const a of state.arcs) {
      this.fxOver.moveTo(a.x1, a.y1)
        .lineTo(a.x2, a.y2)
        .stroke({ width: 4.2, color: 0x160e26, alpha: 0.72, cap: 'round' })
        .stroke({ width: 2.2, color: a.color, alpha: 0.95, cap: 'round' });
    }
    for (const l of state.lasers) {
      this.fxOver.moveTo(l.x1, l.y1)
        .lineTo(l.x2, l.y2)
        .stroke({ width: 5.0, color: 0x160e26, alpha: 0.75, cap: 'round' })
        .stroke({ width: 2.8, color: 0x9df5ff, alpha: 0.95, cap: 'round' });
    }
  }

  /** Снаряды обеих сторон, души убитых врагов и молнии-орбиты */
  updateProjectiles(state: RenderState, time: number, px: number, py: number): void {
    const cam = state.cam;
    const cullSpan = cam
      ? ((typeof window !== 'undefined' ? Math.max(window.innerWidth, window.innerHeight) : 1920) / Math.max(0.1, cam.zoom)) * 0.75 + 140
      : 1e9;
    const camX = cam?.x ?? px;
    const camY = cam?.y ?? py;
    // Яд плевателей (мультяшный сгусток кислотной слизи)
    this.registry.releasePool('eproj');
    this.registry.releasePool('eproj_core');
    for (const p of state.eprojs) {
      if (Math.abs(p.x - camX) > cullSpan || Math.abs(p.y - camY) > cullSpan) continue;
      const spitTex = this.tex.particles?.spitVenom;
      const sp = this.registry.makeSprite('eproj', spitTex ? 0xffffff : 0xff2a6d, spitTex ? 'normal' : 'add', spitTex);
      sp.position.set(p.x, p.y);
      const pw = spitTex?.width || 64;
      sp.scale.set(24 / pw);
      sp.rotation = time * 4.5;
      sp.alpha = 0.98;

      if (!spitTex) {
        const c = this.registry.makeSprite('eproj_core', 0xffffff, 'normal');
        c.position.set(p.x, p.y);
        c.scale.set(6 / 64);
        c.alpha = 0.9;
      }
    }

    // Снаряды игрока: мультяшные био-шипы с направлением полета
    this.registry.releasePool('proj');
    for (const p of state.projs) {
      if (Math.abs(p.x - camX) > cullSpan || Math.abs(p.y - camY) > cullSpan) continue;
      const needleTex = this.tex.player?.projNeedle;
      const sp = this.registry.makeSprite('proj', needleTex ? 0xffffff : 0x66fcf1, needleTex ? 'normal' : 'add', needleTex);
      sp.position.set(p.x, p.y);
      const nw = needleTex?.width || 64;
      sp.scale.set(24 / nw);
      sp.rotation = (p.vx !== undefined && p.vy !== undefined)
        ? Math.atan2(p.vy, p.vx)
        : Math.atan2(p.y - py, p.x - px);
    }

    // Души убитых врагов (полноцветная сфера + аура цвета ветки ДНК).
    // screenFlashes=off: additive-ореолы душ приглушаем вдвое.
    const haloSoft = state.settings?.softFlashes === false ? 0.5 : 1;
    this.registry.releasePool('orbGlow');
    this.registry.releasePool('orb');
    let i = 0;
    for (const o of state.xpOrbs) {
      if (Math.abs(o.x - camX) > cullSpan || Math.abs(o.y - camY) > cullSpan) { i++; continue; }
      // Дальние души притушены: после волновой зачистки поле не устилается
      // капсулами - душа вспыхивает, когда игрок к ней приближается
      const dxo = o.x - px;
      const dyo = o.y - py;
      const distFade = Math.max(0.28, 1 - Math.max(0, Math.hypot(dxo, dyo) - 420) / 520);
      const xpTex = this.tex.particles?.xpSoul;
      if (xpTex) {
        const g = this.registry.makeSprite('orbGlow', o.color, 'add');
        g.position.set(o.x, o.y);
        g.scale.set((24 + Math.min(o.value, 10)) / 64);
        g.alpha = (0.28 + 0.08 * Math.sin(time * 6 + i * 1.3)) * distFade * haloSoft;
      }
      const sp = this.registry.makeSprite('orb', o.color, xpTex ? 'normal' : 'add', xpTex);
      sp.position.set(o.x, o.y);
      const ow = xpTex?.width || 64;
      sp.scale.set((16 + Math.min(o.value, 10)) / ow);
      sp.alpha = xpTex ? 0.96 * distFade : (0.75 + 0.25 * Math.sin(time * 6 + i * 1.3)) * distFade;
      sp.rotation = xpTex ? 0 : Math.atan2(py - o.y, px - o.x);
      i++;
    }

    // Молния-орбиты вокруг игрока (Wave 3: плазменные сферы с протуберанцами и вспышкой при выстреле)
    this.registry.releasePool('orbit');
    if (state.orbit && state.orbit.count > 0) {
      for (let k = 0; k < state.orbit.count; k++) {
        const ang = state.orbit.angle + (k * Math.PI * 2) / state.orbit.count;
        const ox = state.orbit.cx + Math.cos(ang) * state.orbit.radius;
        const oy = state.orbit.cy + Math.sin(ang) * state.orbit.radius;
        const firing = state.arcs.some((a) => Math.hypot(a.x1 - ox, a.y1 - oy) < 28);
        const orbTex = this.tex.v3?.vfx.orbitPlasmaSphere;
        const sp = this.registry.makeSprite('orbit', orbTex ? 0xffffff : 0x9df5ff, orbTex ? 'normal' : 'add', orbTex);
        sp.position.set(ox, oy);
        const pulse = firing ? 1.35 : 1 + Math.sin(time * 8 + k) * 0.06;
        if (orbTex) {
          sp.scale.set((34 * pulse) / 128);
          sp.rotation = time * (firing ? 9.5 : 3.5) + k * 1.5;
        } else {
          sp.scale.set((13 * pulse) / 64);
        }
        sp.alpha = 0.96;
        if (firing) {
          this.fxOver.circle(ox, oy, 18)
            .stroke({ width: 4.5, color: 0x160e26, alpha: 0.75 })
            .stroke({ width: 2.2, color: 0x9df5ff, alpha: 0.95 });
        }
      }
    }
  }

  /** Ударные кольца (Wave 3: фрактальные ударные волны nova-shockwave) */
  updateRings(time: number, dt = 1 / 60): void {
    this.registry.releasePool('ringShockwave');
    for (let j = this.rings.length - 1; j >= 0; j--) {
      const r = this.rings[j];
      r.radius += (r.maxRadius - r.radius) * (1 - Math.pow(1 - 0.12, dt * 60));
      r.alpha *= Math.pow(0.86, dt * 60);
      if (this.tex.v3?.vfx.novaShockwave) {
        const sp = this.registry.makeSprite('ringShockwave', 0xffffff, 'normal', this.tex.v3.vfx.novaShockwave);
        sp.position.set(r.x, r.y);
        sp.scale.set((r.radius * 2.2) / 256);
        sp.alpha = Math.min(1, r.alpha * 1.25);
        sp.rotation = time * 1.2 + j;
      } else {
        this.fxOver.circle(r.x, r.y, r.radius)
          .stroke({ width: 1.8, color: r.color, alpha: r.alpha * 0.7 });
      }
      if (r.alpha < 0.03) this.rings.splice(j, 1);
    }
  }

  /** Всплывающие цифры урона (пул Text-объектов) */
  updateDamageNumbers(dt: number): void {
    // КРИТИЧНО: пул цифр - единственный без пофреймового releaseAll. Курсор
    // рос каждый кадр, пул раздувался, а самые первые цифры ("11" - две
    // вертикальные палочки) навсегда застывали на карте - те самые белые
    // кляксы-пары из плейтеста.
    this.dmgPool.releaseAll();
    for (let j = this.dmgLive.length - 1; j >= 0; j--) {
      const d = this.dmgLive[j];
      d.life -= dt;
      d.y += d.vy * dt;
      d.vy *= Math.pow(0.94, dt * 60);
      if (d.life <= 0) this.dmgLive.splice(j, 1);
    }
    for (let j = 0; j < this.dmgLive.length; j++) {
      const d = this.dmgLive[j];
      const sp = this.dmgPool.acquire();
      if (sp.text !== d.txt) sp.text = d.txt;
      sp.tint = d.color;
      sp.position.set(d.x, d.y);
      const pop = d.life > 0.46 ? 1 + ((0.6 - d.life) / 0.14) * 0.35 : 1 + Math.max(0, d.life - 0.3) * 0.6;
      sp.scale.set(pop * (d.big ? 1.45 : 1 + Math.min(0.3, Math.log10(d.value + 1) * 0.12)));
      sp.alpha = Math.min(1, d.life / 0.32);
    }
  }

  /** Вспышки полигона Кольца Смерти */
  updatePolys(dt: number): void {
    for (let j = this.polys.length - 1; j >= 0; j--) {
      const p = this.polys[j];
      p.life -= dt;
      if (p.life <= 0 || p.pts.length < 3) {
        this.polys.splice(j, 1);
        continue;
      }
      const a = Math.min(1, p.life / 0.55);
      const path = p.pts;
      this.fxOver.moveTo(path[0].x, path[0].y);
      for (let k = 1; k < path.length; k++) this.fxOver.lineTo(path[k].x, path[k].y);
      this.fxOver.closePath()
        .stroke({ width: 2.5, color: p.color, alpha: 0.85 * a })
        .fill({ color: p.color, alpha: 0.10 * a });
    }
  }

  /** Рассекающие удары жвал (анимация смыкающегося укуса хелицер) */
  updateMandibles(state: RenderState): void {
    this.registry.releasePool('mandibleSlash');
    if (!state.mandibleSwipes) return;
    for (const ms of state.mandibleSwipes) {
      const p = 1 - Math.max(0, Math.min(1, ms.life / 0.22));
      const snap = Math.min(1, p / 0.38);
      const fade = Math.max(0, Math.min(1, ms.life / 0.14));
      const dirAng = Math.atan2(ms.dirY, ms.dirX);
      const biteDist = ms.range * (0.28 + snap * 0.24);
      const bx = ms.x + Math.cos(dirAng) * biteDist;
      const by = ms.y + Math.sin(dirAng) * biteDist;

      // Сходящиеся дуги хелицер (сначала широко раскрыты, затем резко смыкаются в центре)
      const jawSpread = (1 - snap) * (ms.arc * 0.55) + 0.08;
      for (const side of [-1, 1]) {
        const baseA = dirAng + side * jawSpread;
        const tipA = dirAng + side * (0.04 * (1 - snap));
        const rIn = ms.range * 0.35;
        const rOut = ms.range * (0.85 + snap * 0.22);
        const x0 = ms.x + Math.cos(baseA) * rIn;
        const y0 = ms.y + Math.sin(baseA) * rIn;
        const cx = ms.x + Math.cos(baseA + side * 0.25) * (rOut * 0.72);
        const cy = ms.y + Math.sin(baseA + side * 0.25) * (rOut * 0.72);
        const x1 = ms.x + Math.cos(tipA) * rOut;
        const y1 = ms.y + Math.sin(tipA) * rOut;
        this.fxOver.moveTo(x0, y0).quadraticCurveTo(cx, cy, x1, y1)
          .stroke({ width: 7 * fade + 1.5, color: 0x160e26, alpha: 0.85 * fade, cap: 'round' })
          .stroke({ width: 3.6 * fade + 0.8, color: 0x00ff9d, alpha: 0.95 * fade, cap: 'round' });
      }

      if (this.tex.v4?.mandiblesSlash) {
        const spSlash = this.registry.makeSprite('mandibleSlash', 0xffffff, 'normal', this.tex.v4.mandiblesSlash, this.morphOverLayer);
        spSlash.position.set(bx, by);
        spSlash.rotation = dirAng;
        spSlash.scale.set(
          (ms.range * (1.05 + snap * 0.38)) / 256,
          (ms.range * (1.42 - snap * 0.45)) / 256,
        );
        spSlash.alpha = fade;
      }

      // Вспышка в точке смыкания хелицер
      if (snap > 0.75) {
        const impactX = ms.x + Math.cos(dirAng) * (ms.range * 0.92);
        const impactY = ms.y + Math.sin(dirAng) * (ms.range * 0.92);
        this.fxOver.circle(impactX, impactY, 8 * fade)
          .fill({ color: 0xfef08a, alpha: 0.9 * fade })
          .stroke({ width: 2.5, color: 0x160e26, alpha: 0.8 * fade });
      }
    }
  }

  /** Анимация казни/укола кончиком хвоста по жертве */
  updateTailKills(dt: number): void {
    this.tailStrikeTimer = Math.max(0, this.tailStrikeTimer - dt);
    for (let j = this.tailKills.length - 1; j >= 0; j--) {
      const tk = this.tailKills[j];
      tk.life -= dt;
      if (tk.life <= 0) {
        this.tailKills.splice(j, 1);
        continue;
      }
      const p = 1 - tk.life / tk.maxLife;
      const fade = Math.min(1, tk.life / (tk.maxLife * 0.45));
      const dx = tk.tx - tk.tipX;
      const dy = tk.ty - tk.tipY;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = Math.sin(p * Math.PI) * Math.min(28, dist * 0.25);
      const cx = (tk.tipX + tk.tx) * 0.5 + nx * bend;
      const cy = (tk.tipY + tk.ty) * 0.5 + ny * bend;

      // Хлыстовой удар от кончика хвоста к жертве
      this.fxOver.moveTo(tk.tipX, tk.tipY).quadraticCurveTo(cx, cy, tk.tx, tk.ty)
        .stroke({ width: 7.5 * fade, color: 0x160e26, alpha: 0.88 * fade, cap: 'round' })
        .stroke({ width: 3.8 * fade, color: tk.color, alpha: 0.98 * fade, cap: 'round' });

      // Мультяшная 4-лучевая звезда-укол в точке жертвы
      const starR = (tk.r * 0.9 + 14) * (0.6 + Math.sin(p * Math.PI) * 0.7);
      const starIn = starR * 0.28;
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + p * 0.6;
        const rr = k % 2 === 0 ? starR : starIn;
        pts.push({ x: tk.tx + Math.cos(a) * rr, y: tk.ty + Math.sin(a) * rr });
      }
      this.fxOver.poly(pts)
        .fill({ color: 0xffffff, alpha: 0.92 * fade })
        .stroke({ width: 2.6, color: 0x160e26, alpha: 0.85 * fade, join: 'round' });

      // Сгусток поглощённой биомассы летит от жертвы обратно в кончик хвоста
      const retT = Math.min(1, p * 1.25);
      const inv = 1 - retT;
      const rx = inv * inv * tk.tx + 2 * inv * retT * cx + retT * retT * tk.tipX;
      const ry = inv * inv * tk.ty + 2 * inv * retT * cy + retT * retT * tk.tipY;
      this.fxOver.circle(rx, ry, 5.5 * fade + 1.5)
        .fill({ color: 0x86efac, alpha: 0.95 * fade })
        .stroke({ width: 2.2, color: 0x160e26, alpha: 0.85 * fade });
    }
  }

  /** Био-радар: чёткие цветные мультяшные стрелки-указатели на башни, рейды и боссов */
  updateRadar(state: RenderState, time: number): void {
    if (!state.radarMarkers || !state.player) return;
    for (const rm of state.radarMarkers) {
      const isAlert = rm.icon === 'boss' || rm.icon === 'titan' || rm.icon === 'raid';
      const markerDist = isAlert ? 104 : 92;
      const mx = state.player.x + Math.cos(rm.angle) * markerDist;
      const my = state.player.y + Math.sin(rm.angle) * markerDist;
      const pulse = isAlert ? 1 + Math.sin(time * 9) * 0.14 : 1;
      const sz = (isAlert ? 15 : 12) * pulse;
      const cosA = Math.cos(rm.angle);
      const sinA = Math.sin(rm.angle);
      const perpX = -sinA;
      const perpY = cosA;

      // Координаты мультяшной стрелки-шеврона, направленной точно на цель
      const tipX = mx + cosA * sz;
      const tipY = my + sinA * sz;
      const backX = mx - cosA * (sz * 0.45);
      const backY = my - sinA * (sz * 0.45);
      const wingLX = mx - cosA * (sz * 0.85) + perpX * (sz * 0.78);
      const wingLY = my - sinA * (sz * 0.85) + perpY * (sz * 0.78);
      const wingRX = mx - cosA * (sz * 0.85) - perpX * (sz * 0.78);
      const wingRY = my - sinA * (sz * 0.85) - perpY * (sz * 0.78);

      // Тревожное кольцо рисуем ТОЛЬКО для рейда/босса/титана, чтобы обычные башни не путались с кружками
      if (isAlert) {
        this.fxOver.circle(mx, my, sz + 5 + Math.sin(time * 8) * 2)
          .stroke({ width: 4.0, color: 0x160e26, alpha: 0.72 })
          .stroke({ width: 2.2, color: rm.icon === 'raid' ? 0xffb800 : rm.color, alpha: 0.92 });
      }

      this.fxOver.poly([
        { x: tipX, y: tipY },
        { x: wingLX, y: wingLY },
        { x: backX, y: backY },
        { x: wingRX, y: wingRY },
      ])
        .fill({ color: rm.color, alpha: 0.96 })
        .stroke({ width: 3.4, color: 0x160e26, alpha: 0.95, join: 'round' });

      // Белый блик в центре стрелки для мультяшного объёма
      this.fxOver.circle(mx + cosA * (sz * 0.15), my + sinA * (sz * 0.15), sz * 0.18)
        .fill({ color: 0xffffff, alpha: 0.9 });
    }
  }

  /** Полный сброс эффектов при рестарте забега (боке/снег не трогаем - их перерисует следующий кадр) */
  /** Осколки смерти: разлет с трением, затухание по жизни */
  updateBursts(dt: number): void {
    this.registry.releasePool('burst');
    const drag = Math.max(0, 1 - 3 * dt);
    for (let j = this.bursts.length - 1; j >= 0; j--) {
      const p = this.bursts[j];
      p.life -= dt;
      if (p.life <= 0) { this.bursts.splice(j, 1); continue; }
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const sp = this.registry.makeSprite('burst', p.color, 'add');
      sp.position.set(p.x, p.y);
      sp.scale.set((p.size * 2) / 64);
      sp.alpha = 0.9 * (p.life / p.maxLife);
    }
  }

  reset(): void {
    this.bursts.length = 0;
    this.rings.length = 0;
    this.polys.length = 0;
    this.splats.length = 0;
    this.afterimages.length = 0;
    this.afterimageCd = 0;
    this.dmgLive.length = 0;
    this.dmgPool.releaseAll();
    this.tailKills.length = 0;
    this.tailStrikeTimer = 0;
  }
}
