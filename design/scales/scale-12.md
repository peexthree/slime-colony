# Шкала 12 - ПОЛЯРНЫЙ ЩИТ

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

Ледяная мантия: мерзлота хранит цивилизации прошлого

## plan - цель и петля шкалы

- Набрать биомассу `1790` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: 11936x6714 (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро #eaf7ff, ореол #7dd3fc (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: 0.48.
- Кодекс-арт шкалы: `public/assets/codex/scale-12.webp`.
- Биом-модификатор: тип `slick` (accel=3.6, dashAccelMul=2.2, kbDecayMul=1.6).

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | 7.6 |
| enemyDmgMul | 4.67 |
| enemySizeMul | 3.42 |
| enemySpeedMul | 1.57 |
| playerSpeedMul | 1.9 |
| biomassGoal | 1790 |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-12.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[11].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: `src/game/__tests__/balance.test.ts` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: `npm run sim:tiers` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: `npm run playtest` (обложка и кадры в scripts/out/playtest/).
