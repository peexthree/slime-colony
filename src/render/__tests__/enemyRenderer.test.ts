// Тесты рендера врагов на фейковом реестре спрайтов (Pixi-063 без WebGL):
// проверяем входную анимацию спавна (рост по ageSec), увеличенный масштаб Титана
// и что полный кадр с титаном в фазе входа не падает.
import { describe, it, expect } from 'vitest';
import { Graphics, Container } from 'pixi.js';
import { EnemyRenderer } from '../EnemyRenderer';
import type { EnemyView, RenderState, RenderTextures } from '../views';

interface FakeSprite {
  alpha: number;
  rotation: number;
  visible: boolean;
  tint: number;
  position: { x: number; y: number; set: (x: number, y: number) => void };
  scale: { x: number; y: number; set: (x: number, y?: number) => void };
}

function makeFakeRegistry() {
  const sprites: { kind: string; sp: FakeSprite }[] = [];
  return {
    sprites,
    registry: {
      releasePool: () => {},
      makeSprite: (kind: string, tint: number) => {
        const sp: FakeSprite = {
          alpha: 1,
          rotation: 0,
          visible: true,
          tint,
          position: { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } },
          scale: { x: 1, y: 1, set(x: number, y: number = x) { this.x = x; this.y = y; } },
        };
        sprites.push({ kind, sp });
        return sp;
      },
    },
  };
}

function fakeEnemy(patch: Partial<EnemyView>): EnemyView {
  return {
    x: 100, y: 100, radius: 20, hp: 100, maxHp: 100, flash: 0,
    type: 'grub', elite: null, infected: 0, tail: [],
    ...patch,
  };
}

function renderWith(enemies: EnemyView[]) {
  const { sprites, registry } = makeFakeRegistry();
  const renderer = new EnemyRenderer(
    new Container(),
    new Container(),
    new Graphics(),
    registry as never,
    {} as RenderTextures,
  );
  const state = {
    enemies,
    player: { x: 300, y: 300 },
    cam: { x: 100, y: 100, zoom: 1, worldW: 2000, worldH: 2000 },
    settings: { softFlashes: true },
  } as unknown as RenderState;
  renderer.update(state, 1.5);
  return sprites;
}

describe('EnemyRenderer: входная анимация и Титан', () => {
  it('свежий враг мельче и прозрачнее полностью вошедшего', () => {
    const fresh = renderWith([fakeEnemy({ ageSec: 0.05 })]).find((s) => s.kind === 'enemy')!.sp;
    const settled = renderWith([fakeEnemy({ ageSec: 5 })]).find((s) => s.kind === 'enemy')!.sp;
    expect(fresh.scale.x).toBeLessThan(settled.scale.x);
    expect(fresh.alpha).toBeLessThan(settled.alpha);
  });

  it('титан на входе и в покое рендерится без ошибок и держит масштаб больше обычного врага', () => {
    const titanYoung = renderWith([fakeEnemy({ type: 'boss', titan: true, radius: 48, ageSec: 0.3, skillCd: 0 })]);
    const titanSettled = renderWith([fakeEnemy({ type: 'boss', titan: true, radius: 48, ageSec: 5, skillCd: 0 })]);
    const grub = renderWith([fakeEnemy({ ageSec: 5 })]);
    const titanScale = titanSettled.find((s) => s.kind === 'enemy')!.sp.scale.x;
    const youngScale = titanYoung.find((s) => s.kind === 'enemy')!.sp.scale.x;
    const grubScale = grub.find((s) => s.kind === 'enemy')!.sp.scale.x;
    expect(youngScale).toBeLessThan(titanScale);
    expect(titanScale).toBeGreaterThan(grubScale);
    // оба кадра титана дошли до конца update (пул спрайтов собран)
    expect(titanYoung.length).toBeGreaterThan(0);
    expect(titanSettled.length).toBeGreaterThan(0);
  });
});
