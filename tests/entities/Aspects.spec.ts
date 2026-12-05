import { Aspects } from '../../src/entities/Aspects';
import { Injectables } from '../../src/entities/Injectables';
import { IAspectContext } from '../../src/interfaces/contexts/IAspectContext';
import { Constants } from '../../src/Constants';
import { ElementManipulations } from '../../src/models/injections/ElementManipulations';
import { ElementSubscriptions } from '../../src/models/injections/ElementSubscriptions';
import { ChangeDetector } from '../../src/models/injections/ChangeDetector';

// Polyfill CSSStyleSheet for jsdom
if (typeof CSSStyleSheet !== 'undefined' && !CSSStyleSheet.prototype.replaceSync) {
    CSSStyleSheet.prototype.replaceSync = function (_text: string) {};
}

describe('Aspects', () => {
    let injectables: Injectables;
    let aspects: Aspects;

    beforeEach(() => {
        injectables = new Injectables();
        aspects = new Aspects(injectables, () => false);
        jest.spyOn(console, 'error').mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should add an aspect and has() returns true', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('my-aspect', MyAspect as any, [], undefined, undefined, () => undefined);
        expect(aspects.has('my-aspect')).toBe(true);
    });

    it('should be case-insensitive on lookup', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('MyAspect', MyAspect as any, [], undefined, undefined, () => undefined);
        expect(aspects.has('myaspect')).toBe(true);
        expect(aspects.has('MYASPECT')).toBe(true);
    });

    it('should log error for duplicate name', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('dup', MyAspect as any, [], undefined, undefined, () => undefined);
        aspects.add('dup', MyAspect as any, [], undefined, undefined, () => undefined);
        expect(console.error).toHaveBeenCalled();
    });

    it('should add aspect with inline styles', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('styled', MyAspect as any, [], ':host { color: red; }', undefined, () => undefined);
        expect(aspects.has('styled')).toBe(true);

        const styles = aspects.getStyles('styled');
        expect(styles).toBeDefined();
    });

    it('should add aspect with adopted style names', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('adopted', MyAspect as any, [], undefined, ['style-a', 'style-b'], () => undefined);
        expect(aspects.has('adopted')).toBe(true);

        const styles = aspects.getStyles('adopted');
        expect(styles).toBeDefined();
        expect(styles![1]).toEqual(['style-a', 'style-b']);
    });

    it('should instantiate an aspect context', () => {
        class MyAspect implements IAspectContext {
            data: any;
        }

        aspects.add('inst', MyAspect as any, [], undefined, undefined, () => undefined);
        const result = aspects.instantiate('inst');
        expect(result).toBeDefined();
        expect(result![0]).toBeInstanceOf(MyAspect);
    });

    it('should return undefined for unknown aspect instantiate', () => {
        const result = aspects.instantiate('nonexistent');
        expect(result).toBeUndefined();
    });

    it('should return undefined for unknown aspect getStyles', () => {
        const result = aspects.getStyles('nonexistent');
        expect(result).toBeUndefined();
    });

    it('should mark isReady for aspects without styles', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('nostyle', MyAspect as any, [], undefined, undefined, () => undefined);
        expect(aspects.isReady('nostyle')).toBe(true);
    });

    it('should still instantiate when aspect is registered but not ready', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('not-ready', MyAspect as any, [], '/styles.css', undefined, () => undefined);
        expect(aspects.isReady('not-ready')).toBe(false);

        const result = aspects.instantiate('not-ready');
        expect(result).toBeDefined();
        expect(result![0]).toBeInstanceOf(MyAspect);
    });

    it('should log error and return undefined for getStyles when aspect is not ready', () => {
        class MyAspect implements IAspectContext {}

        aspects.add('not-ready-style', MyAspect as any, [], '/styles.css', undefined, () => undefined);
        expect(aspects.isReady('not-ready-style')).toBe(false);

        const result = aspects.getStyles('not-ready-style');
        expect(result).toBeUndefined();
        expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not ready'));
    });

    it('should return correct hasStyles flag from instantiate', () => {
        class WithStyles implements IAspectContext {}
        class NoStyles implements IAspectContext {}

        aspects.add('has-styles', WithStyles as any, [], ':host { color: red; }', undefined, () => undefined);
        aspects.add('no-styles', NoStyles as any, [], undefined, undefined, () => undefined);

        const withResult = aspects.instantiate('has-styles');
        expect(withResult).toBeDefined();
        expect(withResult![1]).toBe(true);

        const noResult = aspects.instantiate('no-styles');
        expect(noResult).toBeDefined();
        expect(noResult![1]).toBe(false);
    });

    it('should add aspect with style provider (object)', () => {
        class MyAspect implements IAspectContext {}
        const provider = { get: () => ':host { display: block; }' };
        aspects.add('prov-aspect', MyAspect as any, [], provider as any, undefined, () => undefined);
        expect(aspects.has('prov-aspect')).toBe(true);
        expect(aspects.isReady('prov-aspect')).toBe(false);
    });

    it('should add aspect with .css path', () => {
        class MyAspect implements IAspectContext {}
        aspects.add('css-path', MyAspect as any, [], '/styles.css', undefined, () => undefined);
        expect(aspects.has('css-path')).toBe(true);
        expect(aspects.isReady('css-path')).toBe(false);
    });

    it('should detect inline style with { character', () => {
        class MyAspect implements IAspectContext {}
        aspects.add('inline-brace', MyAspect as any, [], ':host { color: red; }', undefined, () => undefined);
        expect(aspects.isReady('inline-brace')).toBe(true);
    });

    it('should detect inline style with newline character', () => {
        class MyAspect implements IAspectContext {}
        aspects.add('inline-nl', MyAspect as any, [], ':host\n{ color: red; }', undefined, () => undefined);
        expect(aspects.isReady('inline-nl')).toBe(true);
    });

    it('should detect inline style with tab character', () => {
        class MyAspect implements IAspectContext {}
        aspects.add('inline-tab', MyAspect as any, [], ':host\t{ color: red; }', undefined, () => undefined);
        expect(aspects.isReady('inline-tab')).toBe(true);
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

        it('should call readyCallBack(false) immediately when already ready', () => {
            class MyAspect implements IAspectContext {}
            aspects.add('ready-a', MyAspect as any, [], ':host { color: red; }', undefined, () => undefined);

            const cb = jest.fn();
            const result = aspects.tryPrepare('ready-a', cb);
            expect(result).toBe(true);
            expect(cb).toHaveBeenCalledWith(false);
        });

        it('should fetch CSS from URL path and become ready', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve(':host { color: blue; }')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('remote-a', MyAspect as any, [], '/aspect.css', undefined, () => undefined);
            expect(aspects.isReady('remote-a')).toBe(false);

            const cb = jest.fn();
            aspects.tryPrepare('remote-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(aspects.isReady('remote-a')).toBe(true);
        });

        it('should handle fetch returning error status (cb fired even though not ready)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 404,
                statusText: 'Not Found',
                text: () => Promise.resolve('')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('err-a', MyAspect as any, [], '/missing.css', undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('err-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalled();
            expect(aspects.isReady('err-a')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should handle fetch returning empty body (cb fired even though not ready)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve('')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('empty-a', MyAspect as any, [], '/empty.css', undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('empty-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not a string or this string is empty'));
            expect(aspects.isReady('empty-a')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should use ITemplateProvider returning string synchronously', () => {
            class MyAspect implements IAspectContext {}
            const provider = { get: () => ':host { display: block; }' };
            aspects.add('sync-prov-a', MyAspect as any, [], provider as any, undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('sync-prov-a', cb);
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(aspects.isReady('sync-prov-a')).toBe(true);
        });

        it('should use ITemplateProvider returning Promise', async () => {
            class MyAspect implements IAspectContext {}
            const provider = { get: () => Promise.resolve(':host { margin: 0; }') };
            aspects.add('async-prov-a', MyAspect as any, [], provider as any, undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('async-prov-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(aspects.isReady('async-prov-a')).toBe(true);
        });

        it('should handle ITemplateProvider returning empty value (cb fired even though not ready)', () => {
            class MyAspect implements IAspectContext {}
            const provider = { get: () => '' };
            aspects.add('empty-prov-a', MyAspect as any, [], provider as any, undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('empty-prov-a', cb);
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, expect.stringContaining('not a string or this string is empty'));
            expect(aspects.isReady('empty-prov-a')).toBe(false);
            expect(cb).toHaveBeenCalledWith(true);
        });

        it('should log error when no style source found', () => {
            class MyAspect implements IAspectContext {}
            aspects.add('no-src-a', MyAspect as any, [], undefined as any, undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('no-src-a', cb);

            // undefined/no style → isStyleTemplateReady = true in constructor, so readyCallBack(false)
            expect(cb).toHaveBeenCalledWith(false);
        });

        it('should release fetchInProgress after error in non-debug mode (callbacks always fire)', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 500,
                statusText: 'Server Error',
                text: () => Promise.resolve('')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('stuck-a', MyAspect as any, [], '/fail.css', undefined, () => undefined);

            const cb1 = jest.fn();
            aspects.tryPrepare('stuck-a', cb1);
            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalled();
            expect(aspects.isReady('stuck-a')).toBe(false);
            expect(cb1).toHaveBeenCalledWith(true);

            // Second attempt is able to retry (fetchInProgress was released) and its callback fires too
            const cb2 = jest.fn();
            aspects.tryPrepare('stuck-a', cb2);
            await flushPromises();
            jest.runAllTimers();
            expect(cb2).toHaveBeenCalledWith(true);
        });

        it('should queue multiple callbacks when fetch is in progress', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve(':host { padding: 0; }')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('queued-a', MyAspect as any, [], '/queued.css', undefined, () => undefined);

            const cb1 = jest.fn();
            const cb2 = jest.fn();
            aspects.tryPrepare('queued-a', cb1);
            aspects.tryPrepare('queued-a', cb2);

            await flushPromises();
            jest.runAllTimers();

            expect(cb1).toHaveBeenCalledWith(true);
            expect(cb2).toHaveBeenCalledWith(true);
        });


        it('should set error as style in debug mode', async () => {
            aspects = new Aspects(injectables, () => true);
            jest.spyOn(console, 'error').mockImplementation();

            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: false,
                status: 500,
                statusText: 'Server Error',
                text: () => Promise.resolve('')
            });

            class MyAspect implements IAspectContext {}
            aspects.add('debug-a', MyAspect as any, [], '/debug.css', undefined, () => undefined);

            const cb = jest.fn();
            aspects.tryPrepare('debug-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(cb).toHaveBeenCalledWith(true);
            expect(aspects.isReady('debug-a')).toBe(true);
        });

        it('should apply style sanitizer during fetch', async () => {
            (globalThis as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                text: () => Promise.resolve(':host { color: red; }')
            });

            class MyAspect implements IAspectContext {}
            const sanitizer = jest.fn((css: string) => css.replace('red', 'blue'));
            aspects.add('san-a', MyAspect as any, [], '/sanitized.css', undefined, () => sanitizer);

            const cb = jest.fn();
            aspects.tryPrepare('san-a', cb);

            await flushPromises();
            jest.runAllTimers();

            expect(sanitizer).toHaveBeenCalledWith(':host { color: red; }');
            expect(aspects.isReady('san-a')).toBe(true);
        });

        it('should not apply the style sanitizer to an inline style', () => {
            class MyAspect implements IAspectContext {}
            const sanitizer = jest.fn((css: string) => css.replace('red', 'blue'));
            aspects.add('san-inline-a', MyAspect as any, [], ':host { color: red; }', undefined, () => sanitizer);

            expect(aspects.isReady('san-inline-a')).toBe(true);
            expect(sanitizer).not.toHaveBeenCalled();
        });
    });

    describe('adopted style names', () => {
        // The Aspects handler gates its adopted-style push on
        // `adoptedStyleNames.length === collectedSheets.size`, where the map is keyed by name.
        // A repeated name would make that gate unreachable, so the dedupe below is what keeps
        // it satisfiable — it belongs to the registration path, not the handler.
        it('should remove repeated adopted style names at registration', () => {
            class MyAspect implements IAspectContext {}
            aspects.add('dedupe-a', MyAspect as any, [], undefined,
                        ['a', 'a', 'b', 'a'], () => undefined);

            expect(aspects.getStyles('dedupe-a')?.[1]).toEqual(['a', 'b']);
        });

        it('should keep first-occurrence declared order when deduping', () => {
            class MyAspect implements IAspectContext {}
            aspects.add('dedupe-order-a', MyAspect as any, [], undefined,
                        ['z', 'a', 'z', 'm'], () => undefined);

            expect(aspects.getStyles('dedupe-order-a')?.[1]).toEqual(['z', 'a', 'm']);
        });

        it('should not dedupe case variants, since the filter is case-sensitive', () => {
            // Characterization: adopted-style *lookup* is case-insensitive, so both entries
            // resolve to the same sheet. The handler adopts it once and the usage count is
            // incremented once per entry — symmetric with dispose, which decrements once per
            // entry, so this does not leak. See the handler spec for that half.
            class MyAspect implements IAspectContext {}
            aspects.add('case-a', MyAspect as any, [], undefined,
                        ['Shared', 'shared'], () => undefined);

            expect(aspects.getStyles('case-a')?.[1]).toEqual(['Shared', 'shared']);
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
            aspects = new Aspects(injectables, () => true);
        });

        afterEach(() => {
            jest.useRealTimers();
            (globalThis as any).fetch = undefined;
        });

        it('aspect style', async () => {
            class MyAspect implements IAspectContext {}
            aspects.add('l52', MyAspect as any, [], '/l52.css', undefined, throwingSanitizer);

            const cb = jest.fn();
            expect(aspects.tryPrepare('l52', cb)).toBe(true);
            await flushPromises();
            jest.runAllTimers();

            expect(console.error).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `,
                "fetchData errorCallBack failed for template '/l52.css' with exception: Error: sanitize-boom.");
            expect(cb).toHaveBeenCalledWith(true);
            expect(aspects.isReady('l52')).toBe(false);

            // Not stuck in progress: the next attempt fetches again.
            const cb2 = jest.fn();
            expect(aspects.tryPrepare('l52', cb2)).toBe(true);
            await flushPromises();
            jest.runAllTimers();
            expect(cb2).toHaveBeenCalledWith(true);
            expect((globalThis as any).fetch).toHaveBeenCalledTimes(2);
        });
    });

    describe('getDependencies', () => {
        it('should return undefined for an unknown aspect', () => {
            expect(aspects.getDependencies('missing')).toBeUndefined();
        });

        it('should return the dependencies registered with the aspect', () => {
            class Injecting implements IAspectContext {}
            aspects.add('injecting', Injecting as any, [ElementManipulations as any, ChangeDetector as any], undefined, undefined, () => undefined);

            const dependencies = aspects.getDependencies('injecting')!;
            expect(dependencies.has(ElementManipulations as any)).toBe(true);
            expect(dependencies.has(ChangeDetector as any)).toBe(true);
            expect(dependencies.has(ElementSubscriptions as any)).toBe(false);
        });

        it('should be case-insensitive like every other aspect lookup', () => {
            class Injecting implements IAspectContext {}
            aspects.add('MyInjecting', Injecting as any, [ElementSubscriptions as any], undefined, undefined, () => undefined);

            expect(aspects.getDependencies('myinjecting')!.has(ElementSubscriptions as any)).toBe(true);
            expect(aspects.getDependencies('MYINJECTING')).toBe(aspects.getDependencies('MyInjecting'));
        });

        it('should return an empty set for an aspect without dependencies', () => {
            class Plain implements IAspectContext {}
            aspects.add('plain', Plain as any, [], undefined, undefined, () => undefined);

            expect(aspects.getDependencies('plain')!.size).toBe(0);
        });
    });
});
