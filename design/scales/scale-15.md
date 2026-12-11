# Шкала 15 - ФРАКТАЛ БЕСКОНЕЧНОСТИ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Метаматематика: выход за пределы биологии

## plan - цель и петля шкалы

- Набрать биомассу `2450` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 22757x12801 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #f4ecff, ореол #a86bff (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.45.
- Кодекс-арт шкалы: `public/assets/codex/scale-15.webp`.
- Биом-модификатор: тип `tide` (period=8, dur=1.5, telegraph=1, speedMul=1.3).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 8.8 |
| enemyDmgMul | 7.1 |
| enemySizeMul | 3.9 |
| enemySpeedMul | 1.77 |
| playerSpeedMul | 2.26 |
| biomassGoal | 2450 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-15.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[14].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
