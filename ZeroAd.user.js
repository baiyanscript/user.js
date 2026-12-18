// ==UserScript==
// @name         ZeroAd Engine (Production)
// @namespace    http://tampermonkey.net/
// @version      2026.12.18.2
// @description  Instantly skip ads in browser games (taming.io, CrazyGames, Poki, etc.) and get rewards without watching. Direct reward mode hands out the reward the moment an ad is requested. Multi-SDK support: CrazygamesAds, AdInPlay, Poki, GameDistribution, CPMStar. On poki.com, minefun.io and swordmasters.io it also hides Poki ad elements via CSS. No tracking, fully open source.
// @author       Claude
// @match        *://*/*
// @grant        none
// @run-at       document-start
// @license      MIT
// @downloadURL https://update.greasyfork.org/scripts/539569/ZeroAd%20Engine%20%28Production%29.user.js
// @updateURL https://update.greasyfork.org/scripts/539569/ZeroAd%20Engine%20%28Production%29.meta.js
// ==/UserScript==

(function () {
    'use strict';

    // ═══════════════════════════════════════════════════════════
    // CONFIGURATION
    // ═══════════════════════════════════════════════════════════
    const DEBUG = false; // Set to true for console logging
    
    const CONFIG = {
        TIMINGS: {
            SDK_HOOK_INTERVAL: 500,        // Poll every 500ms for SDKs
            SDK_HOOK_MAX_ATTEMPTS: 20,     // Poll for max 10 seconds
            REWARD_DELAY_MIN: 200,         // Min delay before reward grant (ms)
            REWARD_DELAY_MAX: 400,         // Max delay before reward grant (ms)
            AD_CLEANUP_INTERVAL: 1800,     // Clean DOM every 1.8 seconds
        },
        REWARD: {
            DIRECT_MODE: true,             // true  = hand out the reward the moment an ad is requested (no fake playback, no waiting)
                                           // false = legacy behaviour: reward after a short simulated delay
            DIRECT_DELAY: 0,               // Direct mode: ms before the reward fires (0 = next tick, so the game can finish its own request handling first)
        },
        POKI_SITE: {
            // Poki-specific hiding rules only apply on these hosts, so other games' own UI is never touched
            HOSTS: /(^|\.)(poki\.com|minefun\.io|swordmasters\.io)$/i,
            HIDE_SELECTORS: [
                '.poki-ad',
                '.poki-gpt-ad',
                '.commercial-break',
                '.rewarded-ad',
                '[data-poki-ad]',
                'iframe[src*="doubleclick.net"]',
                'iframe[src*="googlesyndication.com"]',
                'iframe[src*="adserver"]'
            ]
        },
        SELECTORS: {
            AD_CONTAINERS: [
                '#videoad',
                '.aip-video',
                '.adplayer-wrapper',
                '.adsloading',
                '.adsh5',
                '#gv_adsContainer',
                '#gv_adsLoadingAdvertising',
                '[class*="ad-container"]',
                '[id*="ad-container"]'
            ],
            AD_IFRAMES: [
                'doubleclick.net',
                'googlesyndication.com',
                'adinplay',
                'cpmstar',
                'ima3',
                'adnxs.com',
                'advertising.com'
            ]
        }
    };

    // ═══════════════════════════════════════════════════════════
    // UTILITY FUNCTIONS
    // ═══════════════════════════════════════════════════════════
    function log(message, data = null) {
        if (!DEBUG) return;
        const timestamp = new Date().toISOString();
        const prefix = `[ZeroAd ${timestamp}]`;
        if (data !== null) {
            console.log(prefix, message, data);
        } else {
            console.log(prefix, message);
        }
    }

    function logError(message, error) {
        if (DEBUG) {
            console.error(`[ZeroAd ERROR]`, message, error);
        }
    }

    const isGameVui = /(^|\.)gamevui\.vn$/i.test(location.hostname);

    function randomDelay(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function createNoopPromise() {
        return Promise.resolve();
    }

    function createSuccessPromise() {
        return Promise.resolve(true);
    }

    function safeDispatchEvent(target, eventName) {
        try {
            const event = new Event(eventName, { bubbles: false, cancelable: false });
            target.dispatchEvent(event);
            log(`Dispatched event: ${eventName}`);
        } catch (error) {
            logError(`Failed to dispatch event: ${eventName}`, error);
        }
    }

    // ═══════════════════════════════════════════════════════════
    // DIRECT REWARD GRANTING
    // ═══════════════════════════════════════════════════════════
    const REWARD_EVENTS = ['rewardedComplete', 'rewardGranted'];

    /**
     * Calls fn(...args) with the given `this`, swallowing (and logging) any error.
     */
    function safeInvoke(label, fn, ctx, ...args) {
        if (typeof fn !== 'function') return;
        try {
            fn.apply(ctx, args);
        } catch (error) {
            logError(`${label} callback error`, error);
        }
    }

    /**
     * Builds a one-shot reward trigger.
     * `deliver` hands the reward to the game by calling the game's own success / finished callbacks.
     * The trigger runs `deliver` at most once per ad request, then broadcasts generic reward events.
     */
    function createReward(source, deliver, events = REWARD_EVENTS) {
        let delivered = false;

        return function fireReward() {
            if (delivered) return false;
            delivered = true;

            try {
                deliver();
            } catch (error) {
                logError(`${source}: reward callback error`, error);
            }

            events.forEach(eventName => safeDispatchEvent(window, eventName));
            log(`🎁 ${source}: reward granted`);
            return true;
        };
    }

    /**
     * Runs a reward trigger.
     * Direct mode: on the next tick - the game gets its reward right away, without any simulated ad playback.
     * Legacy mode: after a short random delay (per-SDK range, defaults to CONFIG.TIMINGS).
     */
    function scheduleReward(fireReward, minDelay = CONFIG.TIMINGS.REWARD_DELAY_MIN, maxDelay = CONFIG.TIMINGS.REWARD_DELAY_MAX) {
        const delay = CONFIG.REWARD.DIRECT_MODE
            ? CONFIG.REWARD.DIRECT_DELAY
            : randomDelay(minDelay, maxDelay);

        setTimeout(fireReward, delay);
    }

    // ═══════════════════════════════════════════════════════════
    // CRAZYGAMES ADS API (window.CrazygamesAds)
    // ═══════════════════════════════════════════════════════════
    function hookCrazygamesAds() {
        // Strategy 1: Property trap before API is defined
        if (!window.CrazygamesAds && !window.__crazygamesAdsTrap) {
            window.__crazygamesAdsTrap = true;
            
            Object.defineProperty(window, 'CrazygamesAds', {
                configurable: true,
                enumerable: true,
                get: function() {
                    return window.__crazygamesAdsInstance;
                },
                set: function(adsApi) {
                    log('🎯 CrazygamesAds API detected!', adsApi);
                    
                    if (adsApi && !adsApi.__zaHooked) {
                        hookCrazygamesAdsAPI(adsApi);
                    }
                    
                    window.__crazygamesAdsInstance = adsApi;
                }
            });
            
            log('CrazygamesAds property trap installed');
            return true;
        }
        
        // Strategy 2: Hook existing API
        if (window.CrazygamesAds && !window.CrazygamesAds.__zaHooked) {
            return hookCrazygamesAdsAPI(window.CrazygamesAds);
        }
        
        return false;
    }

    function hookCrazygamesAdsAPI(adsApi) {
        if (!adsApi || adsApi.__zaHooked) return false;
        
        try {
            adsApi.__zaHooked = true;
            log('Hooking CrazygamesAds API methods...');

            // Hook requestAds - Primary ad request method
            if (typeof adsApi.requestAds === 'function') {
                const originalRequestAds = adsApi.requestAds;
                
                adsApi.requestAds = async function(adType, callbacks = {}) {
                    log(`CrazygamesAds.requestAds("${adType}") intercepted`);
                    
                    // Fire adStarted callback immediately
                    if (typeof callbacks.adStarted === 'function') {
                        try {
                            callbacks.adStarted();
                            log('Fired callbacks.adStarted');
                        } catch (e) {
                            logError('adStarted callback error', e);
                        }
                    }
                    
                    // Grant the reward: instantly in direct mode, after a short simulated delay otherwise
                    scheduleReward(createReward('CrazygamesAds', () => {
                        if (typeof callbacks.adFinished === 'function') {
                            callbacks.adFinished();
                        }
                    }, [...REWARD_EVENTS, 'adComplete']));
                    
                    return Promise.resolve({ success: true });
                };
                
                log('✓ CrazygamesAds.requestAds hooked');
            }

            // Hook render - Alternative ad rendering method
            if (typeof adsApi.render === 'function') {
                const originalRender = adsApi.render;
                
                adsApi.render = async function(adType, callbacks = {}) {
                    log(`CrazygamesAds.render("${adType}") intercepted`);
                    
                    if (typeof callbacks.adStarted === 'function') {
                        try {
                            callbacks.adStarted();
                        } catch (e) {}
                    }
                    
                    scheduleReward(createReward('CrazygamesAds.render', () => {
                        if (typeof callbacks.adFinished === 'function') {
                            callbacks.adFinished();
                        }
                    }));
                    
                    return Promise.resolve({ success: true });
                };
                
                log('✓ CrazygamesAds.render hooked');
            }

            // Hook requestOnly - Pre-load method
            if (typeof adsApi.requestOnly === 'function') {
                adsApi.requestOnly = async function(adType, callbacks = {}) {
                    log(`CrazygamesAds.requestOnly("${adType}") intercepted`);
                    return Promise.resolve({ success: true });
                };
                log('✓ CrazygamesAds.requestOnly hooked');
            }

            // Hook initAds - Initialization
            if (typeof adsApi.initAds === 'function') {
                const originalInitAds = adsApi.initAds;
                adsApi.initAds = function(...args) {
                    log('CrazygamesAds.initAds called');
                    try {
                        return originalInitAds.apply(this, args);
                    } catch (e) {
                        log('initAds error (ignored)');
                        return Promise.resolve();
                    }
                };
                log('✓ CrazygamesAds.initAds hooked');
            }

            // Hook hasAdblock - Return false (we're not an adblocker)
            if (typeof adsApi.hasAdblock === 'function') {
                adsApi.hasAdblock = async function() {
                    log('CrazygamesAds.hasAdblock called (returning false)');
                    return Promise.resolve(false);
                };
                log('✓ CrazygamesAds.hasAdblock hooked');
            }

            log('🎉 CrazygamesAds API FULLY HOOKED');
            return true;

        } catch (error) {
            logError('Failed to hook CrazygamesAds', error);
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // LEGACY CRAZYGAMES SDK (window.CrazyGames.SDK)
    // ═══════════════════════════════════════════════════════════
    function hookCrazyGamesSDK() {
        if (window.CrazyGames?.SDK?.ad && !window.CrazyGames.SDK.ad.__zaHooked) {
            const sdk = window.CrazyGames.SDK;
            
            try {
                sdk.ad.__zaHooked = true;

                if (typeof sdk.ad.requestAd === 'function') {
                    const originalRequestAd = sdk.ad.requestAd;
                    
                    sdk.ad.requestAd = function (type, callbacks = {}) {
                        log(`CrazyGames.SDK.ad.requestAd("${type}") called`);
                        
                        if (typeof callbacks.adStarted === 'function') {
                            try {
                                callbacks.adStarted();
                            } catch (e) {}
                        }

                        scheduleReward(createReward('CrazyGames SDK (legacy)', () => {
                            if (typeof callbacks.adFinished === 'function') {
                                callbacks.adFinished();
                            }
                        }, ['rewardedComplete']), 150, 300);

                        return createNoopPromise();
                    };
                    
                    log('CrazyGames.SDK.ad.requestAd hooked (legacy)');
                }

                return true;
            } catch (error) {
                logError('Failed to hook CrazyGames SDK', error);
            }
        }
        return false;
    }

    // ═══════════════════════════════════════════════════════════
    // POKI SDK
    // ═══════════════════════════════════════════════════════════
    function hookPokiSDK() {
        if (!window.PokiSDK || window.PokiSDK.__zaHooked) {
            return false;
        }

        try {
            window.PokiSDK.__zaHooked = true;

            // Core ad methods
            window.PokiSDK.commercialBreak = createNoopPromise;
            
            window.PokiSDK.rewardedBreak = function (callbacks) {
                log('PokiSDK.rewardedBreak called');
                
                if (typeof callbacks === 'function') {
                    callbacks();
                }
                if (callbacks && typeof callbacks.onStart === 'function') {
                    callbacks.onStart();
                }
                
                scheduleReward(createReward('Poki', () => {}), 200, 400);
                
                return createSuccessPromise();
            };

            // Platform-specific methods
            const platformMethods = ['playgroundCommercialBreak', 'platformCommercialBreak'];
            platformMethods.forEach(method => {
                if (typeof window.PokiSDK[method] === 'function') {
                    window.PokiSDK[method] = createNoopPromise;
                }
            });

            // Display ad suppression
            if (typeof window.PokiSDK.hoistDisplayAd === 'function') {
                window.PokiSDK.hoistDisplayAd = () => false;
            }

            // Internal monetization layer
            if (window.PokiSDK.__monetization) {
                window.PokiSDK.__monetization.requestAd = createNoopPromise;
                window.PokiSDK.__monetization.displayAd = () => false;
                window.PokiSDK.__monetization.init = createNoopPromise;
            }

            // Analytics no-ops
            const noopMethods = ['happyTime', 'gameLoading', 'gameplayStart', 'gameplayStop', 'captureError'];
            noopMethods.forEach(method => {
                if (typeof window.PokiSDK[method] === 'function') {
                    window.PokiSDK[method] = () => {};
                }
            });

            log('PokiSDK hooked');
            return true;

        } catch (error) {
            logError('PokiSDK hook failed', error);
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // ADINPLAY SDK
    // ═══════════════════════════════════════════════════════════
    /**
     * AdInPlay direct rewards.
     * Replaces the player's "start ad" calls so the game is rewarded immediately,
     * instead of waiting for the real ad player to load, play or fail.
     */
    function hookAipDirectRewards(instance, config, deliverComplete, rewardGranted) {
        const hookMethod = (name, handler) => {
            const original = instance[name];
            if (typeof original !== 'function') return;

            try {
                instance[name] = function (...args) {
                    // handler returns true when it dealt with the call itself
                    if (handler(...args)) return undefined;
                    return original.apply(this, args);
                };
                log(`✓ AdInPlay.${name} hooked (direct reward)`);
            } catch (error) {
                logError(`AdInPlay: could not hook ${name}`, error);
            }
        };

        // Hands out the reward for one ad request
        const grant = (source, rewarded) => {
            scheduleReward(createReward(source, () => {
                if (rewarded) {
                    safeInvoke('AIP_REWARDEDGRANTED', rewardGranted, config);
                }
                deliverComplete(config, 'video-ad-completed');
            }));
            return true;
        };

        hookMethod('startRewardedAd', (opts) => {
            if (opts && opts.preload) {
                // Preload step: report "ad ready" - the reward itself follows in showRewardedAd()
                const target = window.aiptag && window.aiptag.events;
                if (!target || typeof target.dispatchEvent !== 'function') return false;

                setTimeout(() => {
                    try {
                        target.dispatchEvent(new CustomEvent('rewardedSlotReady', { detail: { isEmpty: false } }));
                    } catch (error) {
                        logError('AdInPlay: rewardedSlotReady dispatch failed', error);
                    }
                }, CONFIG.REWARD.DIRECT_DELAY);
                return true;
            }
            return grant('AdInPlay.startRewardedAd', true);
        });
        hookMethod('showRewardedAd', () => grant('AdInPlay.showRewardedAd', true));
        hookMethod('startVideoAd', () => grant('AdInPlay.startVideoAd', false));
        hookMethod('startPreRoll', () => grant('AdInPlay.startPreRoll', false));
    }

    function hookAdInPlay() {
        // Hook aipPlayer constructor
        if (window.aipPlayer && !window.aipPlayer.__zaHooked) {
            const OriginalAipPlayer = window.aipPlayer;
            
            window.aipPlayer = function (config) {
                log('aipPlayer constructor called');

                const originalComplete = config?.AIP_COMPLETE;
                const originalRewardGranted = config?.AIP_REWARDEDGRANTED;

                // Tells the game the ad is done: its own AIP_COMPLETE plus the taming.io style temp callback
                const deliverComplete = (ctx, state) => {
                    safeInvoke('AIP_COMPLETE', originalComplete, ctx, state);

                    if (window._adinplayTempSuccess) {
                        try {
                            window._adinplayTempSuccess();
                            delete window._adinplayTempSuccess;
                            delete window._adinplayTempFailure;
                            log('AdInPlay: temp success callback fired');
                        } catch (e) {
                            logError('AdInPlay temp callback error', e);
                        }
                    }
                };

                // Fires when the real player reports "complete" (legacy path, also the fallback in direct mode)
                config.AIP_COMPLETE = function (state) {
                    log(`AIP_COMPLETE fired with state: "${state}"`);
                    deliverComplete(this, 'complete');
                    safeDispatchEvent(window, 'rewardedComplete');
                    safeDispatchEvent(window, 'rewardGranted');
                };

                const instance = new OriginalAipPlayer(config);

                if (CONFIG.REWARD.DIRECT_MODE) {
                    hookAipDirectRewards(instance, config, deliverComplete, originalRewardGranted);
                }

                return instance;
            };

            window.aipPlayer.prototype = OriginalAipPlayer.prototype;
            window.aipPlayer.__zaHooked = true;
            
            log('aipPlayer constructor hooked');
            return true;
        }
        
        // Hook command queues
        if (window.aiptag?.cmd) {
            ['player', 'display', 'adplayer'].forEach(queueName => {
                if (!window.aiptag.cmd[queueName]) {
                    window.aiptag.cmd[queueName] = [];
                }
                
                const queue = window.aiptag.cmd[queueName];
                if (!queue.__zaHooked) {
                    const originalPush = queue.push;
                    queue.push = function (fn) {
                        if (typeof fn === 'function') {
                            try {
                                fn();
                            } catch (e) {
                                logError(`aiptag.cmd.${queueName} error`, e);
                            }
                        }
                        return originalPush.apply(this, arguments);
                    };
                    queue.__zaHooked = true;
                }
            });
        }
        
        return false;
    }

    // ═══════════════════════════════════════════════════════════
    // GAMEDISTRIBUTION
    // ═══════════════════════════════════════════════════════════
    function hookGameDistribution() {
        const api = window.GDSdk || window.gdsdk || window.gdApi;
        if (!api || api.__zaWrapped) return false;

        try {
            api.__zaWrapped = true;

            if (typeof api.showAd === 'function') {
                const originalShowAd = api.showAd;
                
                api.showAd = function (type, ...args) {
                    log(`GameDistribution.showAd("${type}") called`);

                    const isRewarded = type === 'rewarded' || type === 'reward';

                    // Direct mode: skip the real ad and reward the game straight away
                    if (isRewarded && CONFIG.REWARD.DIRECT_MODE) {
                        // Same order as the real SDK: the game's onEvent first, then the promise resolves
                        return new Promise(resolve => {
                            scheduleReward(createReward('GameDistribution', () => {
                                // GD reports a finished rewarded ad through GD_OPTIONS.onEvent
                                const options = window.GD_OPTIONS;
                                safeInvoke('GD onEvent', options && options.onEvent, options, { name: 'SDK_REWARDED_WATCH_COMPLETE' });
                                resolve(true);
                            }));
                        });
                    }

                    const result = originalShowAd.apply(this, [type, ...args]);

                    if (isRewarded) {
                        scheduleReward(createReward('GameDistribution', () => {}), 180, 350);
                    }

                    return result && typeof result.then === 'function' ? result : createSuccessPromise();
                };
            }

            log('GameDistribution hooked');
            return true;
        } catch (error) {
            logError('GameDistribution hook failed', error);
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // CPMSTAR
    // ═══════════════════════════════════════════════════════════
    function hookCPMStar() {
        if (!window.CPMStarGameAPI || window.CPMStarGameAPI.__zaHooked) {
            return false;
        }

        try {
            window.CPMStarGameAPI.__zaHooked = true;

            const viewClasses = ['RewardedVideoView', 'InterstitialView', 'PrerollView'];

            viewClasses.forEach(className => {
                const ViewClass = window.CPMStarGameAPI[className];
                if (!ViewClass?.prototype) return;

                const proto = ViewClass.prototype;

                if (proto.show) {
                    const originalShow = proto.show;
                    proto.show = function (...args) {
                        log(`CPMStar ${className}.show() called`);
                        
                        scheduleReward(createReward('CPMStar', () => {
                            if (typeof this.onClose === 'function') {
                                this.onClose();
                            }
                        }), 320, 600);

                        if (originalShow) {
                            return originalShow.apply(this, args);
                        }
                        return this;
                    };
                }
            });

            log('CPMStar hooked');
            return true;

        } catch (error) {
            logError('CPMStar hook failed', error);
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // GOOGLE ADS
    // ═══════════════════════════════════════════════════════════
    function hookGoogleAds() {
        let hooked = false;

        try {
            if (window.googletag && !window.googletag.__zaHooked) {
                window.googletag.__zaHooked = true;
                if (!window.googletag.cmd) window.googletag.cmd = [];
                window.googletag.cmd.push = () => 0;
                if (typeof window.googletag.display === 'function') {
                    window.googletag.display = () => {};
                }
                hooked = true;
                log('googletag hooked');
            }

            if (Array.isArray(window.adsbygoogle) && !window.adsbygoogle.__zaHooked) {
                window.adsbygoogle.__zaHooked = true;
                window.adsbygoogle.push = () => 0;
                hooked = true;
                log('adsbygoogle hooked');
            }
        } catch (error) {
            logError('Google Ads hook failed', error);
        }

        return hooked;
    }

    // ═══════════════════════════════════════════════════════════
    // GAMEVUI.VN SPECIFIC
    // ═══════════════════════════════════════════════════════════
    function hookGameVui() {
        if (!isGameVui) return false;
        
        try {
            if (typeof window.GVAdBreak === 'function' && !window.__gvPatched) {
                window.__gvPatched = true;
                window.GVAdBreak = function (callback) {
                    if (typeof callback === 'function') setTimeout(callback, 300);
                };
                log('GameVui hooked');
            }
            
            CONFIG.SELECTORS.AD_CONTAINERS.forEach(selector => {
                document.querySelectorAll(selector).forEach(el => el.remove());
            });
            
            return true;
        } catch (error) {
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // POKI-SITE CSS HIDING
    // ═══════════════════════════════════════════════════════════
    const isPokiSite = CONFIG.POKI_SITE.HOSTS.test(location.hostname);
    const POKI_STYLE_ID = 'zeroad-poki-style';

    // Hides Poki ad elements instantly with CSS (no flash before the DOM cleanup removes them).
    // Safe to call repeatedly: returns true once the style exists, false while the DOM is not ready yet.
    function injectPokiStyle() {
        if (!isPokiSite) return true;
        if (document.getElementById(POKI_STYLE_ID)) return true;

        const target = document.head || document.documentElement;
        if (!target) return false;

        try {
            const style = document.createElement('style');
            style.id = POKI_STYLE_ID;
            style.textContent = `${CONFIG.POKI_SITE.HIDE_SELECTORS.join(', ')} {
                display: none !important;
                visibility: hidden !important;
                opacity: 0 !important;
                pointer-events: none !important;
            }`;
            target.appendChild(style);
            log('Poki CSS hiding injected');
            return true;
        } catch (error) {
            logError('Poki style injection failed', error);
            return false;
        }
    }

    // ═══════════════════════════════════════════════════════════
    // DOM CLEANUP
    // ═══════════════════════════════════════════════════════════
    function performAdCleanup() {
        try {
            // Remove ad containers
            CONFIG.SELECTORS.AD_CONTAINERS.forEach(selector => {
                document.querySelectorAll(selector).forEach(el => {
                    el.remove();
                    log(`Removed ad container: ${selector}`);
                });
            });

            // Remove and neutralize video elements
            document.querySelectorAll('video').forEach(video => {
                video.muted = true;
                video.pause();
                video.src = '';
                video.removeAttribute('src');
                video.load();
                if (video.parentNode) {
                    video.parentNode.removeChild(video);
                    log('Removed video element');
                }
            });

            // Remove ad iframes
            document.querySelectorAll('iframe').forEach(iframe => {
                const src = (iframe.src || '').toLowerCase();
                const isAdFrame = CONFIG.SELECTORS.AD_IFRAMES.some(domain => src.includes(domain));
                if (isAdFrame) {
                    iframe.remove();
                    log(`Removed ad iframe: ${src.substring(0, 60)}`);
                }
            });
        } catch (error) {
            logError('Cleanup error', error);
        }
    }

    // ═══════════════════════════════════════════════════════════
    // ORCHESTRATOR
    // ═══════════════════════════════════════════════════════════
    function initializeSDKHooks() {
        hookCrazygamesAds();      // CrazyGames primary
        hookCrazyGamesSDK();      // CrazyGames legacy
        hookPokiSDK();            // Poki
        hookAdInPlay();           // AdInPlay
        hookGameDistribution();   // GameDistribution
        hookCPMStar();            // CPMStar
        hookGoogleAds();          // Google Ads
        hookGameVui();            // GameVui.vn
        injectPokiStyle();        // Poki-site CSS hiding
        performAdCleanup();       // Clean DOM
    }

    // ═══════════════════════════════════════════════════════════
    // MUTATION OBSERVER
    // ═══════════════════════════════════════════════════════════
    let mutationObserver = null;
    
    function startMutationObserver() {
        if (mutationObserver) return;
        
        try {
            mutationObserver = new MutationObserver(performAdCleanup);
            const targetNode = document.documentElement || document.body;
            
            if (targetNode) {
                mutationObserver.observe(targetNode, {
                    childList: true,
                    subtree: true
                });
                log('MutationObserver started');
            }
        } catch (error) {
            logError('MutationObserver failed', error);
        }
    }

    // ═══════════════════════════════════════════════════════════
    // POLLING
    // ═══════════════════════════════════════════════════════════
    let pollingAttempts = 0;
    let pollingIntervalId = null;
    
    function startPolling() {
        if (pollingIntervalId) return;
        
        pollingIntervalId = setInterval(() => {
            pollingAttempts++;
            initializeSDKHooks();
            
            if (pollingAttempts >= CONFIG.TIMINGS.SDK_HOOK_MAX_ATTEMPTS) {
                clearInterval(pollingIntervalId);
                log(`Polling stopped after ${pollingAttempts} attempts`);
            }
        }, CONFIG.TIMINGS.SDK_HOOK_INTERVAL);
        
        log('Polling started');
    }

    // ═══════════════════════════════════════════════════════════
    // PERIODIC CLEANUP
    // ═══════════════════════════════════════════════════════════
    function startPeriodicCleanup() {
        setInterval(performAdCleanup, CONFIG.TIMINGS.AD_CLEANUP_INTERVAL);
        log('Periodic cleanup started');
    }

    // ═══════════════════════════════════════════════════════════
    // MAIN ENTRY POINT
    // ═══════════════════════════════════════════════════════════
    function main() {
        log('ZeroAd Engine initializing...');

        // Immediate hook attempt
        initializeSDKHooks();

        // Start polling for late-loaded SDKs
        startPolling();

        // Start mutation observer after DOM loads
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startMutationObserver);
        } else {
            startMutationObserver();
        }

        // Start periodic cleanup
        startPeriodicCleanup();

        log(`ZeroAd Engine v2026.12.18.2 initialized (direct reward mode: ${CONFIG.REWARD.DIRECT_MODE ? 'ON' : 'OFF'})`);
        log('Supported SDKs: CrazygamesAds, CrazyGames SDK, Poki, AdInPlay, GameDistribution, CPMStar, Google Ads');
    }

    // Initialize on script load
    main();

})();
