import { Assets, AudioPlayer } from '../src/index.js';
import type { AudioLease } from '../src/index.js';
const assets = new Assets(),
  player = new AudioPlayer();
const leaseOwners: AudioLease[] = [];
const controller = new AbortController();
const node = <T extends HTMLElement>(id: string) => {
  const n = document.querySelector<T>(id);
  if (!n) throw new Error(`Missing ${id}`);
  return n;
};
const status = node('#status'),
  load = node<HTMLButtonElement>('#load');
const report = (error: unknown) => {
  status.textContent = error instanceof Error ? error.message : String(error);
};
load.addEventListener('click', () => {
  load.disabled = true;
  void (async () => {
    await player.unlock();
    const url = new URL(
      '../examples/assets/audio/pulse-placeholder.wav',
      document.baseURI,
    );
    const results = await Promise.allSettled(
      [0, 1].map(async () => {
        const lease = await assets.acquireAudio(url, player.context, {
          signal: controller.signal,
        });
        leaseOwners.push(lease);
        return lease;
      }),
    );
    for (const r of results) if (r.status === 'rejected') throw r.reason;
    status.textContent = `Loaded twice, shared decoded buffer: ${leaseOwners[0]!.buffer === leaseOwners[1]!.buffer}. Ready.`;
    for (const id of ['pulse', 'overlap', 'stop'])
      node<HTMLButtonElement>(`#${id}`).disabled = false;
  })().catch((error) => {
    leaseOwners.forEach((l) => l.dispose());
    leaseOwners.length = 0;
    load.disabled = false;
    report(error);
  });
});
const play = () => {
  player.play(leaseOwners[0]!.buffer, {
    volume: node<HTMLInputElement>('#volume').valueAsNumber,
  });
};
node('#pulse').addEventListener('click', play);
node('#overlap').addEventListener('click', () => {
  for (let i = 0; i < 4; i++) play();
  status.textContent = `Active voices: ${player.activeVoices}`;
});
node('#stop').addEventListener('click', () => {
  player.stopAll();
  status.textContent = `Active voices: ${player.activeVoices}`;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) player.stopAll();
});
window.addEventListener(
  'pagehide',
  () => {
    controller.abort();
    leaseOwners.forEach((l) => l.dispose());
    assets.dispose();
    void player.close().catch(report);
  },
  { once: true },
);
