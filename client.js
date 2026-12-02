window.__ModuleLoader__.load({
  id: '@local/dsh-voice-space',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // Hold the space bar this long and the press becomes a voice take; a
    // shorter press is still a plain space. 260ms keeps fast typing intact.
    const HOLD_MS = 260
    // A take shorter than this carries no usable speech: cancel the recording
    // instead of paying for a transcript that comes back empty.
    const MIN_TAKE_MS = 400
    // After the key is released, give the recorder up to this long to reach the
    // "recording" state before giving up (microphone permission is the usual
    // source of the delay on a first take).
    const STOP_WAIT_MS = 6000
    const LOG_ROUTE = '/api/dsh-voice-space/log'
    // Diagnostics are off by default so a normal session writes nothing to disk.
    // Enable per machine: localStorage.setItem('dsh-voice-space:debug', '1').
    const DEBUG = (() => {
      try { return window.localStorage.getItem('dsh-voice-space:debug') === '1' } catch { return false }
    })()

    // The official voice plugin labels its buttons through locale strings.
    // Matching labels is the only stable handle: the CSS classes are hashed per
    // build, and the trigger has no data attribute of its own.
    const START_LABELS = ['开始录音', '听写', 'Start recording', 'Dictate']
    const STOP_LABELS = ['停止并识别', 'Stop and transcribe']
    const CANCEL_LABELS = ['取消', 'Cancel']
    // Locale labels break whenever the UI language changes. The first successful
    // lookup also fingerprints the button's SVG, so later sessions can find the
    // same icon without the label — and can never pick a different button, which
    // a positional guess would risk (the send key sits right next to it).
    const SIG_KEY = {
      start: 'dsh-voice-space:sig-start',
      stop: 'dsh-voice-space:sig-stop',
      cancel: 'dsh-voice-space:sig-cancel',
    }

    let composer = null
    let pressing = false
    let startedAt = 0
    let recordingTake = false
    let holdTimer = null
    let waiter = null
    // The trigger is a themed icon; tinting it blue makes the space-to-talk
    // affordance visible at a glance instead of one grey glyph among many.
    const MIC_TINT = '#2f66ff'
    const MIC_ATTR = 'data-dsh-voice-space-mic'
    let micObserver = null
    let micTimer = null
    // Hover hint: the trigger's own title attribute shows up after a system delay
    // and looks like an OS bubble, so draw a small themed tooltip instead.
    const TIP_ATTR = `${MIC_ATTR}-tip`
    let tipEl = null
    let tipButton = null
    // The official trigger sits inside the primitives' Tooltip, so hovering it
    // raises a second bubble ("听写"). While our hint is up, that bubble is
    // suppressed; everything else keeps its tooltips.
    let tipSuppressor = null

    function diag(payload) {
      if (!DEBUG) return
      try {
        fetch(LOG_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => { })
      } catch { }
    }

    function describe(element) {
      if (!element) return 'null'
      const tag = (element.tagName || '?').toLowerCase()
      const cls = typeof element.className === 'string' ? element.className.slice(0, 40) : ''
      return `${tag}.${cls}`
    }

    /** Stable shape of a button's icon, used instead of its localized label. */
    function iconSignature(button) {
      const svg = button.querySelector('svg')
      if (!svg) return ''
      const shapes = Array.from(svg.querySelectorAll('path,line,polyline'))
        .map((node) => node.getAttribute('d') || node.getAttribute('points') || '')
        .join('|')
      return (shapes || svg.outerHTML || '').replace(/\s+/g, '').slice(0, 300)
    }

    function readSig(key) {
      try { return window.localStorage.getItem(key) || '' } catch { return '' }
    }

    function writeSig(key, value) {
      if (!value) return
      try {
        // Hover lookups hit this path too; skip the write when nothing changed so
        // a mouse move never touches the disk.
        if (window.localStorage.getItem(key) === value) return
        window.localStorage.setItem(key, value)
      } catch { /* private mode */ }
    }

    function findButton(labels, sigKey) {
      for (const label of labels) {
        const element = document.querySelector(`button[aria-label="${label}"]`)
        if (element && (element.offsetWidth || element.offsetHeight)) {
          writeSig(sigKey, iconSignature(element))
          return element
        }
      }
      const signature = readSig(sigKey)
      if (!signature) return null
      for (const element of document.querySelectorAll('button')) {
        if (!(element.offsetWidth || element.offsetHeight)) continue
        if (iconSignature(element) === signature) return element
      }
      return null
    }

    const startButton = () => findButton(START_LABELS, SIG_KEY.start)
    const stopButton = () => findButton(STOP_LABELS, SIG_KEY.stop)
    const cancelButton = () => findButton(CANCEL_LABELS, SIG_KEY.cancel)

    // Icon choice. The trigger's own glyph is kept as "official" so the picker
    // always has a way back; everything else swaps the SVG's contents only, so
    // the button keeps its size, handlers and aria-label.
    const ICON_KEY = 'dsh-voice-space:icon'
    const ICON_ATTR = `${MIC_ATTR}-icon`
    const PANEL_ATTR = `${MIC_ATTR}-panel`
    const ICON_CHOICES = [
      { key: 'official', label: '官方默认', inner: null },
      {
        key: 'wave',
        label: '声波',
        inner: '<line x1="4" y1="10" x2="4" y2="14"/><line x1="8" y1="7" x2="8" y2="17"/>'
          + '<line x1="12" y1="4" x2="12" y2="20"/><line x1="16" y1="7" x2="16" y2="17"/>'
          + '<line x1="20" y1="10" x2="20" y2="14"/>',
      },
      {
        key: 'bubble',
        label: '对话气泡',
        inner: '<path d="M20 4H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z"/>'
          + '<line x1="8" y1="9" x2="8" y2="12"/><line x1="12" y1="7" x2="12" y2="14"/>'
          + '<line x1="16" y1="9" x2="16" y2="12"/>',
      },
      {
        key: 'sound',
        label: '扩音',
        inner: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>'
          + '<path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
      },
      {
        key: 'dot',
        label: '录音红点',
        inner: '<circle cx="12" cy="12" r="6" fill="currentColor"/>',
      },
      {
        key: 'spark',
        label: '星芒',
        inner: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
      },
    ]
    let officialIconHtml = null
    let iconPanel = null

    function readIconKey() {
      try { return window.localStorage.getItem(ICON_KEY) || 'official' } catch { return 'official' }
    }

    function writeIconKey(key) {
      try { window.localStorage.setItem(ICON_KEY, key) } catch { /* private mode */ }
    }

    function paintIcon(button, key) {
      const svg = button.querySelector('svg')
      if (!svg) return
      const choice = ICON_CHOICES.find((item) => item.key === key) || ICON_CHOICES[0]
      if (choice.inner === null) {
        if (officialIconHtml !== null && svg.innerHTML !== officialIconHtml) svg.innerHTML = officialIconHtml
        button.removeAttribute(ICON_ATTR)
        return
      }
      if (officialIconHtml === null) officialIconHtml = svg.innerHTML
      // React may re-render the trigger and put its own icon back; only touching
      // the SVG when it differs keeps that from looping.
      if (svg.innerHTML !== choice.inner) svg.innerHTML = choice.inner
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('fill', 'none')
      svg.setAttribute('stroke', 'currentColor')
      svg.setAttribute('stroke-width', '1.9')
      svg.setAttribute('stroke-linecap', 'round')
      svg.setAttribute('stroke-linejoin', 'round')
      button.setAttribute(ICON_ATTR, key)
    }

    function ensureIcon() {
      const button = startButton()
      if (button === null) return
      const key = readIconKey()
      if (button.getAttribute(ICON_ATTR) !== (key === 'official' ? null : key)) paintIcon(button, key)
    }

    function closePanel() {
      if (iconPanel !== null) { iconPanel.remove(); iconPanel = null }
    }

    function openPanel(button) {
      closePanel()
      hideTip()
      // The official markup is only captured when a custom icon replaces it;
      // read it off the live button so the first tile has a preview too.
      if (officialIconHtml === null) {
        const live = button.querySelector('svg')
        if (live !== null) officialIconHtml = live.innerHTML
      }
      const panel = document.createElement('div')
      panel.setAttribute(PANEL_ATTR, '')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-label', '更换语音图标')

      const title = document.createElement('div')
      title.className = 'vs-panel-title'
      title.textContent = '更换语音图标'
      panel.appendChild(title)

      const grid = document.createElement('div')
      grid.className = 'vs-panel-grid'
      const active = readIconKey()
      for (const choice of ICON_CHOICES) {
        const tile = document.createElement('button')
        tile.type = 'button'
        tile.className = 'vs-panel-tile'
        tile.setAttribute('aria-label', choice.label)
        if (choice.key === active) tile.setAttribute('data-active', '')
        const box = document.createElement('span')
        box.className = 'vs-panel-icon'
        if (choice.inner === null) {
          box.innerHTML = officialIconHtml !== null ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${officialIconHtml}</svg>` : ''
        } else {
          box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${choice.inner}</svg>`
        }
        const name = document.createElement('span')
        name.className = 'vs-panel-label'
        name.textContent = choice.label
        tile.appendChild(box)
        tile.appendChild(name)
        tile.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          writeIconKey(choice.key)
          ensureIcon()
          closePanel()
        })
        grid.appendChild(tile)
      }
      panel.appendChild(grid)

      const foot = document.createElement('div')
      foot.className = 'vs-panel-foot'
      foot.textContent = '右键麦克风随时更换 · 选择会被记住'
      panel.appendChild(foot)

      document.body.appendChild(panel)
      const rect = button.getBoundingClientRect()
      const width = panel.offsetWidth || 260
      const height = panel.offsetHeight || 180
      const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, 8), window.innerWidth - width - 8)
      const top = rect.top - height - 10 > 8 ? rect.top - height - 10 : rect.bottom + 10
      panel.style.left = `${Math.round(left)}px`
      panel.style.top = `${Math.round(top)}px`
      iconPanel = panel
    }

    function onPanelKey(event) {
      if (event.key === 'Escape' && iconPanel !== null) {
        event.stopPropagation()
        closePanel()
      }
    }

    function onPanelDown(event) {
      if (iconPanel === null) return
      const target = event.target instanceof Element ? event.target : null
      if (target !== null && (iconPanel.contains(target) || target.closest(`[${MIC_ATTR}]`) !== null)) return
      closePanel()
    }

    function onIconMenu(event) {
      const target = event.target instanceof Element ? event.target : null
      if (target === null || target.closest(`[${MIC_ATTR}]`) === null) return
      event.preventDefault()
      event.stopPropagation()
      const button = startButton()
      if (button !== null) openPanel(button)
    }

    /** One stylesheet, injected once; strokes win over the theme's own colour. */
    function injectMicStyle() {
      if (document.querySelector(`style[${MIC_ATTR}-style]`) !== null) return
      const style = document.createElement('style')
      style.setAttribute(`${MIC_ATTR}-style`, '')
      style.textContent = `
        [${MIC_ATTR}] svg { color: ${MIC_TINT} !important; }
        [${MIC_ATTR}] svg path, [${MIC_ATTR}] svg line, [${MIC_ATTR}] svg circle,
        [${MIC_ATTR}] svg polyline, [${MIC_ATTR}] svg rect, [${MIC_ATTR}] svg g {
          stroke: ${MIC_TINT} !important;
        }
        [${TIP_ATTR}] {
          position: fixed; z-index: 2147483000; pointer-events: none;
          padding: 5px 9px; border-radius: 8px; white-space: nowrap;
          font: 500 12px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
          color: #fff; background: rgba(24, 28, 38, .94);
          box-shadow: 0 6px 20px rgba(0, 0, 0, .18);
          transform: translate(-50%, -100%);
          opacity: 0; transition: opacity .12s ease;
        }
        [${TIP_ATTR}][data-show] { opacity: 1; }
        [${PANEL_ATTR}] {
          position: fixed; z-index: 2147483000; width: 280px;
          padding: 12px; border-radius: 14px; background: #fff;
          border: 1px solid rgba(15, 23, 42, .08);
          box-shadow: 0 18px 48px rgba(15, 23, 42, .18);
          font: 500 12px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
          color: #0f172a;
        }
        [${PANEL_ATTR}] .vs-panel-title { font-size: 13px; font-weight: 600; margin: 0 0 10px 2px; }
        [${PANEL_ATTR}] .vs-panel-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        [${PANEL_ATTR}] .vs-panel-tile {
          display: flex; flex-direction: column; align-items: center; gap: 6px;
          padding: 10px 4px 8px; border-radius: 10px; cursor: pointer;
          border: 1px solid rgba(15, 23, 42, .08); background: #fbfcfe; color: #334155;
          font: inherit; transition: border-color .12s ease, background .12s ease;
        }
        [${PANEL_ATTR}] .vs-panel-tile:hover { border-color: ${MIC_TINT}; background: rgba(47, 102, 255, .06); }
        [${PANEL_ATTR}] .vs-panel-tile[data-active] { border-color: ${MIC_TINT}; background: rgba(47, 102, 255, .1); color: ${MIC_TINT}; }
        [${PANEL_ATTR}] .vs-panel-icon { display: flex; width: 26px; height: 26px; color: ${MIC_TINT}; }
        [${PANEL_ATTR}] .vs-panel-icon svg { width: 26px; height: 26px; }
        [${PANEL_ATTR}] .vs-panel-label { font-size: 11px; color: #64748b; }
        [${PANEL_ATTR}] .vs-panel-tile[data-active] .vs-panel-label { color: ${MIC_TINT}; }
        [${PANEL_ATTR}] .vs-panel-foot { margin-top: 10px; font-size: 11px; color: #94a3b8; }`
      document.head.appendChild(style)
    }

    /** Mark the trigger so the stylesheet can reach it; re-run after re-renders. */
    function ensureMicTint() {
      const button = startButton()
      if (button !== null && !button.hasAttribute(MIC_ATTR)) button.setAttribute(MIC_ATTR, '')
      // A tooltip anchored to a button that just got unmounted would stay on
      // screen forever, since no mouse event fires to close it.
      if (tipButton !== null && !tipButton.isConnected) hideTip()
      if (iconPanel !== null && button !== null && !button.isConnected) closePanel()
      ensureIcon()
    }

    function ensureTipEl() {
      if (tipEl !== null && tipEl.isConnected) return tipEl
      tipEl = document.createElement('div')
      tipEl.setAttribute(TIP_ATTR, '')
      tipEl.setAttribute('role', 'tooltip')
      document.body.appendChild(tipEl)
      return tipEl
    }

    /** What a given button does, in the words the hint should use. */
    function tipText(button) {
      if (button === startButton()) return '按住空格开始说话 · 松开自动识别'
      if (button === stopButton()) return '结束录音并识别'
      if (button === cancelButton()) return '取消这次录音，不插入文字'
      return null
    }

    function showTip(button, text) {
      const el = ensureTipEl()
      el.textContent = text
      const rect = button.getBoundingClientRect()
      const half = (el.offsetWidth || 80) / 2
      const x = Math.min(Math.max(rect.left + rect.width / 2, half + 8), window.innerWidth - half - 8)
      el.style.left = `${Math.round(x)}px`
      el.style.top = `${Math.round(rect.top - 10)}px`
      el.setAttribute('data-show', '')
      tipButton = button
      suppressOfficialTips()
    }

    function hideTip() {
      tipButton = null
      if (tipEl !== null) tipEl.removeAttribute('data-show')
      restoreOfficialTips()
    }

    /** While our hint is visible, keep the official bubble out of the way. */
    function hideOfficialTips() {
      for (const el of document.querySelectorAll('[role="tooltip"], [data-radix-popper-content-wrapper]')) {
        // Our own hint carries the same role; never hide it.
        if (el.hasAttribute(TIP_ATTR)) continue
        if (el.hasAttribute('data-vs-hidden')) continue
        el.setAttribute('data-vs-hidden', '')
        el.style.setProperty('display', 'none', 'important')
      }
    }

    function suppressOfficialTips() {
      hideOfficialTips()
      if (tipSuppressor !== null) return
      // The portal mounts its bubble a beat after the pointer arrives, so keep
      // watching while the hint stays up.
      tipSuppressor = new MutationObserver(hideOfficialTips)
      tipSuppressor.observe(document.body, { childList: true, subtree: true })
    }

    function restoreOfficialTips() {
      if (tipSuppressor !== null) { tipSuppressor.disconnect(); tipSuppressor = null }
      for (const el of document.querySelectorAll('[data-vs-hidden]')) {
        el.removeAttribute('data-vs-hidden')
        el.style.removeProperty('display')
      }
    }

    /**
     * The primitives' Tooltip decides to open from the pointer entering the
     * button, and its portal paints a frame later. Hiding it after it mounts
     * always leaves a flicker when the pointer moves. Stopping the pointer event
     * on the way down means it never opens in the first place; hiding what is
     * already on screen stays as a belt for bubbles that mounted earlier.
     */
    function blockPointer(event) {
      const target = event.target instanceof Element ? event.target : null
      if (target === null || target.closest(`[${MIC_ATTR}]`) === null) return
      event.stopPropagation()
    }

    function onTipOver(event) {
      const target = event.target instanceof Element ? event.target : null
      if (target === null) return
      const tagged = target.closest(`[${MIC_ATTR}]`)
      let button = tagged
      if (button === null) {
        for (const candidate of [stopButton(), cancelButton()]) {
          if (candidate !== null && candidate.contains(target)) { button = candidate; break }
        }
      }
      if (button === null || button === tipButton) return
      const text = tipText(button)
      if (text !== null) showTip(button, text)
    }

    function onTipOut(event) {
      if (tipButton === null) return
      const to = event.relatedTarget instanceof Element ? event.relatedTarget : null
      if (to !== null && tipButton.contains(to)) return
      hideTip()
    }

    function watchMic() {
      injectMicStyle()
      ensureMicTint()
      document.addEventListener('mouseover', onTipOver, true)
      document.addEventListener('mouseout', onTipOut, true)
      document.addEventListener('pointerover', blockPointer, true)
      document.addEventListener('contextmenu', onIconMenu, true)
      document.addEventListener('keydown', onPanelKey, true)
      document.addEventListener('mousedown', onPanelDown, true)
      if (micObserver !== null) return
      micObserver = new MutationObserver(() => {
        if (micTimer !== null) return
        micTimer = setTimeout(() => { micTimer = null; ensureMicTint() }, 250)
      })
      micObserver.observe(document.body, { childList: true, subtree: true })
    }

    function unwatchMic() {
      document.removeEventListener('mouseover', onTipOver, true)
      document.removeEventListener('mouseout', onTipOut, true)
      document.removeEventListener('pointerover', blockPointer, true)
      document.removeEventListener('contextmenu', onIconMenu, true)
      document.removeEventListener('keydown', onPanelKey, true)
      document.removeEventListener('mousedown', onPanelDown, true)
      closePanel()
      hideTip()
      if (micObserver !== null) { micObserver.disconnect(); micObserver = null }
      if (micTimer !== null) { clearTimeout(micTimer); micTimer = null }
    }
    // The official plugin replaces the trigger with the capture row while a take
    // is open; its presence is what tells us the take actually started.
    const captureRow = () => document.querySelector('[data-voice-activity]')

    function visibleLabels() {
      const out = []
      for (const button of document.querySelectorAll('button[aria-label]')) {
        if (!(button.offsetWidth || button.offsetHeight)) continue
        out.push(button.getAttribute('aria-label'))
        if (out.length >= 12) break
      }
      return out
    }

    function editableFocus() {
      const element = document.activeElement
      if (!element) return false
      if (element.isContentEditable) return true
      if (element.tagName === 'TEXTAREA') return true
      if (element.tagName === 'INPUT') {
        const type = (element.type || 'text').toLowerCase()
        return type === 'text' || type === 'search'
      }
      return false
    }

    function cancelWaiter() {
      if (waiter === null) return
      waiter.observer.disconnect()
      clearTimeout(waiter.timer)
      waiter = null
    }

    function waitThenStop() {
      const stop = stopButton()
      if (stop) { stop.click(); return }
      cancelWaiter()
      const observer = new MutationObserver(() => {
        const next = stopButton()
        if (next === null) return
        cancelWaiter()
        next.click()
      })
      const timer = setTimeout(cancelWaiter, STOP_WAIT_MS)
      waiter = { observer, timer }
      observer.observe(document.body, {
        childList: true, subtree: true, attributes: true, characterData: true,
      })
    }

    /**
     * A short press must still produce a space. The draft action is preferred so
     * the editor model stays in sync; execCommand is the fallback.
     */
    function insertSpace() {
      try {
        if (composer && typeof composer.insertText === 'function'
          && typeof composer.captureInsertion === 'function') {
          if (composer.insertText(' ', composer.captureInsertion())) return
        }
      } catch (error) { /* fall through */ }
      try { document.execCommand('insertText', false, ' ') } catch (error) { /* nothing else */ }
    }

    function clearPress() {
      pressing = false
      recordingTake = false
      if (holdTimer !== null) { clearTimeout(holdTimer); holdTimer = null }
    }

    /** Abandon an open take: click the official cancel button, or stop if absent. */
    function abandonTake(why) {
      cancelWaiter()
      const cancel = cancelButton()
      diag({ stage: 'take-cancelled', why, hasCancel: cancel !== null })
      if (cancel) { cancel.click(); return }
      waitThenStop()
    }

    function onKeyDown(event) {
      // Escape drops the take in progress, mirroring the official cancel button.
      if (event.key === 'Escape' || event.key === 'Esc') {
        if (captureRow() === null) return
        event.preventDefault()
        event.stopPropagation()
        clearPress()
        abandonTake('escape')
        return
      }
      if (event.code !== 'Space' && event.key !== ' ') return
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
      // A Chinese IME selects candidates with the space bar; never take that
      // key from the IME.
      if (event.isComposing || event.keyCode === 229) return
      if (pressing) {
        // Auto-repeat while the key is held: keep swallowing it so no spaces
        // pile up in the draft.
        if (event.repeat) { event.preventDefault(); event.stopPropagation() }
        return
      }
      if (captureRow() !== null) {
        diag({ stage: 'keydown-skip', why: 'take open' })
        return
      }
      if (!editableFocus()) {
        diag({ stage: 'keydown-skip', why: 'focus', active: describe(document.activeElement) })
        return
      }
      const trigger = startButton()
      if (trigger === null) {
        diag({ stage: 'keydown-skip', why: 'no trigger', labels: visibleLabels() })
        return
      }

      event.preventDefault()
      event.stopPropagation()
      pressing = true
      startedAt = Date.now()
      diag({ stage: 'keydown-armed', active: describe(document.activeElement) })
      holdTimer = setTimeout(() => {
        holdTimer = null
        if (!pressing) return
        const button = startButton()
        if (button === null) { diag({ stage: 'hold-no-trigger' }); clearPress(); return }
        recordingTake = true
        diag({ stage: 'hold-trigger', label: button.getAttribute('aria-label') })
        try {
          button.click()
          diag({ stage: 'trigger-clicked', row: captureRow() !== null })
        } catch (error) {
          diag({ stage: 'trigger-failed', error: String(error) })
          clearPress()
        }
      }, HOLD_MS)
    }

    function onKeyUp(event) {
      if (event.code !== 'Space' && event.key !== ' ') return
      if (!pressing) return
      event.preventDefault()
      event.stopPropagation()
      const tookVoice = recordingTake
      const held = Date.now() - startedAt
      clearPress()
      if (!tookVoice) {
        if (held < HOLD_MS) { diag({ stage: 'short-press-space', held }); insertSpace() }
        return
      }
      const recorded = held - HOLD_MS
      diag({ stage: 'keyup-stop', held, recorded, row: captureRow() !== null })
      // Released almost immediately after the take began: nothing to transcribe.
      if (recorded < MIN_TAKE_MS) { abandonTake('too-short'); return }
      waitThenStop()
    }

    function onBeforeInput(event) {
      if (!pressing) return
      const data = event.data
      if (data === null || data === undefined || data === ' ' || data === '\u00a0') {
        event.preventDefault()
        diag({ stage: 'beforeinput-blocked', inputType: event.inputType })
      }
    }

    function onBlur() {
      if (pressing && !recordingTake) clearPress()
      cancelWaiter()
    }

    function HotkeyBridge(props) {
      const inputActions = props && props.inputActions
      React.useEffect(() => {
        if (!inputActions) return undefined
        composer = inputActions
        window.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('keyup', onKeyUp, true)
        window.addEventListener('beforeinput', onBeforeInput, true)
        window.addEventListener('blur', onBlur, true)
        watchMic()
        diag({ stage: 'mounted', actions: Object.keys(inputActions).slice(0, 8) })
        return () => {
          window.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('keyup', onKeyUp, true)
          window.removeEventListener('beforeinput', onBeforeInput, true)
          window.removeEventListener('blur', onBlur, true)
          unwatchMic()
          cancelWaiter()
          clearPress()
          if (composer === inputActions) composer = null
        }
      }, [inputActions])
      return h('span', { 'data-dsh-voice-space': '', style: { display: 'none' } })
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        diag({ stage: 'client-apply' })
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'dsh-voice-space',
          order: 90,
          inject: () => ({}),
        }, (props) => h(HotkeyBridge, { inputActions: props.inputActions })))
      },
    }
  },
})
