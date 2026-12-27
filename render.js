/**
 * Final MP4 renderer for Google Colab / Linux (Vite + Three.js + Playwright + FFmpeg).
 * Set FPS = 60 for 60fps or keep FPS = 30 for faster Colab rendering.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const OUT_MP4 = path.join(ROOT, 'final_3d_explainer.mp4');
const TIMELINE = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'timeline.json'), 'utf8'));
const FPS = 30;
const TOTAL_FRAMES = Math.round(TIMELINE.duration * FPS);

const audioCandidate = ['voiceover.mp3', 'voiceover.wav', 'voiceover.m4a']
  .map((n) => path.join(ROOT, n))
  .find((p) => fs.existsSync(p));

const viteBin = path.join(ROOT, 'node_modules', '.bin', 'vite');
const vite = spawn(viteBin, ['--port', '4174', '--host', '127.0.0.1'], {
  cwd: ROOT,
  stdio: 'ignore',
});

for (let i = 0; i < 40; i++) {
  try {
    const res = await fetch('http://127.0.0.1:4174/');
    if (res.ok) break;
  } catch {
    // Wait for Vite dev server
  }
  await new Promise((r) => setTimeout(r, 500));
}

try {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto('http://127.0.0.1:4174/?render=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.seekTo === 'function');

  const ffArgs = ['-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', String(FPS), '-i', '-'];
  if (audioCandidate) ffArgs.push('-i', audioCandidate);
  ffArgs.push('-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p');
  if (audioCandidate) ffArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
  ffArgs.push(OUT_MP4);

  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    await page.evaluate((sec) => window.seekTo(sec), frame / FPS);
    const jpg = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(jpg)) {
      await new Promise((res) => ff.stdin.once('drain', res));
    }
    if (frame % 150 === 0 || frame === TOTAL_FRAMES - 1) {
      console.log(`Progress: ${frame + 1}/${TOTAL_FRAMES} (${Math.round(((frame + 1) / TOTAL_FRAMES) * 100)}%)`);
    }
  }
  ff.stdin.end();

  await new Promise((res, rej) => {
    ff.on('exit', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`))));
  });
  await browser.close();
  console.log('Rendered:', OUT_MP4);
} finally {
  vite.kill('SIGTERM');
}
