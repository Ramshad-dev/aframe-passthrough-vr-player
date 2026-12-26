import { El } from '../elems.js';
import { C_VID_STATE, detachHls, isWebRtcSource } from '../components/VideoState.js';

const WEBRTC_OFFER_URL = './screen/webrtc/offer';
const WEBRTC_ANSWER_URL = './screen/webrtc/answer';
const WEBRTC_ICE_URL = './screen/webrtc/ice_servers';

let pc = null;
let sessionId = 0;
let starting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let unmuteCleanup = null;

function isCurrentWebRtcSource() {
    if (!El.videoState) return false;
    const current = El.videoState.getAttribute(C_VID_STATE) || {};
    return isWebRtcSource(current.src);
}

function setBusy(busy) {
    if (!El.videoState) return;
    const current = El.videoState.getAttribute(C_VID_STATE) || {};
    El.videoState.setAttribute(C_VID_STATE, {
        src: current.src ?? '',
        fileName: current.fileName ?? 'screenshare-webrtc',
        _webrtcBusy: busy,
    });
}

function cancelReconnect() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function cleanupUnmute() {
    if (unmuteCleanup) {
        unmuteCleanup();
        unmuteCleanup = null;
    }
}

function armUnmuteOnGesture() {
    cleanupUnmute();
    const unlock = () => {
        if (!El.video || !isCurrentWebRtcSource()) return;
        if (El.video.muted) {
            El.video.muted = false;
            const p = El.video.play();
            if (p && p.catch) p.catch(() => {});
        }
        if (!El.video.muted) cleanupUnmute();
    };
    const opts = { capture: true, passive: true };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
        document.addEventListener(ev, unlock, opts);
    }
    unmuteCleanup = () => {
        for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
            document.removeEventListener(ev, unlock, opts);
        }
    };
}

async function playStream() {
    if (!El.video) return;
    El.video.muted = false;
    try {
        await El.video.play();
        cleanupUnmute();
        return;
    } catch (e) {
        console.warn('WebRTC autoplay with sound blocked; retrying muted', e);
    }
    El.video.muted = true;
    try {
        await El.video.play();
        // Restore sound on the next user gesture (Chrome requires activation).
        armUnmuteOnGesture();
    } catch (e) {
        console.warn('WebRTC muted autoplay failed', e);
    }
}

export function detachWebRtc(opts = {}) {
    sessionId++;
    starting = false;
    cancelReconnect();
    if (!opts.keepRetry) reconnectAttempts = 0;
    cleanupUnmute();
    if (pc) {
        try { pc.ontrack = null; pc.oniceconnectionstatechange = null; pc.close(); } catch (e) {}
        pc = null;
    }
    if (El.video) {
        try {
            El.video.pause();
            El.video.srcObject = null;
        } catch (e) {}
    }
    setBusy(false);
}

async function fetchJSON(url, init) {
    const res = await fetch(url, init);
    if (!res.ok) {
        let msg = `${res.status} ${res.statusText}`;
        try {
            const t = await res.text();
            if (t) msg = t;
        } catch (e) {}
        throw new Error(`WebRTC signaling error from ${url}: ${msg}`);
    }
    if (res.status === 204) return null;
    return res.json();
}

async function getIceServers() {
    try {
        const data = await fetchJSON(WEBRTC_ICE_URL);
        return (data && data.iceServers) ? data.iceServers : [];
    } catch (e) {
        return [{ urls: ['stun:stun.l.google.com:19302'] }];
    }
}

async function getOffer() {
    const data = await fetchJSON(WEBRTC_OFFER_URL);
    if (!data || typeof data.sdp !== 'string' || !data.sdp.length) {
        throw new Error('WebRTC offer is empty');
    }
    if (data.type && data.type !== 'offer') {
        throw new Error(`WebRTC offer type is ${data.type}, expected offer`);
    }
    return data;
}

async function postAnswer(sdp) {
    await fetchJSON(WEBRTC_ANSWER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'answer', sdp }),
    });
}

function waitForIceGathering(conn) {
    if (conn.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            conn.removeEventListener('icegatheringstatechange', check);
            resolve();
        }, 2000);
        function check() {
            if (conn.iceGatheringState === 'complete') {
                clearTimeout(timeout);
                conn.removeEventListener('icegatheringstatechange', check);
                resolve();
            }
        }
        conn.addEventListener('icegatheringstatechange', check);
    });
}

function scheduleReconnect(reason) {
    if (reconnectTimer || !isCurrentWebRtcSource()) return;
    if (reconnectAttempts >= 5) {
        console.error('WebRTC reconnect attempts exhausted:', reason);
        return;
    }
    const delay = Math.min(800 * Math.pow(2, reconnectAttempts), 8000);
    reconnectAttempts++;
    console.warn(`WebRTC reconnect (${reason}) attempt ${reconnectAttempts} in ${delay}ms`);
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (isCurrentWebRtcSource()) attachWebRtcToVideo();
    }, delay);
}

async function startWebRtcSession() {
    if (!El.video || starting) return;

    detachWebRtc({ keepRetry: true });
    starting = true;
    const mySession = sessionId;
    const stillActive = () => mySession === sessionId && isCurrentWebRtcSource();

    try {
        try { detachHls(); } catch (e) {}
        try {
            El.video.pause();
            El.video.removeAttribute('src');
            El.video.load();
        } catch (e) {}

        setBusy(true);

        const offer = await getOffer();
        const iceServers = await getIceServers();
        if (!stillActive()) return;

        const conn = new RTCPeerConnection({ iceServers });
        pc = conn;
        let disconnectedTimer = null;

        conn.oniceconnectionstatechange = () => {
            if (pc !== conn || !stillActive()) return;
            const st = conn.iceConnectionState;
            console.log('WebRTC ICE state:', st);
            if (st === 'connected' || st === 'completed') {
                if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
                reconnectAttempts = 0;
                setBusy(false);
            } else if (st === 'disconnected') {
                if (!disconnectedTimer) {
                    disconnectedTimer = setTimeout(() => {
                        disconnectedTimer = null;
                        if (pc === conn && stillActive()) scheduleReconnect('ICE disconnected');
                    }, 5000);
                }
            } else if (st === 'failed' || st === 'closed') {
                if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
                if (st === 'failed') scheduleReconnect('ICE failed');
                else setBusy(false);
            }
        };

        conn.ontrack = (event) => {
            if (pc !== conn || !stillActive()) return;
            const stream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
            El.video.srcObject = stream;
            playStream();
            if (El.videoState) {
                const current = El.videoState.getAttribute(C_VID_STATE) || {};
                El.videoState.setAttribute(C_VID_STATE, {
                    src: current.src ?? '',
                    fileName: current.fileName ?? 'screenshare (webrtc)',
                    _webrtcBusy: false,
                });
            }
        };

        await conn.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: offer.sdp }));
        const answer = await conn.createAnswer();
        await conn.setLocalDescription(answer);
        await waitForIceGathering(conn);
        if (!stillActive()) return;

        const local = conn.localDescription;
        if (!local || !local.sdp) throw new Error('Failed to create local SDP answer');
        await postAnswer(local.sdp);
    } catch (e) {
        if (pc && mySession === sessionId) detachWebRtc({ keepRetry: true });
        throw e;
    } finally {
        if (mySession === sessionId) {
            starting = false;
            setBusy(false);
        }
    }
}

export function attachWebRtcToVideo() {
    startWebRtcSession().catch((e) => {
        console.error('WebRTC start failed:', e);
        if (isCurrentWebRtcSource()) scheduleReconnect('start failed');
        else detachWebRtc();
    });
}

export function openWebRtcFromSettings() {
    attachWebRtcToVideo();
}

export function isWebRtcBusy() {
    if (!El.videoState) return false;
    const current = El.videoState.getAttribute(C_VID_STATE);
    return !!(current && current._webrtcBusy);
}

// Returning from the browser's back/forward cache (e.g. leaving /admin for the
// player) can leave a suspended peer connection that no longer delivers media.
window.addEventListener('pageshow', (event) => {
    if (event.persisted && isCurrentWebRtcSource()) {
        console.log('WebRTC page restored from cache; reconnecting');
        reconnectAttempts = 0;
        attachWebRtcToVideo();
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !isCurrentWebRtcSource()) return;
    const st = pc && pc.iceConnectionState;
    if (!pc || (st !== 'connected' && st !== 'completed')) {
        scheduleReconnect('tab became visible with inactive connection');
    }
});
