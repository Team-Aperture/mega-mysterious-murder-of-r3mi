import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cinzel/900.css';
import '@fontsource/special-elite/400.css';
import './ui/base.css';
import './ui/game.css';

/**
 * Routes:
 *   (default)          the game: title screen, then Kapitel 0
 *   ?lab               Figurenlabor: every character, clip and expression (see dev/lab.ts)
 *   ?dev=model&c=…     model viewer for deterministic pictures (see dev/viewer.ts)
 *   ?dev=set           cabin viewer (see dev/setViewer.ts)
 *   ?q=low|mid|high    force a quality tier
 *   ?speed=4           run the game clock faster (tests)
 *   ?phase=secret      start at a phase of the chapter: board, meet, secret, report, investigate, case
 * The 2D prototype of the first Chapter 0 lives on its own page: classic/
 */
const params = new URLSearchParams(location.search);
const ui = document.getElementById('ui')!;
const stageEl = document.getElementById('stage')!;

/** Until the 3D chapter is complete, the default page forwards to the 2D prototype. */
const RELAUNCH_READY = false;

async function boot(): Promise<void> {
  const dev = params.get('dev');
  if (dev === 'model') {
    const { startViewer } = await import('./dev/viewer');
    await startViewer(stageEl, params);
    return;
  }
  if (dev === 'set') {
    const { startSetViewer } = await import('./dev/setViewer');
    await startSetViewer(stageEl, params);
    return;
  }
  if (params.has('lab')) {
    const { startLab } = await import('./dev/lab');
    await startLab(stageEl, ui, params);
    return;
  }
  if (!RELAUNCH_READY && !params.has('next')) {
    location.replace(`./classic/${location.search}`);
    return;
  }
  const { startGame } = await import('./play/boot');
  await startGame(stageEl, ui, params);
}

boot().catch((err) => {
  console.error(err);
  ui.innerHTML = `<pre style="color:#ff6f61;padding:16px;white-space:pre-wrap">${String(err?.stack ?? err)}</pre>`;
});
