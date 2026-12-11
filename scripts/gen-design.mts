// Генератор design-контрактов LUMIVORE (Game-as-Code по мотивам OpenGame):
// таблицы шкал и ассетов генерируются из живых данных src/engine/types.ts и public/,
// поэтому документация не расходится с кодом - а --check в CI падает при дрейфе.
//   npm run design          - перегенерировать design/
//   npm run check:design    - только проверка, что коммит совпадает с генератором
// Ручные документы (README.md, modes.md, verification.md) генератор не трогает.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIOME_FX, SCALES, biomeFxCfgForScaleId, worldSize } from '../src/engine/types';
import ru from '../src/i18n/ru.json';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const designDir = path.join(root, 'design');
const checkOnly = process.argv.includes('--check');

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const pad2 = (n: number): string => String(n).padStart(2, '0');
const dict = ru as Record<string, string>;

function biomeFxLine(scaleIdx0: number): string {
  const cfg = biomeFxCfgForScaleId(scaleIdx0 + 1);
  if (!cfg) return 'нет (чистая шкала: только кривая HP/скоростей и палитра)';
  const params = Object.entries(cfg)
    .filter(([k]) => k !== 'kind')
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  return `тип \`${cfg.kind}\` (${params})`;
}

function scalesCsv(): string {
  const header = 'id,name,sub,zoom,enemyHpMul,enemyDmgMul,enemySizeMul,enemySpeedMul,playerSpeedMul,biomassGoal,core,glow,worldW,worldH,biomeFx';
  const rows = SCALES.map((s, idx) => [
    s.id, dict[`scale_${s.id}_name`] ?? '', dict[`scale_${s.id}_sub`] ?? '',
    s.zoom, s.enemyHpMul, s.enemyDmgMul, s.enemySizeMul, s.enemySpeedMul, s.playerSpeedMul,
    s.biomassGoal, hex(s.core), hex(s.glow),
    worldSize(idx).w, worldSize(idx).h,
    biomeFxCfgForScaleId(s.id)?.kind ?? '',
  ].map(csvCell).join(','));
  return [header, ...rows].join('\n') + '\n';
}

function scaleDoc(idx: number): string {
  const s = SCALES[idx];
  const name = dict[`scale_${s.id}_name`] ?? `#${s.id}`;
  const sub = dict[`scale_${s.id}_sub`] ?? '';
  const w = worldSize(idx);
  return `# Шкала ${s.id} - ${name}

> Сгенерировано из SCALES в src/engine/types.ts (npm run design). Правки - только в коде данных, не здесь.

${sub}

## plan - цель и петля шкалы

- Набрать биомассу \`${s.biomassGoal}\` - пробуждается Титан масштаба (src/game/metamorphosis.ts, maybeSpawnTitan).
- Убить Титан - метаморфоз на следующую шкалу; на шкале 15 убийство Титана завершает забег победой (finishRun(true)), дальше - бесконечный Overdrive.
- Размер мира на шкале: ${w.w}x${w.h} (WORLD.step=1.24 от базы 1120x630).

## style - визуальная идентичность

- Палитра игрока: ядро ${hex(s.core)}, ореол ${hex(s.glow)} (синхронно с WGSL-палитрой physarum).
- Целевой зум камеры после метаморфоза: ${s.zoom}.
- Кодекс-арт шкалы: \`public/assets/codex/scale-${pad2(s.id)}.webp\`.
- Биом-модификатор: ${biomeFxLine(idx)}.

## tuning - ручки баланса (источник: SCALES в types.ts)

| Ручка | Значение |
| --- | --- |
| enemyHpMul | ${s.enemyHpMul} |
| enemyDmgMul | ${s.enemyDmgMul} |
| enemySizeMul | ${s.enemySizeMul} |
| enemySpeedMul | ${s.enemySpeedMul} |
| playerSpeedMul | ${s.playerSpeedMul} |
| biomassGoal | ${s.biomassGoal} |

## assets

| Слот | Путь | Fallback |
| --- | --- | --- |
| codex-art | public/assets/codex/scale-${pad2(s.id)}.webp | процедурная палитра шкалы (core/glow) |
| splash | тот же webp (scale-splash) | текстовая плашка без картинки |
| player-palette | SCALES[${idx}].core/glow | дефолт шкалы 1 |

## verification

- Кривые и TTK-коридор: \`src/game/__tests__/balance.test.ts\` (15 шкал, монотонность, TTK босса 4-45 с).
- Трехъярусный баланс забега: \`npm run sim:tiers\` (reference/weak/idle, критерии - src/game/tierCriteria.ts).
- Визуальный контроль шкалы: \`npm run playtest\` (обложка и кадры в scripts/out/playtest/).
`;
}

function walkPublic(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkPublic(p) : [path.relative(root, p).replace(/\\/g, '/')];
  }).sort();
}

/** Рантайм-артефакты без файлов в public/: процедурные спрайты, шейдер, синтез звука.
 *  Зафиксированы здесь один раз, чтобы инвентарь ассетов был полным, а не только public/. */
const RUNTIME_ASSETS: [string, string, string, string][] = [
  ['physarum-shader', 'shader', 'src/shaders/physarum.wgsl', 'WebGL2 fallback (src/engine/WebGL2Sim.ts), затем CPU-fallback'],
  ['player-enemy-sprites', 'sprites', 'src/engine/svgAssets/', 'процедурные Canvas-спрайты (SpritePool)'],
  ['audio-synth', 'audio', 'src/engine/audio.ts (WebAudio)', 'тишина: игра полностью играбельна без звука'],
  ['menu-keyart', 'image', 'public/assets/menu/menu-keyart.webp', 'градиентная подложка меню (CSS)'],
];

function assetsCsv(): string {
  const header = 'slot,kind,path,fallback';
  const pub = walkPublic(path.join(root, 'public')).map((p) => {
    const ext = path.extname(p).slice(1);
    const slot = p.replace(/^public\//, '').replace(/\.[^.]+$/, '').replace(/\//g, '-');
    return [slot, ext, p, 'процедурный/пустой fallback в коде (см. src/engine/svgAssets, audio.ts)'].map(csvCell).join(',');
  });
  const runtime = RUNTIME_ASSETS.map((r) => r.map(csvCell).join(','));
  return [header, ...pub, ...runtime].join('\n') + '\n';
}

function collectOutputs(): Map<string, string> {
  const out = new Map<string, string>();
  out.set(path.join(designDir, 'scales.csv'), scalesCsv());
  out.set(path.join(designDir, 'assets.csv'), assetsCsv());
  SCALES.forEach((_, idx) => {
    out.set(path.join(designDir, 'scales', `scale-${pad2(idx + 1)}.md`), scaleDoc(idx));
  });
  return out;
}

function main(): void {
  const outputs = collectOutputs();
  const drift: string[] = [];
  for (const [file, content] of outputs) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current !== content) drift.push(path.relative(root, file));
    if (!checkOnly) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, 'utf8');
    }
  }
  if (checkOnly) {
    if (drift.length > 0) {
      console.error(`check:design FAIL - design/ расходится с генератором, выполни npm run design:\n  ${drift.join('\n  ')}`);
      process.exit(1);
    }
    console.log(`check:design OK - ${outputs.size} файлов design/ совпадают с генератором`);
    return;
  }
  console.log(`design: перегенерировано файлов: ${outputs.size}${drift.length ? ` (изменено: ${drift.length})` : ''}`);
  const biomeScales = Object.keys(BIOME_FX).length;
  void biomeScales;
}

main();
