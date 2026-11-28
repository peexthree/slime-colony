import type { BioNode } from '../engine/types';
import { NODE_SHIELD_SEC } from '../engine/types';

export interface NodeEnemySnapshot {
  x: number;
  y: number;
  hp: number;
  infected: number;
}

export interface NodeStepResult {
  ownerChanged: BioNode[];
  newlyRaided: BioNode[];
  heldCount: number;
}

/**
 * Обновление захвата био-узлов по удержанию зоны:
 * - Игрок внутри зоны без врагов -> заполняет узел энергией до +1.0 (захват ~3 с)
 * - Игрок и враги в зоне одновременно -> бой за узел (прогресс на паузе)
 * - Игрок снаружи, враги внутри -> рейд: чужой узел откачивается быстро,
 *   ваша башня держится благодаря био-щиту и гарнизонному сопротивлению
 *
 * Баланс удержания: только что захваченная башня получает щит на
 * NODE_SHIELD_SEC секунд (капля энергии не убывает вовсе), дальше одиночный
 * враг лишь медленно точит её, а ощутимый урон наносят 2+ монстра.
 */
export function stepBioNodes(
  nodes: BioNode[],
  player: { x: number; y: number },
  enemies: NodeEnemySnapshot[],
  dt: number,
  captureSpeedMul: number,
  psiWeb: boolean,
): NodeStepResult {
  const ownerChanged: BioNode[] = [];
  const newlyRaided: BioNode[] = [];
  let heldCount = 0;

  const playerChargeRate = 0.34 * captureSpeedMul * (psiWeb ? 1.7 : 1.0);

  for (const n of nodes) {
    const prevRaided = Boolean(n.raided);
    const pDist = Math.hypot(player.x - n.x, player.y - n.y);
    const playerIn = pDist <= n.radius;
    const r2 = n.radius * n.radius;

    let enemyIn = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0 || e.infected > 0) continue;
      const dx = e.x - n.x;
      const dy = e.y - n.y;
      if (dx * dx + dy * dy <= r2) {
        enemyIn++;
      }
    }

    n.playerInside = playerIn;
    n.enemyCount = enemyIn;
    if (n.warnCooldown && n.warnCooldown > 0) {
      n.warnCooldown = Math.max(0, n.warnCooldown - dt);
    }
    if (n.shieldT && n.shieldT > 0) {
      n.shieldT = Math.max(0, n.shieldT - dt);
    }
    const shielded = (n.shieldT ?? 0) > 0;

    let delta = 0;
    if (playerIn && enemyIn === 0) {
      delta = playerChargeRate * dt;
      n.contested = false;
      n.raided = false;
    } else if (playerIn && enemyIn > 0) {
      // Бой в круге: захват приостанавливается, пока враги не выбиты из зоны
      delta = 0;
      n.contested = true;
      n.raided = false;
    } else if (!playerIn && enemyIn > 0) {
      if (shielded) {
        // Био-щит: свежезахваченная башня не сливается, пока щит активен
        delta = 0;
      } else if (n.owner === 1) {
        // Гарнизонное сопротивление: одиночка почти бессильна, толпа эффективнее
        delta = enemyIn === 1 ? -0.05 * dt : -Math.min(0.34, 0.12 + (enemyIn - 2) * 0.06) * dt;
      } else {
        // Чужой/нейтральный узел откачивается быстрее
        const drainRate = Math.min(0.42, 0.14 + (enemyIn - 1) * 0.08);
        delta = -drainRate * dt;
      }
      n.contested = false;
      n.raided = n.owner === 1 || n.capture > 0.15;
    } else {
      n.contested = false;
      n.raided = false;
      if (n.owner === 0 && Math.abs(n.capture) > 0.001) {
        const decay = 0.03 * dt;
        if (Math.abs(n.capture) <= decay) n.capture = 0;
        else n.capture -= Math.sign(n.capture) * decay;
      }
    }

    if (delta !== 0) {
      n.capture = Math.max(-1, Math.min(1, n.capture + delta));
    }

    const prevOwner = n.owner;
    if (n.owner === 0) {
      if (n.capture >= 1) n.owner = 1;
      else if (n.capture <= -1) n.owner = -1;
    } else if (n.owner === 1) {
      if (n.capture <= 0) n.owner = 0;
    } else if (n.owner === -1) {
      if (n.capture >= 0) n.owner = 0;
    }
    if (n.owner === 1 && prevOwner !== 1) {
      n.shieldT = NODE_SHIELD_SEC;
    }

    if (n.owner !== prevOwner) {
      ownerChanged.push(n);
    }
    if (n.raided && !prevRaided && (n.warnCooldown ?? 0) <= 0) {
      n.warnCooldown = 12;
      newlyRaided.push(n);
    }
    if (n.owner === 1) heldCount++;
  }

  return { ownerChanged, newlyRaided, heldCount };
}
