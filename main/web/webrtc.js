import { El } from '../elems.js';
import { C_VID_STATE, detachHls } from '../components/VideoState.js';

const WEBRTC_OFFER_URL = './screen/webrtc/offer';
const WEBRTC_ANSWER_URL = './screen/webrtc/answer';
const WEBRTC_ICE_URL = './screen/webrtc/ice_servers';

let pc = null;

function setBusy(busy) {
    if (!El.videoState) return;
    const current = El.videoState.getAttribute(C_VID_STATE) || {};
    El.videoState.setAttribute(C_VID_STATE, {
        src: current.src ?? '',
        fileName: current.fileName ?? 'screenshare-webrtc',
        _webrtcBusy: busy,
    });
}

export function detachWebRtc() {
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

async function startWebRtcSession() {
    if (!El.video) throw new Error('Video element is not available');

    detachWebRtc();
    try { detachHls(); } catch (e) {}
    try {
        El.video.pause();
        El.video.removeAttribute('src');
        El.video.load();
    } catch (e) {}

    setBusy(true);

    const offer = await getOffer();
    const iceServers = await getIceServers();

    pc = new RTCPeerConnection({ iceServers });

    pc.oniceconnectionstatechange = () => {
        if (!pc) return;
        const st = pc.iceConnectionState;
        console.log('WebRTC ICE state:', st);
        if (st === 'failed' || st === 'closed') {
            setBusy(false);
        }
    };

    pc.ontrack = (event) => {
        const stream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
        El.video.srcObject = stream;
        El.video.muted = false;
        const p = El.video.play();
        if (p && p.catch) p.catch(() => {});
        if (El.videoState) {
            const current = El.videoState.getAttribute(C_VID_STATE) || {};
            El.videoState.setAttribute(C_VID_STATE, {
                src: current.src ?? '',
                fileName: current.fileName ?? 'screenshare (webrtc)',
                _webrtcBusy: false,
            });
        }
    };

    await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: offer.sdp }));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    const local = pc.localDescription;
    if (!local || !local.sdp) throw new Error('Failed to create local SDP answer');
    await postAnswer(local.sdp);

    setBusy(false);
}

export function attachWebRtcToVideo() {
    startWebRtcSession().catch((e) => {
        console.error('WebRTC start failed:', e);
        detachWebRtc();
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
