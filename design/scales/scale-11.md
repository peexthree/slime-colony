# Шкала 11 - КОНТИНЕНТАЛЬНЫЙ РАЗЛОМ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Кора полушария: магма обнажила память планеты

## plan - цель и петля шкалы

- Набрать биомассу `1590` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 9626x5414 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #fff1e0, ореол #ff8a3d (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.5.
- Кодекс-арт шкалы: `public/assets/codex/scale-11.webp`.
- Биом-модификатор: нет (чистая шкала: только кривая HP/скоростей и палитра).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 7.2 |
| enemyDmgMul | 4.06 |
| enemySizeMul | 3.06 |
| enemySpeedMul | 1.51 |
| playerSpeedMul | 1.79 |
| biomassGoal | 1590 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-11.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[10].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
