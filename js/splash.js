
/**
 * JCE College Bus Tracker — Minimal Branded Splash Screen Controller
 * 
 * Synchronizes splash screen dismissal with the 2.8s CSS bus travel & progress animation.
 * Waits ~0.20s (within 0.15-0.25s range) after both reach endpoints, then fades out smoothly.
 */
(function () {
    'use strict';

    const POST_ANIMATION_PAUSE_MS = 200; // Wait 0.20s after 2.8s animations complete
    const FADE_OUT_DURATION_MS = 550;     // CSS fade-out transition duration

    function initSplashScreen() {
        const splashOverlay = document.getElementById('jce-splash-screen');
        if (!splashOverlay) return;

        // If navigating directly to a section hash like #campus-routes-section or #routes, bypass splash instantly
        const hash = window.location.hash;
        if (hash === '#campus-routes-section' || hash === '#routes') {
            splashOverlay.style.display = 'none';
            if (splashOverlay.parentNode) {
                splashOverlay.parentNode.removeChild(splashOverlay);
            }
            return;
        }

        const progressFill = splashOverlay.querySelector('.splash-progress-fill');
        const busRunner = splashOverlay.querySelector('.splash-bus-runner');

        let isDismissed = false;

        function triggerFadeOut() {
            if (isDismissed) return;
            isDismissed = true;

            // Trigger smooth CSS opacity fade-out
            splashOverlay.classList.add('splash-fade-out');
            splashOverlay.setAttribute('aria-hidden', 'true');

            // Cleanly remove from DOM flow after fade-out transition completes
            setTimeout(function () {
                if (splashOverlay && splashOverlay.parentNode) {
                    splashOverlay.style.display = 'none';
                    splashOverlay.parentNode.removeChild(splashOverlay);
                }
            }, FADE_OUT_DURATION_MS);
        }

        function scheduleDismissal() {
            setTimeout(triggerFadeOut, POST_ANIMATION_PAUSE_MS);
        }

        // Listen for the 2.8s animation completion on the synchronized loading progress fill
        if (progressFill) {
            progressFill.addEventListener('animationend', function (e) {
                if (e.animationName === 'loadingProgress') {
                    scheduleDismissal();
                }
            }, { once: true });
        } else if (busRunner) {
            busRunner.addEventListener('animationend', function (e) {
                if (e.animationName === 'busTravel') {
                    scheduleDismissal();
                }
            }, { once: true });
        }

        // Reliable fallback timer: 2800ms animation + 200ms pause = 3000ms
        const fallbackTimer = setTimeout(triggerFadeOut, 2800 + POST_ANIMATION_PAUSE_MS);

        // Allow instant skip on user tap/click
        splashOverlay.addEventListener('click', function () {
            clearTimeout(fallbackTimer);
            triggerFadeOut();
        }, { once: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSplashScreen);
    } else {
        initSplashScreen();
    }
})();
