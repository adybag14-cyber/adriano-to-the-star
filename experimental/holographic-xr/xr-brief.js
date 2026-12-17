import { mountStudy } from './xr-study.js';

const mode = document.body.dataset.xrMode;
const type = mode === 'AR' ? 'immersive-ar' : 'immersive-vr';
const prepare = document.getElementById('xr-prepare');
const enter = document.getElementById('xr-enter');
const overlay = document.getElementById('xr-overlay');
const exit = document.getElementById('xr-exit');
const guidance = document.getElementById('xr-guidance');
const live = document.getElementById('xr-live');
const bearing = document.getElementById('xr-bearing');
const study = document.getElementById('xr-study');
const chartStill = document.getElementById('xr-chart-image');
const still = chartStill || document.getElementById('xr-surface-image');
const controls = document.getElementById(chartStill ? 'xr-chart-controls' : 'xr-surface-controls');
const stillNote = document.getElementById(chartStill ? 'xr-chart-note' : 'xr-surface-note');
let makeManager, current;
let painted;
if (still) {
    try { painted = mountStudy(study, bearing, mode === 'VR'); }
    catch { painted = false; }
} else {
    painted = mountStudy(study, bearing, mode === 'VR');
}
if (!painted) {
    bearing.disabled = true;
    document.querySelector('.xr-key').textContent = '2D canvas is unavailable in this browser.';
}
if (still && controls && stillNote) {
    if (painted) {
        study.hidden = false;
        controls.hidden = false;
        stillNote.hidden = true;
        const resetBearing = chartStill ? document.getElementById('xr-bearing-reset') : null;
        resetBearing?.addEventListener('click', () => {
            if (bearing.valueAsNumber === 0) return;
            bearing.valueAsNumber = 0;
            bearing.dispatchEvent(new Event('input', { bubbles: true }));
        });
    } else {
        const text = stillNote.querySelector('p');
        text.textContent = 'The interactive canvas is unavailable. A fictional still at 0° is available instead.';
        still.addEventListener('load', () => {
            still.hidden = false;
            document.querySelector('.xr-key').textContent = chartStill
                ? 'Synthetic star field · still at 0°'
                : 'Fictional terrain · still at 0°';
        }, { once:true });
        still.addEventListener('error', () => {
            text.textContent = chartStill
                ? 'This browser could not show the interactive chart or load the still. The chart is fictional.'
                : 'This browser could not show the interactive preview or load the still. The terrain is fictional.';
        }, { once:true });
        still.src = still.dataset.stillSrc;
    }
}

// Checking support is separate from the permissioned operation. Even a
// previously granted camera/headset is not opened on navigation or reload.
if (!navigator.xr?.isSessionSupported || !isSecureContext) {
    prepare.hidden = true;
    guidance.textContent = 'Immersive ' + mode + ' is unavailable in this browser. You can still use the illustrated preview.';
} else if (still) {
    prepare.hidden = false;
}
prepare.addEventListener('click', async () => {
    prepare.disabled = true;
    guidance.textContent = 'Checking immersive ' + mode + ' support…';
    try {
        if (!await navigator.xr.isSessionSupported(type)) {
            guidance.textContent = 'This device does not report ' + mode + ' support. Try a compatible browser or use the illustrated preview.';
            return;
        }
        const { XRManager } = await import('./xr-core.js');
        makeManager = report => new XRManager('container',mode,report);
        prepare.hidden = true;
        enter.hidden = false;
        guidance.textContent = mode === 'AR' ?
            'Enter AR to request camera access and detect a surface. Tap when the ring appears.' :
            'Enter VR to request a headset session and view the synthetic landscape. Use the headset menu to exit.';
        enter.focus();
    } catch {
        guidance.textContent = 'Could not prepare the immersive scene. The preview does not need WebXR.';
    } finally {
        prepare.disabled = false;
    }
});

function finish(session, message) {
    if (!current || current.session !== session) return;
    const {manager} = current;
    current = null;
    manager?.dispose();
    live.textContent = '';
    overlay.hidden = true;
    guidance.textContent = message;
    enter.disabled = false;
    enter.focus({preventScroll:true});
}

async function closeActive() {
    const active = current;
    if (!active) return;
    try { await active.session.end(); }
    catch { live.textContent = 'Use the device controls to exit this session.'; }
}

exit.addEventListener('beforexrselect', event => event.preventDefault());
exit.addEventListener('click', closeActive);
window.addEventListener('pagehide', closeActive);
enter.addEventListener('click', async () => {
    if (!makeManager || current || enter.disabled) return;
    enter.disabled = true;
    guidance.textContent = 'Waiting for the device…';
    let session;
    try {
        const features = mode === 'AR' ?
            { requiredFeatures:['hit-test'], optionalFeatures:['dom-overlay'], domOverlay:{root:overlay} } :
            { requiredFeatures:['local-floor'], optionalFeatures:['bounded-floor'] };
        session = await navigator.xr.requestSession(type, features);
        current = {session};
        session.addEventListener('end', () => {
            // The renderer also listens for the end event; let it dispose of
            // the XR layer before destroying the rest of the scene.
            queueMicrotask(() => finish(session, 'Session ended. The illustrated preview is ready.'));
        }, {once:true});
        if (mode === 'AR') overlay.hidden = false;
        current.manager = makeManager(message => {live.textContent = message;});
        await current.manager.start(session);
    } catch {
        if (session) {
            try { await session.end(); } catch { /* It may already be over. */ }
            finish(session, 'Immersive graphics could not start.');
        }
        guidance.textContent = 'The session did not start. Check device support and permissions, or continue with the preview.';
        enter.disabled = false;
    }
});
