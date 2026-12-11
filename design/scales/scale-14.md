# Шкала 14 - ИОНОСФЕРА

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Разрыв неба: авроральные бури переписывают ДНК всего живого

## plan - цель и петля шкалы

- Набрать биомассу `2220` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 18353x10323 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #fdeaff, ореол #f0abfc (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.46.
- Кодекс-арт шкалы: `public/assets/codex/scale-14.webp`.
- Биом-модификатор: нет (чистая шкала: только кривая HP/скоростей и палитра).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 8.4 |
| enemyDmgMul | 6.17 |
| enemySizeMul | 3.75 |
| enemySpeedMul | 1.7 |
| playerSpeedMul | 2.13 |
| biomassGoal | 2220 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-14.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[13].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
