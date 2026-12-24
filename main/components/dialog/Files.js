import { El } from '../../elems.js'
import { createEl, getFileName, toTime, trimJoin } from '../../utils.js'
import { getDeviceVideos, openDevicePicker } from '../../web/setupFileInput.js'
import { FILE_GET_URL, LISTING_URL } from '../Consts.js'
import { C_VID_STATE } from '../VideoState.js'
import { DHeight, DWidth, isVideo } from './Utils.js'

export const C_FILES = 'dialog-files'
const itemLimit = 7
const space = -DHeight * 0.11
const initialPosition = DHeight * 0.28
let serverAvailable = true

AFRAME.registerComponent(C_FILES, {
    schema: {
        url: { type: 'string', default: '' },
        reRender: { type: 'string', default: '' }
    },

    init: function () {
        let el = this.el
        el.setAttribute('geometry', `primitive: plane; width: ${DWidth}; height: ${DHeight}`)
        el.setAttribute('material', 'color: teal')
        el.setAttribute('dialog-utils', { 'screen': C_FILES })
        el.object3D.visible = true

        this.offset = {}
        this.mode = null
        this.serverAvailable = serverAvailable
        this.files = []
        this.filesDur = []
        this.allFiles = []
        this.folders = []

        this.fetchFiles = AFRAME.utils.bind(this.fetchFiles, this)
        this.enterDeviceMode = AFRAME.utils.bind(this.enterDeviceMode, this)
        this.insertFolderUI = AFRAME.utils.bind(this.insertFolderUI, this)
        this.renderFiles = AFRAME.utils.bind(this.renderFiles, this)
    },

    update: function (od) {
        var d = this.data
        var el = this.el
        if (d.reRender && d.reRender.length > 0) {
            el.setAttribute('dialog-utils', { 'screen': C_FILES })
            el.setAttribute(C_FILES, { reRender: '' })
            return
        }
        if (d.url !== od.url) {
            if (!this.serverAvailable) {
                this.enterDeviceMode()
            } else {
                this.fetchFiles(this.el, d.url)
            }
        } else {
            this.renderFiles()
        }
    },

    fetchFiles: async function (el, url, retry = false) {
        if (!serverAvailable && !retry) {
            this.enterDeviceMode()
            return
        }
        if (this.fetching && !retry) return
        this.fetching = true
        el.setAttribute('dialog-loading', '')
        try {
            let res = await fetch(trimJoin(LISTING_URL, url) + "/")
            if (!res.ok) throw Error(`Listing unavailable (${res.status})`)
            let { files, folders } = await res.json()
            let videoFiles = files.filter((f) => isVideo(f.name)).sort((a,b) => {
                let x = a.name.toLowerCase()
                let y = b.name.toLowerCase()
                if (x < y) return -1;
                if (x > y) return 1;
                return 0;
            })
            this.mode = 'server'
            serverAvailable = true
            this.serverAvailable = true
            this.files = videoFiles.map((f) => f.name)
            this.filesDur = videoFiles.map((f) => f.duration)
            this.allFiles = files
            this.folders = folders
            el.removeAttribute('dialog-loading')
            this.renderFiles()
        } catch (e) {
            console.warn('Video listing server unavailable, using device videos:', e)
            serverAvailable = false
            this.serverAvailable = false
            this.enterDeviceMode()
        } finally {
            this.fetching = false
        }
    },

    enterDeviceMode: function () {
        this.mode = 'device'
        this.offset = {}
        this.syncDeviceVideos()
        this.el.removeAttribute('dialog-loading')
        this.renderFiles()
    },

    syncDeviceVideos: function () {
        const videos = getDeviceVideos()
        this.files = videos.map((v) => v.name)
        this.filesDur = videos.map((v) => v.sizeLabel)
        this.allFiles = []
        this.folders = []
    },


    renderFiles: function () {
        const el = this.el
        const url = this.data.url
        const device = this.mode === 'device'
        if (device) this.syncDeviceVideos()

        el.replaceChildren()
        el.setAttribute('clickable', '')
        el.object3D.visible = true

        let offsetFiles = this.offset[url]?.files ?? 0
        let offsetFolders = this.offset[url]?.folders ?? 0
        // files 
        let pos = initialPosition
        for (let i = offsetFiles; i < offsetFiles + itemLimit; i++) {
            if (i < this.files.length) {
                let sub = null
                if (!device) {
                    let subName = this.files[i].substr(0, this.files[i].lastIndexOf('.')) + '.srt'
                    sub = this.allFiles.find((f) => f.name === subName)
                }
                const name = device ? getDeviceVideos()[i].name : this.files[i]

                let tile = createEl("a-plane", {
                    "geometry": `width: ${DWidth * 0.45}; height: ${DHeight * 0.1}`,
                    "material": "color: #801D9F;",
                    "position": `-${DWidth * 0.2} ${pos} 1`,
                    "clickable": "",
                    "button-highlight": "",
                    "marq-text": `value:${sub ? "[sub]":""}${getFileName(name)}; limit:30`,
                }, [], el)
                let tileDuration = createEl("a-plane", {
                    "geometry": `width: ${DWidth * 0.15}; height: ${DHeight * 0.1}`,
                    "material": "color: #6d4aed;",
                    "position": `${DWidth * 0.1} ${pos} 1`,
                    "marq-text": `value:${device ? (this.filesDur[i] || 'LOCAL') : toTime(this.filesDur[i])}; limit:30`,
                }, [], el)

                tile.onclick = async () => {
                    let src = device ? getDeviceVideos()[i].src : trimJoin(FILE_GET_URL, url, name)
                    El.videoState.setAttribute(C_VID_STATE, {
                        src: src,
                        fileName: name
                    })

                    if (sub) {
                        El.subtitles.setAttribute('subtitles', `src: ${trimJoin(FILE_GET_URL, url, sub.name)}`)
                    } else {
                        El.subtitles.removeAttribute('subtitles')
                    }

                }
                pos += space
            }
        }

        // folders (server mode) or device file picker
        pos = initialPosition
        if (device) {
            let pickTile = createEl("a-plane", {
                "geometry": `width: ${DWidth * 0.25}; height: ${DHeight * 0.1}`,
                "material": "color: #C39807;",
                "position": `${DWidth * 0.325} ${pos} 1`,
                "clickable": "",
                "button-highlight": "",
                "text": `value: ${this.files.length ? 'Add videos' : 'Choose videos'}; align: center; width: 30; zOffset: 0.2;`,
            }, [], el)
            pickTile.addEventListener('click', () => openDevicePicker())

            if (this.files.length === 0) {
                createEl("a-text", {
                    "value": "No videos selected\nTap 'Choose videos' to open\nvideos from your device",
                    "align": "center",
                    "width": "30",
                    "position": `-${DWidth * 0.2} ${pos} 1`,
                }, [], el)
            }
        } else {
            for (let i = offsetFolders; i < offsetFolders + itemLimit; i++) {
                if (i < this.folders.length) {
                    let tile = createEl("a-plane", {
                        "geometry": `width: ${DWidth * 0.25}; height: ${DHeight * 0.1}`,
                        "material": "color: #C39807;",
                        "position": `${DWidth * 0.325} ${pos} 1`,
                        "clickable": "",
                        "button-highlight": "",
                        "marq-text": `value:${getFileName(this.folders[i])}; limit:14`,
                    }, [], el)
                    tile.onclick = () => {
                        el.setAttribute(C_FILES, { 'url': url + "/" + this.folders[i] })
                        console.log("going : ", url + "/" + this.folders[i])
                    }
                    pos += space
                }
            }
        }

        this.insertFolderUI()
    },

    insertFolderUI: function () {

        const el = this.el
        const url = this.data.url
        const device = this.mode === 'device'

        let offsetFiles = this.offset[url]?.files ?? 0
        let offsetFolders = this.offset[url]?.folders ?? 0

        let p = el.getAttribute("geometry")

        createEl("a-plane", {
            "geometry": `primitive:plane; width:${p.width}; height: 3`,
            "position": `0 ${p.height / 2} 0.2`,
            "material": "color: #808080",
            "text": `value: ${device ? 'device videos' : `folder:/${url}`}; align: center; width: 30; zOffset: 0.2;`
        }, [], el)

        createEl("a-image", {
            'src': "#asset-movie-icon",
            'position': `-${p.width / 2} 0 0.2`,
            'background-color': "blue",
            'scale': "4 4 1"
        }, [], el)
        if (!device) {
            createEl("a-image", {
                'src': "#asset-folder",
                'position': `${p.width / 2} 0 0.2`,
                'background-color': "blue",
                'scale': "4 4 1"
            }, [], el)
        }

        let refreshBtn = createEl("a-image", {
            "src": "#asset-refresh",
            "scale": "3 3 1",
            "position": `${p.width * 0.05} ${p.height * 0.6} 0.3`,
            "clickable": "",
            "button-highlight": "",
        }, [], el)
        refreshBtn.addEventListener("click", () => {
            this.fetchFiles(el, url, true)
        })

        if (!device) {
            let backBtn = createEl("a-image", {
                "src": "#asset-back",
                "scale": "3 3 1",
                "position": `-${p.width * 0.05} ${p.height * 0.6} 0.3`,
                "clickable": "",
                "button-highlight": "",
            }, [], el)
            backBtn.addEventListener("click", () => {
                el.setAttribute(C_FILES, {
                    url: url.substr(0, url.lastIndexOf('/'))
                })
            })
        }

        if (this.files.length > itemLimit) {
            if (offsetFiles != 0) {
                let filesUpBtn = createEl("a-image", {
                    "src": "#asset-up",
                    "scale": "3 3 1",
                    "position": `-${p.width * 0.25} ${p.height * 0.4} 0.2`,
                    "clickable": "",
                    "button-highlight": "",
                }, [], el)
                filesUpBtn.addEventListener("click", () => {
                    this.offset = {
                        ...this.offset,
                        [url]: {
                            files: offsetFiles - itemLimit,
                            folders: offsetFolders
                        }
                    }
                    this.renderFiles()
                })
            }
            if (offsetFiles + itemLimit < this.files.length) {
                let filesDownBtn = createEl("a-image", {
                    "src": "#asset-up",
                    "scale": "3 -3 1",
                    "position": `-${p.width * 0.25} -${p.height * 0.5} 0.2`,
                    "clickable": "",
                    "button-highlight": "",
                }, [], el)
                filesDownBtn.addEventListener("click", () => {
                    this.offset = {
                        ...this.offset,
                        [url]: {
                            files: offsetFiles + itemLimit,
                            folders: offsetFolders
                        }
                    }
                    this.renderFiles()
                })
            }
        }

        if (this.folders.length > itemLimit) {
            if (offsetFolders != 0) {
                let foldersUpBtn = createEl("a-image", {
                    "src": "#asset-up",
                    "scale": "3 3 1",
                    "position": `${p.width * 0.35} ${p.height * 0.4} 0.2`,
                    "clickable": "",
                    "button-highlight": "",
                }, [], el)
                foldersUpBtn.addEventListener("click", () => {
                    this.offset = {
                        ...this.offset,
                        [url]: {
                            files: offsetFiles,
                            folders: offsetFolders - itemLimit
                        }
                    }
                    this.renderFiles()
                })
            }
            if (offsetFolders + itemLimit < this.folders.length) {
                let foldersDownBtn = createEl("a-image", {
                    "src": "#asset-up",
                    "scale": "3 -3 1",
                    "position": `${p.width * 0.35} -${p.height * 0.5} 0.2`,
                    "clickable": "",
                    "button-highlight": "",
                }, [], el)
                foldersDownBtn.addEventListener("click", () => {
                    this.offset = {
                        ...this.offset,
                        [url]: {
                            files: offsetFiles,
                            folders: offsetFolders + itemLimit
                        }
                    }
                    this.renderFiles()

                })
            }
        }
    },

    remove: function () {
        let el = this.el
        el.replaceChildren()
        el.removeAttribute('clickable')
        el.setAttribute('dialog-utils', { 'screen': '' })
    }
});