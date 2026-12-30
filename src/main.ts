import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cinzel/900.css';
import '@fontsource/special-elite/400.css';
import './ui/base.css';

/**
 * Routes:
 *   (default)          the game
 *   ?dev=model&c=…     model viewer (see dev/viewer.ts)
 *   ?dev=set           cabin viewer (see dev/setViewer.ts)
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
  if (!RELAUNCH_READY && !params.has('next')) {
    location.replace(`./classic/${location.search}`);
    return;
  }
  ui.textContent = 'Der neue Flug 303 wird gerade gebaut.';
}

boot().catch((err) => {
  console.error(err);
  ui.innerHTML = `<pre style="color:#ff6f61;padding:16px;white-space:pre-wrap">${String(err?.stack ?? err)}</pre>`;
});
