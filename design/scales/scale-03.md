# Шкала 3 - КРОВЕНОСНЫЙ ТРАКТ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Ткань носителя: пульсирующие стенки сосуда

## plan - цель и петля шкалы

- Набрать биомассу `350` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 1722x969 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #eafff4, ореол #57e6a9 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.84.
- Кодекс-арт шкалы: `public/assets/codex/scale-03.webp`.
- Биом-модификатор: тип `flow` (pulseHz=1.2, rotPeriod=90, playerFrac=0.22, enemyFrac=0.3).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 2 |
| enemyDmgMul | 1.33 |
| enemySizeMul | 1.25 |
| enemySpeedMul | 1.08 |
| playerSpeedMul | 1.12 |
| biomassGoal | 350 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-03.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[2].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
