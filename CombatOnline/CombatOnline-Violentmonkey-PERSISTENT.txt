// ==UserScript==
// @name         Combat Online Tools (Speed + Clans + Asset Mods)
// @namespace    local.combat-online.tools
// @version      1.0.0
// @description  Adds the ZIP's speed controls, mocked clan list, and optional modified asset packs.
// @match        https://dddavit.github.io/combat/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // Runs only on pages that actually request the Combat Online game API.
  // The hooks are installed early so Unity's initial requests can be intercepted.
  const ASSET_PACKS = {
    none: '',
    noDeathAnimation: 'https://dl.dropboxusercontent.com/scl/fi/ve9slmxfzl35fs6dje955/assets-mod-nodeathanim?rlkey=kacolv12hc65ssocn0wzoaxi1&st=ucin3aur&dl=1',
    godmode: 'https://dl.dropboxusercontent.com/scl/fi/zlfcudaju2yy5t8o99e5e/assets-mod-mod?rlkey=o4uiywscqgbxobs75ump388bk&st=agqe5s0v&dl=1',
    maxcheat: 'https://dl.dropboxusercontent.com/scl/fi/2rh24mo2zn5izkslzdo98/assets-mod-MAXCHEAT-1HP?rlkey=nwcnhsngo37u1tz99xst7xwjn&st=gefihhiz&dl=1'
  };

  // Change this default if you want one asset pack enabled automatically.
  const DEFAULT_PACK = 'none';

  function injectPageCode(code) {
    const script = document.createElement('script');
    script.textContent = code;
    (document.documentElement || document.head).appendChild(script);
    script.remove();
  }

  const pageCode = `(() => {
    'use strict';
    const ASSET_PACKS = ${JSON.stringify(ASSET_PACKS)};
    const PACK_STORAGE_KEY = 'co-vm-selected-asset-pack';
    const validPacks = new Set(Object.keys(ASSET_PACKS));
    let selectedPack = (() => {
      try {
        const saved = localStorage.getItem(PACK_STORAGE_KEY);
        return saved && validPacks.has(saved) ? saved : ${JSON.stringify(DEFAULT_PACK)};
      } catch (error) {
        return ${JSON.stringify(DEFAULT_PACK)};
      }
    })();
    const assetEndpoint = 'nadgames.com/AssetBundles/CombatOnline/assets';
    const clanEndpoint = 'nadgames.com/PHP/Combat5/bl_GetMyClans.php';

    // Fetch interception: preserve normal requests; replace only the selected asset pack.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.includes(assetEndpoint) && ASSET_PACKS[selectedPack]) {
        return nativeFetch(ASSET_PACKS[selectedPack], init);
      }
      return nativeFetch(input, init);
    };

    // XHR interception for modified asset packs and the bundled clan list.
    const nativeOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url, ...rest) {
      let target = url;
      if (String(url).includes(assetEndpoint) && ASSET_PACKS[selectedPack]) {
        target = ASSET_PACKS[selectedPack];
      }
      if (String(url).includes(clanEndpoint)) {
        target = 'https://xxxx12300.github.io/COCHEATS2/combat/clans.txt';
      }
      return nativeOpen.call(this, method, target, ...rest);
    };

    // Pack selector. It changes the pack used by subsequent requests.
    function addPackSelector() {
      if (!document.body || document.getElementById('co-vm-tools')) return;
      const panel = document.createElement('div');
      panel.id = 'co-vm-tools';
      panel.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;background:#171717;color:#fff;padding:10px 12px;border:1px solid #555;border-radius:8px;font:13px Arial;box-shadow:0 3px 12px #0008';
      const label = document.createElement('label');
      label.textContent = 'Asset pack ';
      const select = document.createElement('select');
      select.style.cssText = 'margin-left:6px;background:#292929;color:white;border:1px solid #777;padding:4px';
      for (const [value, title] of [['none','Original'],['noDeathAnimation','No death animation'],['godmode','Godmode pack'],['maxcheat','Maxcheat / 1HP']]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = title;
        select.appendChild(option);
      }
      select.value = selectedPack;
      select.addEventListener('change', () => {
        selectedPack = select.value;
        try {
          localStorage.setItem(PACK_STORAGE_KEY, selectedPack);
        } catch (error) {
          console.warn('[Combat Online Tools] Could not save asset pack selection:', error);
        }
        status.textContent = 'Saved: ' + select.options[select.selectedIndex].text + ' — reload to apply';
      });
      const status = document.createElement('div');
      status.style.cssText = 'margin-top:6px;color:#bbb;font-size:11px';
      status.textContent = 'Saved selection: ' + select.options[select.selectedIndex].text + ' — reload to apply';
      const close = document.createElement('button');
      close.textContent = '×';
      close.title = 'Close panel';
      close.style.cssText = 'float:right;margin-left:12px;background:transparent;color:#fff;border:0;cursor:pointer;font-size:16px';
      close.addEventListener('click', () => panel.remove());
      panel.append(close, label, select, status);
      document.body.appendChild(panel);
    }
    const panelObserver = new MutationObserver(addPackSelector);
    panelObserver.observe(document, { childList: true, subtree: true });
    if (document.readyState !== 'loading') addPackSelector();
    document.addEventListener('DOMContentLoaded', addPackSelector, { once: true });
  })();`;

  // Inject page-context code. The speed mod below is injected alongside it.
  const speedMod = "!function pageScript() {\n  let speedConfig = {\n    speed: 1.0,\n    cbSetIntervalChecked: true,\n    cbSetTimeoutChecked: true,\n    cbPerformanceNowChecked: true,\n    cbDateNowChecked: true,\n    cbRequestAnimationFrameChecked: false,\n  };\n\n  const clans = [\n    { id: 34, name: \"Wolf\", avatar: \"g34_1526317517.jpg\" },\n    { id: 33, name: \"FAME\", avatar: \"g33_1525879118.png\" },\n    { id: 55, name: \"FES\", avatar: \"g55_07975.jpg\" },\n    { id: 53, name: \"RD\", avatar: \"g53_1706287277.png\" },\n    { id: 52, name: \"RAMP\", avatar: \"g52_1682677124.png\" },\n    { id: 29, name: \"RIP\", avatar: \"g29_1525105529.png\" },\n    { id: 54, name: \"GOD\", avatar: \"g54_1695893004.png\" },\n  ];\n\n  const emptyFunction = () => {};\n\n  const originalClearInterval = window.clearInterval;\n  const originalclearTimeout = window.clearTimeout;\n\n  const originalSetInterval = window.setInterval;\n  const originalSetTimeout = window.setTimeout;\n\n  const originalPerformanceNow = window.performance.now.bind(\n    window.performance\n  );\n\n  const originalDateNow = Date.now;\n\n  const originalRequestAnimationFrame = window.requestAnimationFrame;\n\n  let timers = [];\n  const reloadTimers = () => {\n    const newtimers = [];\n    timers.forEach((timer) => {\n      originalClearInterval(timer.id);\n      if (timer.customTimerId) {\n        originalClearInterval(timer.customTimerId);\n      }\n      if (!timer.finished) {\n        const newTimerId = originalSetInterval(\n          timer.handler,\n          speedConfig.cbSetIntervalChecked\n            ? timer.timeout / speedConfig.speed\n            : timer.timeout,\n          ...timer.args\n        );\n        timer.customTimerId = newTimerId;\n        newtimers.push(timer);\n      }\n    });\n    timers = newtimers;\n  };\n\n  window.addEventListener(\"message\", (e) => {\n    if (e.data.command === \"setSpeedConfig\") {\n      speedConfig = e.data.config;\n      reloadTimers();\n    }\n  });\n\n  window.postMessage({ command: \"getSpeedConfig\" });\n\n  window.clearInterval = (id) => {\n    originalClearInterval(id);\n    timers.forEach((timer) => {\n      if (timer.id == id) {\n        timer.finished = true;\n        if (timer.customTimerId) {\n          originalClearInterval(timer.customTimerId);\n        }\n      }\n    });\n  };\n\n  window.clearTimeout = (id) => {\n    originalclearTimeout(id);\n    timers.forEach((timer) => {\n      if (timer.id == id) {\n        timer.finished = true;\n        if (timer.customTimerId) {\n          originalclearTimeout(timer.customTimerId);\n        }\n      }\n    });\n  };\n\n  window.setInterval = (handler, timeout, ...args) => {\n    if (!timeout) timeout = 0;\n    const id = originalSetInterval(\n      handler,\n      speedConfig.cbSetIntervalChecked ? timeout / speedConfig.speed : timeout,\n      ...args\n    );\n    timers.push({\n      id: id,\n      handler: handler,\n      timeout: timeout,\n      args: args,\n      finished: false,\n      customTimerId: null,\n    });\n    return id;\n  };\n\n  window.setTimeout = (handler, timeout, ...args) => {\n    if (!timeout) timeout = 0;\n    return originalSetTimeout(\n      handler,\n      speedConfig.cbSetTimeoutChecked ? timeout / speedConfig.speed : timeout,\n      ...args\n    );\n  };\n\n  // performance.now\n  (function () {\n    let performanceNowValue = null;\n    let previusPerformanceNowValue = null;\n    window.performance.now = () => {\n      const originalValue = originalPerformanceNow();\n      if (performanceNowValue) {\n        performanceNowValue +=\n          (originalValue - previusPerformanceNowValue) *\n          (speedConfig.cbPerformanceNowChecked ? speedConfig.speed : 1);\n      } else {\n        performanceNowValue = originalValue;\n      }\n      previusPerformanceNowValue = originalValue;\n      return Math.floor(performanceNowValue);\n    };\n  })();\n\n  // Date.now\n  (function () {\n    let dateNowValue = null;\n    let previusDateNowValue = null;\n    Date.now = () => {\n      const originalValue = originalDateNow();\n      if (dateNowValue) {\n        dateNowValue +=\n          (originalValue - previusDateNowValue) *\n          (speedConfig.cbDateNowChecked ? speedConfig.speed : 1);\n      } else {\n        dateNowValue = originalValue;\n      }\n      previusDateNowValue = originalValue;\n      return Math.floor(dateNowValue);\n    };\n  })();\n\n  // requestAnimationFrame\n  (function () {\n    const newRequestAnimationFrame = (callback) => {\n      return originalRequestAnimationFrame((timestamp) => {\n        callback(timestamp * speedConfig.speed);\n      });\n    };\n    window.requestAnimationFrame = newRequestAnimationFrame;\n  })();\n\n  // Intercept fetch requests\n  (function interceptFetch() {\n    const originalFetch = window.fetch;\n    window.fetch = async (url, options) => {\n      if (url.includes('https://nadgames.com/PHP/Combat5/bl_GetMyClans.php')) {\n        console.log('Intercepted clan list request:', url);\n\n        // Prepare mocked response\n        const mockData = clans\n          .map(\n            (clan) => `${clan.id}|${clan.name}|${clan.avatar}`\n          )\n          .join(\"/\");\n\n        return new Response(`2|REGISTERED|/${mockData}`, {\n          status: 200,\n          headers: { 'Content-Type': 'text/plain' },\n        });\n      }\n\n      // Pass through other requests\n      return originalFetch(url, options);\n    };\n  })();\n\n  // Wait for the DOM to load\n  document.addEventListener(\"DOMContentLoaded\", () => {\n    // Display instructions and speed info\n    const infoContainer = document.createElement(\"div\");\n    infoContainer.style.position = \"absolute\";\n    infoContainer.style.top = \"10px\";\n    infoContainer.style.left = \"10px\";\n    infoContainer.style.padding = \"10px\";\n    infoContainer.style.backgroundColor = \"rgba(0, 0, 0, 0.7)\";\n    infoContainer.style.color = \"white\";\n    infoContainer.style.zIndex = \"1000\";\n    infoContainer.style.fontFamily = \"Arial, sans-serif\";\n    infoContainer.style.borderRadius = \"5px\";\n\n    infoContainer.innerHTML = `<strong>Page: ${window.location.pathname.split('/').pop().replace('.html', '')}</strong><br>\n      <div style=\"display: flex; align-items: center; gap: 10px;\">\n        <button id=\"decreaseSpeed\" style=\"padding: 5px 10px;\">-</button>\n        <span id=\"speedDisplay\">Speed: 1.0x</span>\n        <button id=\"increaseSpeed\" style=\"padding: 5px 10px;\">+</button>\n      </div>`;\n\n    document.body.appendChild(infoContainer);\n\n    const updateSpeedDisplay = () => {\n      const speedDisplay = document.getElementById(\"speedDisplay\");\n      if (speedDisplay) {\n        speedDisplay.textContent = `Speed: ${speedConfig.speed.toFixed(1)}x`;\n      }\n    };\n\n    document.getElementById(\"decreaseSpeed\").addEventListener(\"click\", () => {\n      speedConfig.speed = Math.max(0.1, speedConfig.speed - 0.1);\n      updateSpeedDisplay();\n      console.log(`Speed decreased: ${speedConfig.speed.toFixed(1)}x`);\n    });\n\n    document.getElementById(\"increaseSpeed\").addEventListener(\"click\", () => {\n      speedConfig.speed += 0.1;\n      updateSpeedDisplay();\n      console.log(`Speed increased: ${speedConfig.speed.toFixed(1)}x`);\n    });\n  });\n\n  console.log(\"Godmode script loaded with speed control buttons and clan list interception.\");\n}()\n//# sourceURL=speedhackScript.js\n";
  injectPageCode(pageCode + '\n' + speedMod);
})();
