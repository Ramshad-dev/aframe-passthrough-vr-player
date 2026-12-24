import { El } from '../elems.js';
import { C_VID_STATE } from '../components/VideoState.js';
import { Store } from '../store.js';

const WEBRTC_OFFER_URL = './screen/webrtc/offer';
const WEBRTC_ANSWER_URL = './screen/webrtc/answer';
const WEBRTC_ICE_URL = './screen/webrtc/ice_servers';

const LAST_WEBRTC_SRC_KEY = 'webrtcSrc';

let pc = null;
let videoTrackSender = null;
let controller = null;

function shutdown() {
    if (controller && controller.abort) {
        controller.abort();
        controller = null;
    }
    if (pc) {
        try { pc.close(); } catch (e) {}
        pc = null;
    }
    videoTrackSender = null;
}

function setBusy(busy) {
    if (!El.videoState) return;
    const current = El.videoState.getAttribute(C_VID_STATE);
    if (current == null) {
        El.videoState.setAttribute(C_VID_STATE, {
            src: '',
            fileName: 'webrtc',
            _webrtcBusy: busy,
        });
        return;
    }
    El.videoState.setAttribute(C_VID_STATE, {
        src: current.src ?? current?.src ?? '',
        fileName: current.fileName ?? current?.fileName ?? 'webrtc',
        _webrtcBusy: busy,
    });
}

function storeLastSrc(src) {
    if (src != null) Store.set(LAST_WEBRTC_SRC_KEY, src);
}

function lastSrc() {
    return Store.get(LAST_WEBRTC_SRC_KEY) ?? null;
}

async function fetchJSON(url, init) {
    const res = await fetch(url, init);
    if (!res.ok) {
        throw new Error(`WebRTC signaling error ${res.status} from ${url}`);
    }
    return res.json();
}

async function getIceServers() {
    const data = await fetchJSON(WEBRTC_ICE_URL);
    return data.iceServers ?? [];
}

async function getOffer() {
    const data = await fetchJSON(WEBRTC_OFFER_URL);
    if (!data || typeof data.sdp !== 'string' || !data.sdp.length) {
        throw new Error('WebRTC offer is empty');
    }
    if (data.type && data.type !== 'offer') {
        throw new Error(`WebRTC offer type is ${data.type}, expected offer`);
    }
    return data.sdp;
}

async function postAnswer(sdp) {
    await fetchJSON(WEBRTC_ANSWER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'answer', sdp }),
    });
}

function sdpVideoCodecs(sdp) {
    const codecs = [];
    const lines = sdp.split(/\r?\n/);
    let inVideo = false;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith('m=')) {
            inVideo = line.trim().startsWith('m=video');
            continue;
        }
        if (!inVideo) continue;
        if (line.startsWith('a=rtpmap:')) {
            const parts = line.slice(8).split(' ');
            if (parts.length >= 2) {
                const name = parts[1];
                if (name.startsWith('H264') || name.startsWith('VP8') || name.startsWith('VP9')) {
                    const fmtpLine = lines[i + 1];
                    codecs.push({ payloadType: parts[0], fmtpLine });
                }
            }
        }
    }
    return codecs;
}

function preferredVideoCodec(sdp) {
    const codecs = sdpVideoCodecs(sdp);
    if (codecs.some(c => c.fmtpLine && c.fmtpLine.includes('packetization-mode=1'))) {
        return codecs.find(c => c.fmtpLine && c.fmtpLine.includes('packetization-mode=1'));
    }
    if (codecs.some(c => c.fmtpLine && c.fmtpLine.includes('profile-level-id'))) {
        return codecs.find(c => c.fmtpLine && c.fmtpLine.includes('profile-level-id'));
    }
    return codecs[0] ?? null;
}

async function startFromServerSrc(src) {
    if (pc && videoTrackSender) {
        shutdown();
    }

    const offerSdp = await getOffer();
    const iceServers = await getIceServers();

    try {
        pc = new RTCPeerConnection({ iceServers });
    } catch (e) {
        throw new Error(`WebRTC init error: ${e.message}`);
    }

    pc.oniceconnectionstatechange = () => {
        if (pc && pc.iceConnectionState === 'disconnected') {
            shutdown();
            setBusy(false);
            if (El.video && El.video.srcObject) {
                try { El.video.srcObject = null; } catch (e) {}
            }
        }
    };

    pc.ontrack = (event) => {
        if (!El.video) return;
        if (event.streams && event.streams[0]) {
            El.video.srcObject = event.streams[0];
        }
    };

    const desc = new RTCSessionDescription({ type: 'offer', sdp: offerSdp });
    await pc.setRemoteDescription(desc);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await postAnswer(answer.sdp);

    if (pc.remoteDescription && pc.remoteDescription.type === 'offer') {
        const codec = preferredVideoCodec(pc.remoteDescription.sdp);
        if (!codec) {
            shutdown();
            setBusy(false);
            throw new Error('WebRTC offer does not contain a usable video codec');
        }
    }

    setBusy(false);
    storeLastSrc(src);
}

export function attachWebRtcToVideo(src) {
    if (!El.video) {
        throw new Error('Video element is not available');
    }
    shutdown();
    setBusy(true);
    controller = new AbortController();
    startFromServerSrc(src).catch((e) => {
        if (controller && !controller.signal.aborted) {
            console.error('WebRTC start failed:', e);
            setBusy(false);
        }
    });
}

export function openWebRtcFromSettings() {
    const src = lastSrc();
    if (!src) {
        console.warn('WebRTC stream link dialog: no last WebRTC source');
        return;
    }
    attachWebRtcToVideo(src);
}

export function isWebRtcBusy() {
    if (!El.videoState) return false;
    const current = El.videoState.getAttribute(C_VID_STATE);
    return !!(current && current._webrtcBusy);
}
