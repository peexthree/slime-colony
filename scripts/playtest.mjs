// Headless-плейтест LUMIVORE в настоящем Chrome (puppeteer-core + системный Chrome,
// браузер не скачивается). Аналог openmotion_game_playtest/cover/trailer у OpenGame:
//   npm run playtest -- [--seconds 12] [--baseurl http://127.0.0.1:4173] [--chrome путь] [--skip-video]
// Что делает:
// 1) поднимает vite dev-сервер (или берет --baseurl, только localhost), открывает игру;
// 2) кликает «Начать забег», водит мышь (прицел) и WASD, снимает паузы прокачки кликом в #cards;
// 3) пишет кадры раз в секунду в scripts/out/playtest/frames, кадр середины - cover-1280x720.png;
// 4) собирает trailer.mp4 из кадров через ffmpeg (есть - ок, нет - честный пропуск в отчете);
// 5) проверяет мобильный вьюпорт 390x844 на горизонтальный перелив;
// 6) падает с кодами: 2 - инфраструктура, 3 - ошибки консоли/страницы, 4 - игра не стартовала, 5 - перелив.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'scripts', 'out', 'playtest');
const framesDir = path.join(outDir, 'frames');

function parseArgs(argv) {
  const args = { seconds: 12, baseurl: null, chrome: null, skipVideo: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--seconds') { args.seconds = Number(v); if (!Number.isFinite(args.seconds) || args.seconds < 3) failUsage(); i++; }
    else if (k === '--baseurl') { args.baseurl = v; i++; }
    else if (k === '--chrome') { args.chrome = v; i++; }
    else if (k === '--skip-video') { args.skipVideo = true; }
    else failUsage();
  }
  return args;
}
function failUsage() {
  console.error('Использование: npm run playtest -- [--seconds 12] [--baseurl http://127.0.0.1:4173] [--chrome путь] [--skip-video]');
  process.exit(2);
}

/** SSRF-гард: ходим только в http(s) и только в локальные хосты, внешних URL здесь быть не должно */
function assertLocalUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { console.error(`playtest: невалидный --baseurl "${raw}"`); process.exit(2); }
  const local = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  if (!['http:', 'https:'].includes(u.protocol) || !local) {
    console.error(`playtest: --baseurl разрешен только для localhost (получен хост "${u.hostname}")`);
    process.exit(2);
  }
  return u.origin;
}

function resolveChrome(explicit) {
  const candidates = [
    explicit,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  console.error('playtest: Chrome не найден. Укажи путь через --chrome или CHROME_PATH.');
  process.exit(2);
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return true;
    } catch { /* сервер еще поднимается */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const chromePath = resolveChrome(args.chrome);
  fs.mkdirSync(framesDir, { recursive: true });

  let vite = null;
  let url = args.baseurl ? assertLocalUrl(args.baseurl) : 'http://127.0.0.1:4173';
  if (!args.baseurl) {
    const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
    vite = spawn(process.execPath, [viteBin, '--port', '4173', '--strictPort', '--host', '127.0.0.1'], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    });
    vite.stderr.on('data', (d) => process.stderr.write(`[vite] ${d}`));
    if (!(await waitForHttp(url, 30_000))) {
      console.error('playtest: vite dev-сервер не поднялся за 30 с');
      vite.kill();
      process.exit(2);
    }
  } else if (!(await waitForHttp(url, 10_000))) {
    console.error(`playtest: по --baseurl ${url} никто не отвечает`);
    process.exit(2);
  }

  let puppeteer;
  try { puppeteer = await import('puppeteer-core'); }
  catch { console.error('playtest: puppeteer-core не установлен (npm install)'); vite?.kill(); process.exit(2); }

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  let browser;
  const report = { url, chromePath, seconds: args.seconds, frames: 0, cover: null, trailer: null, mobile: null, errors: {} };
  let exitCode = 0;
  try {
    browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true,
      args: [
        '--mute-audio',
        '--enable-unsafe-webgpu',
        '--use-angle=swiftshader',
        '--window-size=1280,760',
      ],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('requestfailed', (r) => {
      // Падения шрифтов/CDN не валим: критичны только запросы самого приложения
      if (new URL(r.url()).origin === new URL(url).origin) failedRequests.push(`${r.url()} (${r.failure()?.errorText ?? '?'})`);
    });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60_000 });
    await page.waitForSelector('#intro-start', { visible: true, timeout: 30_000 });
    await page.screenshot({ path: path.join(framesDir, 'frame-000.png') });
    report.frames++;

    await page.click('#intro-start');
    await sleep(1500);

    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
    const startedAt = Date.now();
    let frameIdx = 1;
    let midFrame = null;
    // Headless на swiftshader рендерит медленно: игровое время отстает от реального,
    // поэтому кроме секунд держим минимум кадров для трейлера (потолок - тройное окно).
    while (Date.now() - startedAt < args.seconds * 1000
      || (report.frames < 9 && Date.now() - startedAt < args.seconds * 3000)) {
      const t = (Date.now() - startedAt) / 1000;
      // Лиссажу-прицел: мышь ведет тело, WASD-цикл добавляет движение
      await page.mouse.move(640 + Math.sin(t * 0.7) * 380, 360 + Math.cos(t * 1.1) * 200);
      const key = keys[Math.floor(t) % keys.length];
      await page.keyboard.down(key);
      await sleep(300);
      await page.keyboard.up(key);
      // Окно прокачки ставит паузу - кликаем первую карточку, чтобы забег жил дальше
      await page.evaluate(() => {
        const up = document.getElementById('upgrade');
        const cards = document.getElementById('cards');
        if (up && cards && cards.children.length > 0 && getComputedStyle(up).display !== 'none' && up.offsetParent !== null) {
          cards.children[0].click();
        }
      });
      const framePath = path.join(framesDir, `frame-${String(frameIdx).padStart(3, '0')}.png`);
      await page.screenshot({ path: framePath });
      if (!midFrame && t >= args.seconds / 2) midFrame = framePath;
      report.frames++;
      frameIdx++;
      await sleep(700);
    }
    const gameplay = await page.evaluate(() => ({
      phase: document.getElementById('stage')?.dataset.phase ?? null,
      timer: document.getElementById('timer')?.textContent?.trim() ?? null,
      kills: document.getElementById('kills')?.textContent?.trim() ?? null,
    }));
    report.gameplay = gameplay;
    const gameStarted = gameplay.phase === 'playing' || gameplay.phase === 'paused'
      || (gameplay.timer && gameplay.timer !== '00:00');
    if (!gameStarted) {
      console.error(`playtest: игра не стартовала (phase=${gameplay.phase}, timer=${gameplay.timer})`);
      exitCode = 4;
    }

    const coverSrc = midFrame ?? path.join(framesDir, 'frame-001.png');
    const coverPath = path.join(outDir, 'cover-1280x720.png');
    fs.copyFileSync(coverSrc, coverPath);
    report.cover = coverPath;

    // Мобильная проверка: 390x844 на отдельной странице (смена isMobile-вьюпорта
    // на той же странице перезагружает ее в меню и прячет настоящий HUD)
    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await mobilePage.goto(url, { waitUntil: 'networkidle2', timeout: 60_000 });
    await mobilePage.waitForSelector('#intro-start', { visible: true, timeout: 30_000 });
    await mobilePage.click('#intro-start');
    await sleep(2500);
    await mobilePage.screenshot({ path: path.join(outDir, 'mobile-390x844.png') });
    const overflow = await mobilePage.evaluate(() => ({
      innerWidth: window.innerWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body?.scrollWidth ?? 0,
    }));
    await mobilePage.close();
    report.mobile = overflow;
    if (overflow.docScrollWidth > overflow.innerWidth + 2 || overflow.bodyScrollWidth > overflow.innerWidth + 2) {
      console.error(`playtest: мобильный перелив ${JSON.stringify(overflow)}`);
      exitCode = exitCode || 5;
    }

    if (!args.skipVideo) {
      const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
      if (ffmpeg.status === 0) {
        const trailerPath = path.join(outDir, 'trailer.mp4');
        const res = spawnSync('ffmpeg', [
          '-y', '-framerate', '1', '-i', path.join(framesDir, 'frame-%03d.png'),
          '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p',
          '-c:v', 'libx264', '-movflags', '+faststart', trailerPath,
        ], { encoding: 'utf8' });
        if (res.status === 0 && fs.existsSync(trailerPath) && fs.statSync(trailerPath).size > 10_000) {
          report.trailer = trailerPath;
        } else {
          console.error('playtest: ffmpeg не собрал трейлер, кадры лежат в frames/ (см. stderr выше)');
          process.stderr.write(res.stderr ?? '');
        }
      } else {
        console.error('playtest: ffmpeg не найден в PATH - трейлер пропущен, кадры в frames/');
      }
    }
  } catch (e) {
    console.error(`playtest: инфраструктурная ошибка - ${e?.message ?? e}`);
    exitCode = exitCode || 2;
  } finally {
    await browser?.close().catch(() => {});
    vite?.kill();
  }

  report.errors = { consoleErrors, pageErrors, failedRequests };
  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    console.error(`playtest: ошибки консоли=${consoleErrors.length} страницы=${pageErrors.length} запросов=${failedRequests.length}`);
    for (const e of [...consoleErrors.slice(0, 5), ...pageErrors.slice(0, 5), ...failedRequests.slice(0, 5)]) console.error(`  - ${e}`);
    if (!exitCode) exitCode = 3;
  }

  fs.writeFileSync(path.join(outDir, 'playtest-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('');
  console.log(`playtest: кадров=${report.frames} cover=${report.cover ?? '-'} trailer=${report.trailer ?? 'пропущен'} mobile=${JSON.stringify(report.mobile)} gameplay=${JSON.stringify(report.gameplay)}`);
  console.log(`playtest: отчет ${path.join(outDir, 'playtest-report.json')} (код выхода ${exitCode})`);
  process.exit(exitCode);
}

main();
