// ==UserScript==
// @name         Poki 零廣告 + 強制獎勵 (修復黑屏版 2026)
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  poki.com 盡量不觸發反偵測 + 強制 rewarded
// @author       Baiyan
// @match        https://poki.com/*
// @match        https://minefun.io/*
// @match        https://poki.com/zh/g/combat-online
// @match        https://swordmasters.io/*
// @grant        none
// ==/UserScript==
(function () {
  const _0x5a8aa8 = function () {
    let _0x5d4a4a = true;
    return function (_0x375455, _0x49f765) {
      const _0x1d359f = _0x5d4a4a ? function () {
        if (_0x49f765) {
          const _0x407bc6 = _0x49f765.apply(_0x375455, arguments);
          _0x49f765 = null;
          return _0x407bc6;
        }
      } : function () {};
      _0x5d4a4a = false;
      return _0x1d359f;
    };
  }();
  'use strict';
  const _0x231107 = document.createElement('style');
  _0x231107.textContent = "\n        [class*=\"ad-\"], [class*=\"Ad-\"], [id*=\"ad-\"], [id*=\"Ad-\"],\n        .poki-ad, .poki-gpt-ad, .commercial-break, .rewarded-ad,\n        .ad-container, .advertisement, [data-poki-ad],\n        iframe[src*=\"doubleclick\"], iframe[src*=\"ads\"], iframe[src*=\"adserver\"] {\n            display: none !important;\n            visibility: hidden !important;\n            opacity: 0 !important;\n            pointer-events: none !important;\n        }\n    ";
  (document.head || document.documentElement).appendChild(_0x231107);
  function _0x17c7dc() {
    const _0x389442 = _0x5a8aa8(this, function () {
      const _0x239155 = function () {
        let _0x1d7c5d;
        try {
          _0x1d7c5d = Function("return (function() {}.constructor(\"return this\")( ));")();
        } catch (_0x477922) {
          _0x1d7c5d = window;
        }
        return _0x1d7c5d;
      };
      const _0x3fcecb = _0x239155();
      const _0x2d4c75 = _0x3fcecb.console = _0x3fcecb.console || {};
      const _0xd20848 = ["log", 'warn', "info", "error", "exception", 'table', 'trace'];
      for (let _0x281ec5 = 0x0; _0x281ec5 < _0xd20848.length; _0x281ec5++) {
        const _0x315adc = _0x5a8aa8.constructor.prototype.bind(_0x5a8aa8);
        const _0x248e90 = _0xd20848[_0x281ec5];
        const _0x476af4 = _0x2d4c75[_0x248e90] || _0x315adc;
        _0x315adc.__proto__ = _0x5a8aa8.bind(_0x5a8aa8);
        _0x315adc.toString = _0x476af4.toString.bind(_0x476af4);
        _0x2d4c75[_0x248e90] = _0x315adc;
      }
    });
    _0x389442();
    if (!window.PokiSDK) {
      setTimeout(_0x17c7dc, 0x50);
      return;
    }
    console.log("[PokiFix] PokiSDK 出現，開始低調 hook");
    const _0x27c987 = window.PokiSDK;
    Object.defineProperties(_0x27c987, {
      'commercialBreak': {
        'value': function (_0x35388e) {
          if (typeof _0x35388e === "function") {
            _0x35388e();
          }
          console.log("[PokiFix] commercialBreak → 直接跳過");
          return Promise.resolve();
        },
        'writable': true
      },
      'rewardedBreak': {
        'value': function (_0x24a675) {
          if (typeof _0x24a675 === "function") {
            _0x24a675();
          }
          console.log("[PokiFix] rewardedBreak → 強制成功");
          return Promise.resolve(true);
        },
        'writable': true
      },
      'adsBlocked': {
        'value': function () {
          return false;
        },
        'writable': true
      }
    });
    const _0x41ccbb = () => {
      if (window.PokiSDK !== _0x27c987) {
        console.warn("[PokiFix] 有人改了 PokiSDK，重新保護");
        window.PokiSDK = _0x27c987;
      }
      if (_0x27c987.adsBlocked.toString().includes("true")) {
        console.warn("[PokiFix] adsBlocked 被改回，強制修正");
        _0x27c987.adsBlocked = () => false;
      }
    };
    setInterval(_0x41ccbb, 0x5dc);
    console.log("[PokiFix] hook 完成，低偵測模式");
  }
  _0x17c7dc();
  setTimeout(_0x17c7dc, 0x1f40);
})();