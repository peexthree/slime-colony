# Шкала 9 - ГРИБНЫЕ ТАЙГИ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Поверхность Ξ-9: леса спор высотой в километры, и они поют

## plan - цель и петля шкалы

- Набрать биомассу `1220` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 6260x3521 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #eafff2, ореол #34d399 (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.55.
- Кодекс-арт шкалы: `public/assets/codex/scale-09.webp`.
- Биом-модификатор: тип `wind` (gustPeriod=9, gustDur=2.2, telegraph=0.8, rotPeriod=34, playerFrac=0.3, orbAccel=420).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 6.3 |
| enemyDmgMul | 3.07 |
| enemySizeMul | 2.44 |
| enemySpeedMul | 1.39 |
| playerSpeedMul | 1.59 |
| biomassGoal | 1220 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-09.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[8].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
