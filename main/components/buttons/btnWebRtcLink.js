import { attachWebRtcToVideo } from '../../web/webrtc.js';

AFRAME.registerComponent('btn-webrtc-link', {
    init: function () {
        this.el.addEventListener('click', () => {
            attachWebRtcToVideo();
        });
    },
});
