# Шкала 10 - РЖАВЫЕ ДЮНЫ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Окисленные пустоши: железо мёртвых кораблей колонизаторов

## plan - цель и петля шкалы

- Набрать биомассу `1400` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 7763x4367 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #fff0e2, ореол #f97316 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.52.
- Кодекс-арт шкалы: `public/assets/codex/scale-10.webp`.
- Биом-модификатор: нет (чистая шкала: только кривая HP/скоростей и палитра).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 6.8 |
| enemyDmgMul | 3.53 |
| enemySizeMul | 2.73 |
| enemySpeedMul | 1.45 |
| playerSpeedMul | 1.69 |
| biomassGoal | 1400 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-10.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[9].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
