import { El } from '../../elems.js';
import { openWebRtcFromSettings } from '../../web/webrtc.js';

AFRAME.registerComponent('btn-webrtc-link', {
    init: function () {
        this.el.addEventListener('click', () => {
            openWebRtcFromSettings();
        });
    },
});
