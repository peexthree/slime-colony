# Шкала 6 - КОСТНЫЙ ЛАБИРИНТ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Скелет носителя: остовы рёбер и хрящевые арки

## plan - цель и петля шкалы

- Набрать биомассу `740` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 3283x1847 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #f5f7fa, ореол #e2e8f0 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.66.
- Кодекс-арт шкалы: `public/assets/codex/scale-06.webp`.
- Биом-модификатор: тип `ribs` (count=5, widthFrac=0.085, driftPeriod=26, driftAmpFrac=0.055, enemyMul=1.25, playerMul=0.92).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 4.6 |
| enemyDmgMul | 2.02 |
| enemySizeMul | 1.74 |
| enemySpeedMul | 1.23 |
| playerSpeedMul | 1.34 |
| biomassGoal | 740 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-06.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[5].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
