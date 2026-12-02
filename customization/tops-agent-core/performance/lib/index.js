import { readFile } from 'node:fs';
import { realpath, statfs } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { promisify } from 'node:util';

export const inject = ['connection'];
const interval = 1000;
const mediaFiles = {
  decode: 'vdec/decode', h264: 'venc/h264', jpeg: 'venc/jpeg',
  post: 'vdec/pp', independent: 'indep_pp',
};

// Preserve missing driver data as null. These fixed paths never come from a request.
const readText = promisify(readFile);
const read = path => readText(path, 'utf8').catch(() => null);
const fields = line => line.trim().split(/\s+/);
const lines = text => text?.trim().split('\n') ?? [];
const round = number => Math.round(number * 10) / 10;

function cpuTicks(text) {
  const ticks = {};
  for (const line of lines(text)) {
    if (!/^cpu\d*\s/.test(line)) break;
    const [name, ...values] = fields(line);
    const times = values.slice(0, 8).map(Number);
    ticks[name] = { total: times.reduce((sum, time) => sum + time, 0), idle: times[3] + times[4] };
  }
  return ticks;
}
function cpuLoad(now, prev) {
  if (!prev || !now) return null;
  const total = now.total - prev.total, idle = now.idle - prev.idle;
  return total > 0 && idle >= 0 && idle <= total ? round(100 * (1 - idle / total)) : null;
}
function memory(text) {
  const values = Object.fromEntries(Array.from((text ?? '').matchAll(/^(MemTotal|MemAvailable|SwapTotal|SwapFree):\s+(\d+) kB$/gm), m => [m[1], Number(m[2]) * 1024]));
  if (!(values.MemTotal > 0 && values.MemAvailable >= 0)) return null;
  return { total: values.MemTotal, available: values.MemAvailable, used: values.MemTotal - values.MemAvailable,
    swapUsed: values.SwapTotal - values.SwapFree, swapTotal: values.SwapTotal };
}
function networkCounters(text) {
  if (text === null) return null;
  const links = {};
  for (const line of lines(text)) {
    const parts = line.match(/^\s*([^\s:]+):\s*(.*)$/);
    if (!parts || parts[1] === 'lo') continue;
    const counters = fields(parts[2]).map(Number);
    if (counters.length >= 16) links[parts[1]] = [counters[0], counters[8]];
  }
  return links;
}
function mediaChannel(text) {
  if (text === null) return null;
  const records = lines(text).filter(line => line && !line.trim().startsWith('#'));
  // Each driver row has a PID and FPS. An empty table contains no FPS observation.
  if (!records.length) return { reports: 0, channels: 0, fps: null };
  const rates = records.map(line => /^\s*\d+\s+([\d.]+)\s*$/.exec(line)).map(match => match ? Number(match[1]) : NaN);
  if (rates.some(rate => !Number.isFinite(rate))) return null;
  return { reports: records.length, channels: records.length, fps: round(rates.reduce((sum, n) => sum + n, 0)) };
}
async function rootDisk() {
  const mount = lines(await read('/proc/self/mountinfo')).map(fields).find(row => row[4] === '/');
  if (!mount || !/^\d+:\d+$/.test(mount[2])) return null;
  const path = await realpath('/sys/dev/block/' + mount[2]).catch(() => null);
  if (!path) return null;
  return basename(await read(path + '/partition') === null ? path : dirname(path));
}
function diff(now, before, seconds) {
  return Number.isFinite(now) && Number.isFinite(before) && now >= before && seconds > 0 ? (now - before) / seconds : null;
}

export function createSampler() {
  let last, inFlight, drive;
  async function sample() {
    const time = performance.now();
    if (drive === undefined) drive = await rootDisk();
    const [cpu, mem, npu, net, disk, fs, temp, clock, ...rates] = await Promise.all([
      read('/proc/stat'), read('/proc/meminfo'), read('/sys/kernel/debug/viplite/dev0/avg_utilization'),
      read('/proc/net/dev'), drive && read('/sys/block/' + drive + '/stat'), statfs('/').catch(() => null),
      read('/sys/class/thermal/thermal_zone0/temp'), read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq'),
      ...Object.values(mediaFiles).map(path => read('/proc/umap/' + path + '/frame_rate')),
    ]);
    const ticks = cpuTicks(cpu), links = networkCounters(net);
    const io = disk?.trim() ? fields(disk).map(Number) : [];
    const bytes = [io[2] * 512, io[6] * 512];
    const seconds = (time - (last?.time ?? time)) / 1000;
    const prev = seconds < 12 ? last : null;
    const cores = Array.from((npu ?? '').matchAll(/Core(\d+) Average Utilization\s*=\s*(\d+(?:\.\d+)?)%/g),
      m => ({ id: Number(m[1]), percent: Number(m[2]) })).filter(core => core.percent <= 100);
    const data = {
      stamp: Date.now(),
      cpu: { percent: cpuLoad(ticks.cpu, prev?.ticks.cpu),
        cores: Object.keys(ticks).filter(key => key !== 'cpu').map(key => ({ name:key, percent:cpuLoad(ticks[key], prev?.ticks[key]) })),
        temperature: temp?.trim() ? Number(temp.trim()) / 1000 : null, mhz: clock?.trim() ? Number(clock.trim()) / 1000 : null },
      memory: memory(mem), npu: { cores },
      media: Object.fromEntries(Object.keys(mediaFiles).map((key, i) => [key, mediaChannel(rates[i])])),
      network: links && Object.entries(links).map(([name, pair]) => ({ name,
        rx: diff(pair[0], prev?.links?.[name]?.[0], seconds), tx: diff(pair[1], prev?.links?.[name]?.[1], seconds) })),
      storage: { device: drive, used: fs && (fs.blocks - fs.bfree) * fs.bsize, total: fs && fs.blocks * fs.bsize,
        available: fs && fs.bavail * fs.bsize, read: diff(bytes[0], prev?.bytes[0], seconds), write: diff(bytes[1], prev?.bytes[1], seconds) },
    };
    last = { time, ticks, links, bytes, data };
    return data;
  }
  return () => {
    if (last && performance.now() - last.time < interval) return Promise.resolve(last.data);
    if (!inFlight) inFlight = sample().finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
export function apply(ctx) {
  const snapshot = createSampler();
  ctx.connection.fetch.register({
    path: '/api/tops.performance', methods: ['GET'], requestBody: 'buffered',
    fetch: async () => Response.json(await snapshot(), { headers: { 'Cache-Control': 'no-store' } }),
  });
}
