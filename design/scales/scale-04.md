# Шкала 4 - ЛИМФАТИЧЕСКИЙ ПРИЛИВ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Лимфа носителя: белёсые реки несут чужаков к фильтрам

## plan - цель и петля шкалы

- Набрать биомассу `470` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 2135x1201 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #e9fbff, ореол #38bdf8 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.77.
- Кодекс-арт шкалы: `public/assets/codex/scale-04.webp`.
- Биом-модификатор: нет (чистая шкала: только кривая HP/скоростей и палитра).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 2.8 |
| enemyDmgMul | 1.53 |
| enemySizeMul | 1.4 |
| enemySpeedMul | 1.13 |
| playerSpeedMul | 1.19 |
| biomassGoal | 470 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-04.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[3].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
