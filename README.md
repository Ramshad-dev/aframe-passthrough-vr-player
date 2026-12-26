# A-Frame Passthrough Player

A WebXR VR video player built with A-Frame, focused on passthrough/mixed-reality viewing (camera/chroma passthrough, desktop screensharing, and flexible video presets).

> Forked from [mysterion/aframe-vr-player](https://github.com/mysterion/aframe-vr-player) and evolving as an independent passthrough-VR project.

- [Screenshots](#screenshots)
- [Bugs/Improvements](#bugsimprovements)
- [Usage/Installation](#usageinstallation)
   * [Online](#online)
   * [CLI (with avrp)](#cli-with-avrp)
- [Development](#development)
- [Compatibility](#compatibility)
- [Contributing](#contributing)
- [Acknowledgments](#acknowledgments)

## Screenshots
![screenshot](./docs/screenshot-pc.jpg)
![cardboard with timeline](./docs/cardboard-with-timeline.jpg)
![cardboard with file manager](./docs/cardboard-with-file-manager.jpg)
![quest 3](./docs/quest3-emul.jpg)
![reset page](./docs/reset-page.JPG)

## Bugs/Improvements

Github issues: https://github.com/Ramshad-dev/aframe-vr-player/issues

## Usage/Installation
### Online
Use the [online version](https://ramshad-dev.github.io/aframe-vr-player/) on your web browser. Tap **Choose videos** in the 3D listing panel to pick one or more videos from your device, then tap a video tile to play it. Browsers cannot read device storage automatically, so pick your videos again each time you open the page.

### CLI (with avrp)
For local/network playback, desktop screensharing, and file browsing, use the companion [avrp](https://github.com/Ramshad-dev/avrp) server.

1) Download `avrp` from [avrp releases](https://github.com/Ramshad-dev/avrp/releases)
2) Choose the `videos` folder
3) Make sure your device and PC are connected on the same wifi/network
4) Open the URL shown by the CLI (e.g. `https://192.168.X.X:8443`) in your device browser (Chrome on Cardboard / Meta Quest Browser, etc.)
5) Accept the SSL certificate and enjoy

[More info](https://github.com/Ramshad-dev/avrp?tab=readme-ov-file#usage)

### WebRTC screensharing (low latency)
With a matching `avrp` build, start the server with `avrp -d "C:\Videos" -ss -ss-t webrtc` and open `screenshare.webrtc` from the file browser (just like `screenshare.m3u8` for HLS). The player fetches a live SDP offer/ICE servers from the server, answers it, and attaches the incoming video/audio tracks directly to the player. Switching to another video disconnects the WebRTC stream. Default screensharing (`-ss`) uses HLS and appears as `screenshare.m3u8` in the file browser.

## Development
```sh
git clone https://github.com/Ramshad-dev/aframe-vr-player.git
cd aframe-vr-player

# install avrp (companion server)
# go install github.com/Ramshad-dev/avrp@latest
# or download from https://github.com/Ramshad-dev/avrp/releases

avrp --dev
```
## Compatibility
VR Player is compatible with a wide range of VR headsets, including:

- Google Cardboard
- HTC Vive
- Oculus Rift
- Meta Quest
- Meta Quest 2
- Meta Quest 3
- Meta Quest Pro
- Oculus Go
- Valve Index
- Vive Focus
- Apple Vision Pro
- And more!

As this project uses [AFRAME](https://github.com/aframevr/aframe) which uses [WebXR API](https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API)
It should be run on WebXR compatible Web Browsers([More Info.](https://aframe.io/docs/1.7.0/introduction/vr-headsets-and-webxr-browsers.html#which-browsers-does-a-frame-support)) 

## Contributing
We welcome contributions from the community to enhance AFRAME VR Player and make it even better. If you have any suggestions, bug reports, or feature requests, please feel free to open an issue or submit a pull request.
