# Шкала 8 - ВЫДОХ НОСИТЕЛЯ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Наружу: с выдохом организм покидает тело и видит звёзды Ξ-9

## plan - цель и петля шкалы

- Набрать биомассу `1050` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 5049x2840 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #fff6e0, ореол #fbbf24 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.58.
- Кодекс-арт шкалы: `public/assets/codex/scale-08.webp`.
- Биом-модификатор: нет (чистая шкала: только кривая HP/скоростей и палитра).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 5.8 |
| enemyDmgMul | 2.67 |
| enemySizeMul | 2.18 |
| enemySpeedMul | 1.33 |
| playerSpeedMul | 1.5 |
| biomassGoal | 1050 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-08.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[7].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
