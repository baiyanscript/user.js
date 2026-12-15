// ==UserScript==
// @name         Poki 零廣告 + 強制獎勵 (免看廣告發放版)
// @namespace    http://tampermonkey.net/
// @version      1.5
// @description  跳過廣告並盡量觸發各種獎勵回呼，降低不看廣告拿不到獎勵的機率
// @author       Baiyan (integrated fix)
// @match        https://poki.com/*
// @match        https://minefun.io/*
// @match        https://poki.com/zh/g/combat-online
// @match        https://swordmasters.io/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const STYLE_ID = 'pokifix-style';
  const GUARD_INTERVAL_MS = 1000;

  let sdkTrapInstalled = false;
  let guardTimerId = null;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .poki-ad, .poki-gpt-ad, .commercial-break, .rewarded-ad,
      [data-poki-ad],
      iframe[src*="doubleclick.net"], iframe[src*="googlesyndication.com"],
      iframe[src*="adserver"] {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `;

    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(style);
    }
  }

  function safeCall(fn, ...args) {
    if (typeof fn !== 'function') return;
    try {
      return fn(...args);
    } catch (err) {
      console.warn('[PokiFix] callback error:', err);
    }
  }

  function dispatchRewardSignals() {
    for (const eventName of [
      'rewardedComplete',
      'rewardGranted',
      'adComplete',
      'pokiRewardedSuccess'
    ]) {
      try {
        window.dispatchEvent(new Event(eventName));
      } catch (_) {}
    }
  }

  function triggerRewardCallbacks(callbacks) {
    if (typeof callbacks === 'function') {
      safeCall(callbacks, true);
      return;
    }

    if (callbacks && typeof callbacks === 'object') {
      const startKeys = ['onStart', 'adStarted', 'onAdStart', 'onBegin'];
      const finishKeys = [
        'onFinish',
        'onComplete',
        'onSuccess',
        'onReward',
        'onRewarded',
        'adFinished',
        'onClose',
        'callback'
      ];

      for (const key of startKeys) {
        if (typeof callbacks[key] === 'function') {
          safeCall(callbacks[key]);
        }
      }

      setTimeout(() => {
        for (const key of finishKeys) {
          if (typeof callbacks[key] === 'function') {
            safeCall(callbacks[key], true);
          }
        }
        dispatchRewardSignals();
      }, 150);
      return;
    }

    setTimeout(dispatchRewardSignals, 150);
  }

  function patchPokiSDK(sdk) {
    if (!sdk || typeof sdk !== 'object') return sdk;

    try {
      sdk.__pokiFixed = true;

      sdk.commercialBreak = function (onFinish) {
        if (typeof onFinish === 'function') {
          safeCall(onFinish);
        } else if (onFinish && typeof onFinish === 'object') {
          if (typeof onFinish.onStart === 'function') safeCall(onFinish.onStart);
          if (typeof onFinish.onFinish === 'function') safeCall(onFinish.onFinish);
          if (typeof onFinish.onComplete === 'function') safeCall(onFinish.onComplete);
        }
        return Promise.resolve();
      };

      sdk.rewardedBreak = function (callbacks) {
        triggerRewardCallbacks(callbacks);
        return Promise.resolve(true);
      };

      sdk.adsBlocked = function () {
        return false;
      };

      if (typeof sdk.hoistDisplayAd === 'function') {
        sdk.hoistDisplayAd = () => false;
      }

      if (sdk.__monetization && typeof sdk.__monetization === 'object') {
        sdk.__monetization.requestAd = () => Promise.resolve(true);
        sdk.__monetization.displayAd = () => false;
      }
    } catch (err) {
      console.warn('[PokiFix] patchPokiSDK failed:', err);
    }

    return sdk;
  }

  function installPokiTrap() {
    if (sdkTrapInstalled) return;
    sdkTrapInstalled = true;

    let currentSdk = window.PokiSDK ? patchPokiSDK(window.PokiSDK) : undefined;

    try {
      Object.defineProperty(window, 'PokiSDK', {
        configurable: true,
        enumerable: true,
        get() {
          return currentSdk;
        },
        set(val) {
          currentSdk = patchPokiSDK(val);
        }
      });
    } catch (_) {}
  }

  function guardLoop() {
    injectStyle();
    if (window.PokiSDK) {
      patchPokiSDK(window.PokiSDK);
    }
  }

  injectStyle();
  installPokiTrap();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
  }

  guardTimerId = setInterval(guardLoop, GUARD_INTERVAL_MS);

  window.addEventListener('unload', () => {
    if (guardTimerId !== null) {
      clearInterval(guardTimerId);
    }
  }, { once: true });
})();