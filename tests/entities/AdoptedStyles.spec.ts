import { AdoptedStyles } from '../../src/entities/AdoptedStyles';
import { Constants } from '../../src/Constants';

// Polyfill CSSStyleSheet for jsdom
if (typeof CSSStyleSheet !== 'undefined' && !CSSStyleSheet.prototype.replaceSync) {
    CSSStyleSheet.prototype.replaceSync = function (_text: string) {};
}

describe('AdoptedStyles', () => {
    let adoptedStyles: AdoptedStyles;

    beforeEach(() => {
        adoptedStyles = new AdoptedStyles(() => false);
        jest.spyOn(console, 'error').mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should create default hide and processing-hide stylesheets on construction', () => {
        expect(adoptedStyles.hideCSSStyleSheet).toBeDefined();
        expect(adoptedStyles.processingHideCSSStyleSheet).toBeDefined();
    });

    it('should add inline CSS style and get it back', () => {
        adoptedStyles.add('test-style', '.test { color: red; }', () => undefined);

        expect(adoptedStyles.has('test-style')).toBe(true);
        const sheet = adoptedStyles.get('test-style');
        expect(sheet).toBeDefined();
        expect(sheet).toBeInstanceOf(CSSStyleSheet);
    });

    describe('hide stylesheet vs W3C mode', () => {
        afterEach(() => {
            Constants.changeCompliancyWithW3C(false);
        });

        function selectorsOf(css: string): Array<string> {
            return css.slice(0, css.indexOf('{'))
                      .split(',')
                      .map(selector => selector.trim())
                      .filter(selector => selector.length > 0);
        }

        // the hide sheet is created once, in the AdoptedStyles constructor, which runs during Environment
        // static init - necessarily before config({complyWithW3C: true}). Nothing regenerates the already
        // created CSSStyleSheet, so its rule must target the hide class in both modes.
        it('should keep targeting the hide class after a switch to W3C mode', () => {
            const cssTexts: Array<string> = [];
            jest.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementation((text: string) => {
                cssTexts.push(text);
            });

            new AdoptedStyles(() => false);             // built in default (non-W3C) mode
            Constants.changeCompliancyWithW3C(true);    // ... only now does the app opt into W3C

            expect(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME).toBe('data-nb-hidden');

            const hideCss = cssTexts.find(text => text.trim().startsWith('.'));
            expect(hideCss).toBeDefined();

            const hiddenElement = document.createElement('div');
            hiddenElement.classList.add(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME);

            expect(selectorsOf(hideCss!).some(selector => hiddenElement.matches(selector))).toBe(true);
        });

        it('should target the hide class in default mode', () => {
            const cssTexts: Array<string> = [];
            jest.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementation((text: string) => {
                cssTexts.push(text);
            });

            new AdoptedStyles(() => false);

            const hideCss = cssTexts.find(text => text.trim().startsWith('.'));
            expect(hideCss).toBeDefined();

            const hiddenElement = document.createElement('div');
            hiddenElement.classList.add(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME);

            expect(selectorsOf(hideCss!).some(selector => hiddenElement.matches(selector))).toBe(true);
        });
    });

    it('should be case-insensitive for name lookup', () => {
        adoptedStyles.add('MyStyle', '.my { color: blue; }', () => undefined);

        expect(adoptedStyles.has('mystyle')).toBe(true);
        expect(adoptedStyles.has('MYSTYLE')).toBe(true);
    });

    it('should return undefined for unknown style', () => {
        expect(adoptedStyles.get('nonexistent')).toBeUndefined();
    });

    it('should log error for duplicate name', () => {
        adoptedStyles.add('dup', '.a {}', () => undefined);
        adoptedStyles.add('dup', '.b {}', () => undefined);

        expect(console.error).toHaveBeenCalled();
    });

    it('should not apply the style sanitizer to inline content', () => {
        const sanitizer = jest.fn((style: string) => style.replace(/expression\([^)]*\)/gi, ''));
        adoptedStyles.add('sanitized', '.safe { color: red; }', () => sanitizer);

        const sheet = adoptedStyles.get('sanitized');
        expect(sheet).toBeDefined();
        expect(sanitizer).not.toHaveBeenCalled();
    });

    it('should handle empty string CSS (isReady immediately)', () => {
        adoptedStyles.add('empty', '', () => undefined);
        expect(adoptedStyles.has('empty')).toBe(true);
        expect(adoptedStyles.isReady('empty')).toBe(true);
    });

    it('should report isReady for inline styles', () => {
        adoptedStyles.add('ready', '.ready {}', () => undefined);
        expect(adoptedStyles.isReady('ready')).toBe(true);
    });

    it('should log error for get() when style is not ready', () => {
        adoptedStyles.add('not-ready-style', '/styles.css', () => undefined);
        expect(adoptedStyles.isReady('not-ready-style')).toBe(false);

        const result = adoptedStyles.get('not-ready-style');
        expect(result).toBeUndefined();
        expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not ready'));
    });

    describe('tryPrepare', () => {
        const flushPromises = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            jest.useRealTimers();
            (globalThis as any).fetch = undefined;
        });

        it('should call readyCallBack(false) immediately when already ready (inline CSS)', () => {
            adoptedStyles.add('inline-css', '.test { color: red; }', () => undefined);
            const cb = jest.fn();
            const result = adoptedStyles.tryPrepare('inline-css', cb);
            expect(result).toBe(true);
            expect(cb).toHaveBeenCalledWith(false);
        });

        it('should fetch CSS from URL path and become ready', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('.fetched { color: blue; }')
            });

            adoptedStyles.add('remote-css', '/styles.css', () => undefined);
            expect(adoptedStyles.isReady('remote-css')).toBe(false);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('remote-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('remote-css')).toBe(true);
            expect(adoptedStyles.get('remote-css')).toBeInstanceOf(CSSStyleSheet);
        });

        it('should handle fetch returning error status (cb fired even though not ready)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 404,
                statusText: 'Not Found',
                text: () => Promise.resolve('')
            });

            adoptedStyles.add('err-css', '/missing.css', () => undefined);
            const cb = jest.fn();
            adoptedStyles.tryPrepare('err-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalled();
            expect(adoptedStyles.isReady('err-css')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should handle fetch returning empty body (cb fired even though not ready)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('')
            });

            adoptedStyles.add('empty-css', '/empty.css', () => undefined);
            const cb = jest.fn();
            adoptedStyles.tryPrepare('empty-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not a string or this string is empty'));
            expect(adoptedStyles.isReady('empty-css')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should use ITemplateProvider returning string synchronously', () => {
            const provider = { get: () => '.provided { display: block; }' };
            adoptedStyles.add('sync-prov-css', provider as any, () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('sync-prov-css', cb);
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('sync-prov-css')).toBe(true);
        });

        it('should use ITemplateProvider returning Promise', async () => {
            const provider = { get: () => Promise.resolve('.async { margin: 0; }') };
            adoptedStyles.add('async-prov-css', provider as any, () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('async-prov-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('async-prov-css')).toBe(true);
        });

        it('should handle ITemplateProvider returning empty value (cb fired even though not ready)', () => {
            const provider = { get: () => '' };
            adoptedStyles.add('empty-prov-css', provider as any, () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('empty-prov-css', cb);
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not a string or this string is empty'));
            expect(adoptedStyles.isReady('empty-prov-css')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should log error when no style source found (cb fired even though not ready)', () => {
            const invalidProvider = { noGet: true };
            adoptedStyles.add('no-src-css', invalidProvider as any, () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('no-src-css', cb);
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('neither a style template'));
            expect(adoptedStyles.isReady('no-src-css')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should release fetchInProgress after error in non-debug mode (callbacks always fire)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 500,
                statusText: 'Server Error',
                text: () => Promise.resolve('')
            });

            adoptedStyles.add('stuck-css', '/fail.css', () => undefined);

            const cb1 = jest.fn();
            adoptedStyles.tryPrepare('stuck-css', cb1);
            await flushPromises();
            jest.runAllTimers();

            // Error logged and not ready, but the callback is now always fired so the fetch lock is released
            expect(console.error).toHaveBeenCalled();
            expect(adoptedStyles.isReady('stuck-css')).toBe(false);
            expect(cb1).toHaveBeenCalledWith(true);

            // Second attempt is able to retry (fetchInProgress was released) and its callback fires too
            const cb2 = jest.fn();
            adoptedStyles.tryPrepare('stuck-css', cb2);
            await flushPromises();
            jest.runAllTimers();
            expect(cb2).toHaveBeenCalledWith(true);
        });

        it('should isolate exceptions thrown by one readyCallBack from sibling callbacks (M-23)', async () => {
            // The triggerReadyCallBacks loop wraps each callback in its own try/catch so a throwing
            // callback does not abort delivery to the rest.
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('.ok { color: blue; }')
            });

            adoptedStyles.add('isolated-css', '/ok.css', () => undefined);

            const cb1 = jest.fn(() => { throw new Error('cb1 failed'); });
            const cb2 = jest.fn();
            adoptedStyles.tryPrepare('isolated-css', cb1);
            adoptedStyles.tryPrepare('isolated-css', cb2);

            await flushPromises();
            jest.runAllTimers();

            expect(cb1).toHaveBeenCalled();
            expect(cb2).toHaveBeenCalledWith(true);
        });

        it('should queue multiple callbacks when fetch is in progress', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('.queued { padding: 0; }')
            });

            adoptedStyles.add('queued-css', '/queued.css', () => undefined);

            const cb1 = jest.fn();
            const cb2 = jest.fn();
            adoptedStyles.tryPrepare('queued-css', cb1);
            adoptedStyles.tryPrepare('queued-css', cb2);

            await flushPromises();
            jest.runAllTimers();

            expect(cb1).toHaveBeenCalledWith(true);
            expect(cb2).toHaveBeenCalledWith(true);
        });

        it('should set error message as style in debug mode', () => {
            adoptedStyles = new AdoptedStyles(() => true);
            jest.spyOn(console, 'error').mockImplementation();

            const invalidProvider = { noGet: true };
            adoptedStyles.add('debug-css', invalidProvider as any, () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('debug-css', cb);
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('debug-css')).toBe(true);
        });

        it('should apply style sanitizer during setStyleTemplate', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('.fetched { color: red; }')
            });

            const sanitizer = jest.fn((css: string) => css.replace('red', 'blue'));
            adoptedStyles.add('san-css', '/sanitized.css', () => sanitizer);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('san-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(sanitizer).toHaveBeenCalledWith('.fetched { color: red; }');
            expect(adoptedStyles.isReady('san-css')).toBe(true);
        });

        it('should handle fetch with debug mode showing error as style in error-status case', async () => {
            adoptedStyles = new AdoptedStyles(() => true);
            jest.spyOn(console, 'error').mockImplementation();

            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 500,
                statusText: 'Internal Server Error',
                text: () => Promise.resolve('')
            });

            adoptedStyles.add('debug-err-css', '/debug-err.css', () => undefined);

            const cb = jest.fn();
            adoptedStyles.tryPrepare('debug-err-css', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('debug-err-css')).toBe(true);
        });
    });

    describe('L-52a: with showDebugInfo on, a throwing sanitizer on the error template still releases the callbacks', () => {
        const flushPromises = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
        const throwingSanitizer = () => (_text: string): string => { throw new Error('sanitize-boom'); };

        beforeEach(() => {
            jest.useFakeTimers();
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('fetched content')
            });
            adoptedStyles = new AdoptedStyles(() => true);
        });

        afterEach(() => {
            jest.useRealTimers();
            (globalThis as any).fetch = undefined;
        });

        it('adopted style', async () => {
            adoptedStyles.add('l52', '/l52.css', throwingSanitizer);

            const cb = jest.fn();
            expect(adoptedStyles.tryPrepare('l52', cb)).toBe(true);
            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `,
                "fetchData errorCallBack failed for template '/l52.css' with exception: Error: sanitize-boom.");
            expect(cb).toHaveBeenCalledWith(true);
            expect(adoptedStyles.isReady('l52')).toBe(false);

            // Not stuck in progress: the next attempt fetches again.
            const cb2 = jest.fn();
            expect(adoptedStyles.tryPrepare('l52', cb2)).toBe(true);
            await flushPromises();
            jest.runAllTimers();
            expect(cb2).toHaveBeenCalledWith(true);
            expect((globalThis as any).fetch).toHaveBeenCalledTimes(2);
        });
    });
});
