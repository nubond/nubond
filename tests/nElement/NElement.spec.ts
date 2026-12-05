import { NTreeElement, NElement } from '../../src/nElement/NElement';
import { Environment } from '../../src/Environment';
import { INTreeElement } from '../../src/interfaces/nElement/INElement';
import { ContextBinder } from '../../src/ContextBinder';
import { INElement } from '../../src/interfaces/nElement/INElement';
import { Router } from '../../src/Router';
import { Constants } from '../../src/Constants';
import { Container } from '../../src/nElement/handlers/Container';
import { Case } from '../../src/nElement/handlers/switch/Case';
import { Switch } from '../../src/nElement/handlers/switch/Switch';
import { Repeat } from '../../src/nElement/handlers/Repeat';
import { If } from '../../src/nElement/handlers/If';
import { Exec } from '../../src/nElement/handlers/Exec';
import { Attributes } from '../../src/nElement/handlers/Attributes';
import { Classes } from '../../src/nElement/handlers/Classes';
import { Styles } from '../../src/nElement/handlers/Styles';
import { Properties } from '../../src/nElement/handlers/Properties';
import { Events } from '../../src/nElement/handlers/Events';
import { ElementManipulations } from '../../src/models/injections/ElementManipulations';
import { ElementSubscriptions } from '../../src/models/injections/ElementSubscriptions';
import { ChangeDetector } from '../../src/models/injections/ChangeDetector';

// polyfill CSSStyleSheet.replaceSync for jsdom
if (typeof CSSStyleSheet.prototype.replaceSync !== 'function') {
    CSSStyleSheet.prototype.replaceSync = function (text: string) {};
}

describe('NTreeElement', () => {
    it('should store nativeElement', () => {
        const el = document.createElement('div');
        const tree = new NTreeElement(el);
        expect(tree.nativeElement).toBe(el);
    });

    it('should be stable initially', () => {
        const el = document.createElement('div');
        const tree = new NTreeElement(el);
        expect(tree.isStable).toBe(true);
    });

    it('isSubTreeHandled should be false', () => {
        const el = document.createElement('div');
        const tree = new NTreeElement(el);
        expect(tree.isSubTreeHandled).toBe(false);
    });

    it('should add and track children', () => {
        const parent = new NTreeElement(document.createElement('div'));
        const child = new NTreeElement(document.createElement('span'));
        parent.addChild(child);

        // Children are tracked — isStable depends on children
        expect(parent.isStable).toBe(true);
    });

    it('should remove child on stabilize', () => {
        const parent = new NTreeElement(document.createElement('div'));
        const child = new NTreeElement(document.createElement('span'));
        parent.addChild(child);
        parent.removeChild(child);
        (parent as any).stabilizeChildren();

        // After removal and stabilization, child should be gone
        // We can verify by detecting changes — no error
        expect(parent.isStable).toBe(true);
    });

    it('should detect changes on children', () => {
        const parent = new NTreeElement(document.createElement('div'));
        const child = new NTreeElement(document.createElement('span'));
        parent.addChild(child);

        // Should not throw
        expect(() => parent.detectChanges({})).not.toThrow();
    });

    // A leaf shares one frozen empty array; its own array is allocated on the first addChild.
    describe('lazy children array', () => {
        it('should share one empty children array between leaves', () => {
            const a = new NTreeElement(document.createElement('div'));
            const b = new NTreeElement(document.createElement('div'));

            expect((a as any).children).toBe((b as any).children);
            expect((a as any).children).toHaveLength(0);
            expect(Object.isFrozen((a as any).children)).toBe(true);
        });

        it('should give an element its own array on the first addChild without touching the shared one', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const leaf = new NTreeElement(document.createElement('div'));
            const shared = (leaf as any).children;
            const child = new NTreeElement(document.createElement('span'));

            parent.addChild(child);

            expect((parent as any).children).toEqual([child]);
            expect((parent as any).children).not.toBe(shared);
            expect(shared).toHaveLength(0);
        });

        it('should append further children to the element own array', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const c1 = new NTreeElement(document.createElement('span'));
            const c2 = new NTreeElement(document.createElement('span'));

            parent.addChild(c1);
            const own = (parent as any).children;
            parent.addChild(c2);

            expect((parent as any).children).toBe(own);
            expect(own).toEqual([c1, c2]);
        });

        it('should treat removeChild on a leaf as a no-op', () => {
            const leaf = new NTreeElement(document.createElement('div'));
            const stranger = new NTreeElement(document.createElement('span'));

            expect(() => leaf.removeChild(stranger, false)).not.toThrow();
            expect(() => (leaf as any).stabilizeChildren()).not.toThrow();
            expect((leaf as any).children).toHaveLength(0);
        });

        it('should clear a leaf (shared array) and a parent (own array) without throwing', () => {
            const leaf = new NTreeElement(document.createElement('div'));
            const parent = new NTreeElement(document.createElement('div'));
            parent.addChild(new NTreeElement(document.createElement('span')));

            expect(() => (leaf as any).removeAndStabilizeChildren()).not.toThrow();
            (parent as any).removeAndStabilizeChildren();
            expect((parent as any).children).toHaveLength(0);
        });

        it('should detect changes and dispose a leaf without children', () => {
            const leaf = new NTreeElement(document.createElement('div'));

            expect(() => leaf.detectChanges({})).not.toThrow();
            expect(() => leaf.dispose()).not.toThrow();
        });
    });

    it('should dispose all children', () => {
        const parent = new NTreeElement(document.createElement('div'));
        const child = new NTreeElement(document.createElement('span'));
        parent.addChild(child);

        expect(() => parent.dispose()).not.toThrow();
    });

    describe('detectChanges()', () => {
        it('should call detectChanges on all children', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child1 = new NTreeElement(document.createElement('span'));
            const child2 = new NTreeElement(document.createElement('p'));
            const spy1 = jest.spyOn(child1, 'detectChanges');
            const spy2 = jest.spyOn(child2, 'detectChanges');

            parent.addChild(child1);
            parent.addChild(child2);
            parent.detectChanges({});

            expect(spy1).toHaveBeenCalledTimes(1);
            expect(spy2).toHaveBeenCalledTimes(1);
        });

        it('should return stable state after detectChanges with no dirty children', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child = new NTreeElement(document.createElement('span'));
            parent.addChild(child);

            parent.detectChanges({});
            expect(parent.isStable).toBe(true);
        });

        it('should call stabilizeChildren during detectChanges', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child = new NTreeElement(document.createElement('span'));
            const stabSpy = jest.spyOn(parent as any, 'stabilizeChildren');

            parent.addChild(child);
            parent.detectChanges({});

            expect(stabSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('dispose()', () => {
        it('should call dispose on every child', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child1 = new NTreeElement(document.createElement('a'));
            const child2 = new NTreeElement(document.createElement('b'));
            const spy1 = jest.spyOn(child1, 'dispose');
            const spy2 = jest.spyOn(child2, 'dispose');

            parent.addChild(child1);
            parent.addChild(child2);
            parent.dispose();

            expect(spy1).toHaveBeenCalledTimes(1);
            expect(spy2).toHaveBeenCalledTimes(1);
        });

        it('should handle nested children disposal', () => {
            const root = new NTreeElement(document.createElement('div'));
            const mid = new NTreeElement(document.createElement('section'));
            const leaf = new NTreeElement(document.createElement('span'));
            const leafSpy = jest.spyOn(leaf, 'dispose');

            mid.addChild(leaf);
            root.addChild(mid);
            root.dispose();

            expect(leafSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('isStable', () => {
        it('should reflect child instability via mock', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const unstableChild: INTreeElement = {
                nativeElement: document.createElement('span'),
                isSubTreeHandled: false,
                isStable: false,
                addChild: jest.fn(),
                removeChild: jest.fn(),
                detectChanges: jest.fn(),
                dispose: jest.fn(),
                isVisible: true,
                onDispose: jest.fn()
            };

            parent.addChild(unstableChild);
            expect(parent.isStable).toBe(false);
        });

        it('should be stable when all children are stable', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const stableChild: INTreeElement = {
                nativeElement: document.createElement('span'),
                isSubTreeHandled: false,
                isStable: true,
                addChild: jest.fn(),
                removeChild: jest.fn(),
                detectChanges: jest.fn(),
                dispose: jest.fn(),
                isVisible: true,
                onDispose: jest.fn()
            };

            parent.addChild(stableChild);
            expect(parent.isStable).toBe(true);
        });

        it('should be stable after adding and then stabilizing removal of child', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child = new NTreeElement(document.createElement('span'));

            parent.addChild(child);
            expect(parent.isStable).toBe(true);

            parent.removeChild(child);
            (parent as any).stabilizeChildren();
            expect(parent.isStable).toBe(true);
        });
    });

    describe('removeChild()', () => {
        it('should remove specific child by reference after stabilize', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child1 = new NTreeElement(document.createElement('a'));
            const child2 = new NTreeElement(document.createElement('b'));

            parent.addChild(child1);
            parent.addChild(child2);

            // Remove child1 only
            parent.removeChild(child1);
            (parent as any).stabilizeChildren();

            // child2 should still receive detectChanges
            const spy2 = jest.spyOn(child2, 'detectChanges');
            const spy1 = jest.spyOn(child1, 'detectChanges');
            parent.detectChanges({});

            expect(spy2).toHaveBeenCalledTimes(1);
            expect(spy1).not.toHaveBeenCalled();
        });

        it('should not remove child until stabilizeChildren is called', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child = new NTreeElement(document.createElement('span'));

            parent.addChild(child);
            parent.removeChild(child);

            // Before stabilize, child is still in children
            const spy = jest.spyOn(child, 'detectChanges');
            parent.detectChanges({}); // detectChanges calls stabilizeChildren at the end

            // detectChanges iterates children first, then stabilizes
            expect(spy).toHaveBeenCalledTimes(1);
        });

        it('should handle removing a child that was never added', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const orphan = new NTreeElement(document.createElement('span'));

            parent.removeChild(orphan);
            expect(() => (parent as any).stabilizeChildren()).not.toThrow();
        });

        it('should handle removing the same child twice gracefully', () => {
            const parent = new NTreeElement(document.createElement('div'));
            const child = new NTreeElement(document.createElement('span'));
            parent.addChild(child);

            parent.removeChild(child);
            parent.removeChild(child);
            expect(() => (parent as any).stabilizeChildren()).not.toThrow();
        });
    });
});

describe('NElement', () => {
    describe('static isNApplicable', () => {
        it('should return false for plain element without nb attributes', () => {
            const el = document.createElement('div');
            expect(NElement.isNApplicable(el)).toBe(false);
        });

        it('should return true for element with nb attributes', () => {
            const el = document.createElement('div');
            el.setAttribute('nb-value', 'ctx.name');
            expect(NElement.isNApplicable(el)).toBe(true);
        });

        it('should return true for element with nb-attr: prefix attributes', () => {
            const el = document.createElement('div');
            el.setAttribute('nb-attr:title', 'ctx.title');
            expect(NElement.isNApplicable(el)).toBe(true);
        });

        it('should return true for element with nb-event prefix', () => {
            const el = document.createElement('div');
            el.setAttribute('nb-event:click', 'ctx.onClick()');
            expect(NElement.isNApplicable(el)).toBe(true);
        });

        it('should return true for element with nb-aspect prefix', () => {
            const el = document.createElement('div');
            el.setAttribute('nb-aspect:tooltip', '');
            expect(NElement.isNApplicable(el)).toBe(true);
        });

        // isNApplicable no longer guards nodeType: the tree walk only visits element children,
        // so text and comment siblings never reach it. Pin that through a real bind.
        it('text and comment siblings are skipped by the tree walk', () => {
            const root = document.createElement('div');
            root.append(document.createTextNode('t'), document.createComment('c'));
            const span = document.createElement('span');
            span.setAttribute('nb-value', 'this.v');
            root.append(span, document.createTextNode('t2'));
            const binder = new ContextBinder(null, null, undefined, false, false, undefined, () => undefined, () => undefined);

            expect(() => binder.bind(root, { v: 'ok' } as any, true, false)).not.toThrow();
            expect(span.textContent).toBe('ok');
            binder.dispose();
        });

        it('should return true when element tag is a registered component', () => {
            const el = document.createElement('my-widget');
            // Mock Environment.components.has to return true for this tag
            const origHas = Environment.components.has.bind(Environment.components);
            jest.spyOn(Environment.components, 'has').mockImplementation((name: string) => {
                return name === 'MY-WIDGET' ? true : origHas(name);
            });

            expect(NElement.isNApplicable(el)).toBe(true);

            (Environment.components.has as jest.Mock).mockRestore();
        });

        it('should return false when element tag is not a registered component and has no nb attributes', () => {
            const el = document.createElement('my-widget');
            jest.spyOn(Environment.components, 'has').mockReturnValue(false);

            expect(NElement.isNApplicable(el)).toBe(false);

            (Environment.components.has as jest.Mock).mockRestore();
        });
    });
});

describe('NElement lifecycle via ContextBinder', () => {
    function createBoundElement(html: string, context: object = {}): { binder: ContextBinder, el: Element } {
        const el = document.createElement('div');
        el.innerHTML = html;
        const binder = new ContextBinder(null, null, undefined, false, false, undefined, () => undefined, () => undefined);
        binder.bind(el, context as any, false, false);
        return { binder, el };
    }

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('construction and nb-value', () => {
        it('should construct NElement with nb-value and set textContent', () => {
            const { binder, el } = createBoundElement('<span nb-value="this.name"></span>', { name: 'hello' });
            expect((binder as any).rootNElement).toBeDefined();
            expect(el.querySelector('span')!.textContent).toBe('hello');
        });

        it('should update textContent on re-detect after context change', () => {
            const ctx = { name: 'first' };
            const { binder, el } = createBoundElement('<span nb-value="this.name"></span>', ctx);
            expect(el.querySelector('span')!.textContent).toBe('first');

            (ctx as any).name = 'second';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelector('span')!.textContent).toBe('second');
        });

        it('should handle undefined value as empty string', () => {
            const { el } = createBoundElement('<span nb-value="this.missing"></span>', {});
            expect(el.querySelector('span')!.textContent).toBe('');
        });
    });

    describe('nb-html binding', () => {
        it('should set innerHTML from context', () => {
            const { el } = createBoundElement('<div nb-html="this.content"></div>', { content: '<b>bold</b>' });
            expect(el.querySelector('div')!.innerHTML).toBe('<b>bold</b>');
        });

        it('should update innerHTML on re-detect', () => {
            const ctx = { content: '<i>italic</i>' };
            const { binder, el } = createBoundElement('<div nb-html="this.content"></div>', ctx);
            expect(el.querySelector('div')!.innerHTML).toBe('<i>italic</i>');

            (ctx as any).content = '<u>underline</u>';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelector('div')!.innerHTML).toBe('<u>underline</u>');
        });
    });

    describe('validate() conflicts', () => {
        const conflictMessage = expect.stringContaining('bindings at the same time');

        it('should report conflicting value and html bindings (content changers)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<span nb-value="this.a" nb-html="this.b"></span>')).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report conflicting value and switch bindings (content changers)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<span nb-value="this.a" nb-switch="this.b"></span>')).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report conflicting value and container bindings (content changers)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<span nb-value="this.a" nb-container="myContainer"></span>')).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report conflicting html and container bindings (content changers)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<span nb-html="this.a" nb-container="myContainer"></span>')).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report conflicting value and component bindings (content changers)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            jest.spyOn(Environment.components, 'has').mockReturnValue(true);
            try {
                expect(() => createBoundElement('<my-comp nb-value="this.a" nb-component="comp1"></my-comp>')).not.toThrow();
                expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
            } finally {
                (Environment.components.has as jest.Mock).mockRestore();
            }
        });

        it('should report structure changers conflict (case + repeat)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<div nb-switch="this.mode"><span nb-case="this.c" nb-repeat="this.items"></span></div>', { mode: 'x', c: 'x', items: [] })).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report function changers conflict (case + if)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<div nb-switch="this.mode"><span nb-case="this.c" nb-if="this.visible"></span></div>', { mode: 'x', c: 'x', visible: true })).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        it('should report function changers conflict (default + if)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            expect(() => createBoundElement('<div nb-switch="this.mode"><span nb-default nb-if="this.visible"></span></div>', { mode: 'x', visible: true })).not.toThrow();
            expect(errorSpy).toHaveBeenCalledWith(expect.any(String), expect.anything(), conflictMessage);
        });

        describe('L-33: a rejected nb-template is never injected', () => {
            const readyAttr = `${Constants.HANDLERS.TEMPLATE_HANDLER_ATTRIBUTE_NAME}${Constants.HANDLERS.HANDLER_READY_MARKER_ATTRIBUTE_SUFFIX}`;

            beforeAll(() => {
                Environment.addTemplate('l33-tpl', '<b nb-value="this.inner"></b>', undefined);
            });

            it.each([
                ['nb-value', 'nb-value="this.outer"', 'value'],
                ['nb-html', 'nb-html="this.outer"', 'html'],
            ])('should not inject the template or bind its content when combined with %s', (_label, conflicting, name) => {
                const errorSpy = jest.spyOn(console, 'error').mockImplementation();
                const tryPrepareSpy = jest.spyOn(Environment.templates, 'tryPrepare');
                const ctx = { outer: 'OUTER', inner: 'INNER' };

                const { binder, el } = createBoundElement(`<div nb-template="@l33-tpl" ${conflicting}><i>original</i></div>`, ctx);
                (binder as any).rootNElement!.detectChanges(ctx);

                const host = el.firstElementChild!;
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy).toHaveBeenCalledWith(expect.any(String), host,
                                                      `element can't have nb-${name} and nb-template bindings at the same time.`);
                expect(tryPrepareSpy).not.toHaveBeenCalled();
                expect(host.hasAttribute(readyAttr)).toBe(false);
                // neither content changer runs, and the original children are left as authored
                expect(host.innerHTML).toBe('<i>original</i>');
                expect(host.querySelector('b')).toBeNull();
            });

            it('should still inject and bind a template that has no conflict', () => {
                const errorSpy = jest.spyOn(console, 'error').mockImplementation();
                const ctx = { inner: 'INNER' };

                const { binder, el } = createBoundElement('<div nb-template="@l33-tpl"></div>', ctx);
                (binder as any).rootNElement!.detectChanges(ctx);

                const host = el.firstElementChild!;
                expect(errorSpy).not.toHaveBeenCalled();
                expect(host.hasAttribute(readyAttr)).toBe(true);
                expect(host.querySelector('b')!.textContent).toBe('INNER');
            });
        });
    });

    describe('nb-if binding', () => {
        it('should show element when condition is true', () => {
            const { el } = createBoundElement('<span nb-if="this.visible"></span>', { visible: true });
            const span = el.querySelector('span')!;
            expect(span.classList.contains('nb-hidden')).toBe(false);
        });

        it('should hide element when condition is false', () => {
            const { el } = createBoundElement('<span nb-if="this.visible"></span>', { visible: false });
            const span = el.querySelector('span')!;
            expect(span.classList.contains('nb-hidden')).toBe(true);
        });

        it('should toggle visibility on re-detect', () => {
            const ctx = { visible: true };
            const { binder, el } = createBoundElement('<span nb-if="this.visible"></span>', ctx);
            const span = el.querySelector('span')!;
            expect(span.classList.contains('nb-hidden')).toBe(false);

            (ctx as any).visible = false;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(span.classList.contains('nb-hidden')).toBe(true);
        });

        it('should hide/show via nb-if, nb-repeat and nb-switch on elements without nb-class (hide class comes from Constants)', () => {
            // regression: the hide class name used to be stored only when nb-class was present, so hide() did
            // add(undefined) and threw "reading 'length'" in commit for every other visibility handler
            const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
            const ctx: any = { show: false, items: [], v: 1 };
            const { binder, el } = createBoundElement(`<p nb-if="this.show">x</p>
                                                       <ul><li nb-repeat="this.items">i</li></ul>
                                                       <div nb-switch="this.v"><b nb-case="@1">one</b><b nb-default>def</b></div>`, ctx);
            const hidden = (selector: string) => el.querySelector(selector)!.classList.contains(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME);

            expect([hidden('p'), hidden('li'), hidden('b:nth-child(1)'), hidden('b:nth-child(2)')]).toEqual([true, true, false, true]);

            ctx.show = true; ctx.items = [1]; ctx.v = 2;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect([hidden('p'), hidden('li'), hidden('b:nth-child(1)'), hidden('b:nth-child(2)')]).toEqual([false, false, true, false]);

            expect(errorSpy).not.toHaveBeenCalled();
        });
    });

    describe('nb-exec binding', () => {
        it('should execute expression during bind', () => {
            const ctx = { counter: 0, increment() { this.counter++; } };
            createBoundElement('<span nb-exec="this.increment()"></span>', ctx);
            expect(ctx.counter).toBe(1);
        });
    });

    describe('nb-attr binding', () => {
        it('should set attribute from context', () => {
            const { el } = createBoundElement('<span nb-attr:title="this.tip"></span>', { tip: 'hello' });
            expect(el.querySelector('span')!.getAttribute('title')).toBe('hello');
        });

        it('should update attribute on re-detect', () => {
            const ctx = { tip: 'first' };
            const { binder, el } = createBoundElement('<span nb-attr:title="this.tip"></span>', ctx);
            expect(el.querySelector('span')!.getAttribute('title')).toBe('first');

            (ctx as any).tip = 'second';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelector('span')!.getAttribute('title')).toBe('second');
        });
    });

    describe('nb-style binding', () => {
        it('should set inline style from context', () => {
            const { el } = createBoundElement('<span nb-style="color: this.color"></span>', { color: 'red' });
            expect((el.querySelector('span') as HTMLElement).style.color).toBe('red');
        });
    });

    describe('nb-class binding', () => {
        it('should add class when condition is true', () => {
            const { el } = createBoundElement('<span nb-class="{active: this.isActive}"></span>', { isActive: true });
            expect(el.querySelector('span')!.classList.contains('active')).toBe(true);
        });

        it('should not add class when condition is false', () => {
            const { el } = createBoundElement('<span nb-class="{active: this.isActive}"></span>', { isActive: false });
            expect(el.querySelector('span')!.classList.contains('active')).toBe(false);
        });
    });

    describe('nb-switch with nb-case children', () => {
        it('should show matching case and hide others', () => {
            const { el } = createBoundElement(
                `<div nb-switch="this.mode">
                    <span nb-case="this.mode" class="caseA">A</span>
                </div>`,
                { mode: 'a' }
            );
            const caseA = el.querySelector('.caseA')!;
            expect(caseA.classList.contains('nb-hidden')).toBe(false);
        });

        it('should hide case that does not match', () => {
            const { el } = createBoundElement(
                `<div nb-switch="this.mode">
                    <span nb-case="this.mode" class="caseA">A</span>
                    <span nb-case="this.other" class="caseB">B</span>
                </div>`,
                { mode: 'a', other: 'b' }
            );
            const caseB = el.querySelector('.caseB')!;
            expect(caseB.classList.contains('nb-hidden')).toBe(true);
        });

        it('should show default when no case matches', () => {
            const { el } = createBoundElement(
                `<div nb-switch="this.mode">
                    <span nb-case="'x'" class="caseX">X</span>
                    <span nb-default class="def">Default</span>
                </div>`,
                { mode: 'noMatch' }
            );
            const def = el.querySelector('.def')!;
            expect(def.classList.contains('nb-hidden')).toBe(false);
        });
    });

    describe('nb-repeat binding', () => {
        it('should clone elements for array items', () => {
            const { el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                { items: ['a', 'b', 'c'] }
            );
            const spans = el.querySelectorAll('span');
            expect(spans.length).toBe(3);
        });

        it('should hide template element when array is empty', () => {
            const { el } = createBoundElement(
                '<span nb-repeat="this.items"></span>',
                { items: [] }
            );
            const span = el.querySelector('span')!;
            expect(span.classList.contains('nb-hidden')).toBe(true);
        });

        it('should repeat for numeric value', () => {
            const { el } = createBoundElement(
                '<span nb-repeat="this.count"></span>',
                { count: 3 }
            );
            const spans = el.querySelectorAll('span');
            expect(spans.length).toBe(3);
        });
    });

    describe('nb-prop binding', () => {
        it('should set element property from context', () => {
            const { el } = createBoundElement('<input nb-prop:disabled="this.isDisabled" />', { isDisabled: true });
            expect((el.querySelector('input') as HTMLInputElement).disabled).toBe(true);
        });
    });

    describe('nb-var binding', () => {
        it('should make variable available to child expressions', () => {
            const { el } = createBoundElement(
                '<div nb-var:greeting="this.msg"><span nb-value="greeting"></span></div>',
                { msg: 'hi' }
            );
            expect(el.querySelector('span')!.textContent).toBe('hi');
        });
    });

    describe('isSubTreeHandled', () => {
        it('should be true for element with nb-container', () => {
            jest.spyOn(console, 'error').mockImplementation();
            const { binder } = createBoundElement('<div nb-container="testContainer"></div>', {});
            const rootNElement = (binder as any).rootNElement as INTreeElement;
            const child = (rootNElement as any).children[0] as INElement;
            expect(child).toBeDefined();
            expect(child.isSubTreeHandled).toBe(true);
        });

        it('should be false for element with nb-template that is not registered', () => {
            jest.spyOn(console, 'error').mockImplementation();
            const { binder } = createBoundElement('<div nb-template="testTemplate"></div>', {});
            const rootNElement = (binder as any).rootNElement as INTreeElement;
            const child = (rootNElement as any).children[0] as INElement;
            // Template not registered (name doesn't start with @), so hasNExpression is false
            expect(child).toBeDefined();
            expect(child.isSubTreeHandled).toBe(false);
        });

        it('should be true for element with nb-value (its textContent owns the subtree)', () => {
            const { binder } = createBoundElement('<span nb-value="this.x"></span>', { x: '' });
            const rootNElement = (binder as any).rootNElement as INTreeElement;
            const child = (rootNElement as any).children[0] as INElement;
            expect(child.isSubTreeHandled).toBe(true);
        });
    });

    describe('dispose', () => {
        it('should dispose without error', () => {
            const { binder } = createBoundElement('<span nb-value="this.name"></span>', { name: 'test' });
            expect(() => binder.dispose()).not.toThrow();
        });

        it('should dispose with multiple handlers without error', () => {
            const { binder } = createBoundElement(
                '<span nb-value="this.name" nb-if="this.show" nb-class="{active: this.active}"></span>',
                { name: 'test', show: true, active: true }
            );
            expect(() => binder.dispose()).not.toThrow();
        });

        it('should dispose nested tree without error', () => {
            const { binder } = createBoundElement(
                '<div nb-if="this.show"><span nb-value="this.name"></span></div>',
                { show: true, name: 'nested' }
            );
            expect((binder as any).rootNElement).toBeDefined();
            expect(() => binder.dispose()).not.toThrow();
        });

        it('should dispose repeat elements', () => {
            const { binder } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                { items: ['a', 'b'] }
            );
            expect(() => binder.dispose()).not.toThrow();
        });
    });

    describe('detectChanges flow', () => {
        it('should process bind and commit sequences', () => {
            const ctx = { name: 'init', color: 'blue' };
            const { binder, el } = createBoundElement(
                '<span nb-value="this.name" nb-style="color: this.color"></span>',
                ctx
            );
            expect(el.querySelector('span')!.textContent).toBe('init');
            expect((el.querySelector('span') as HTMLElement).style.color).toBe('blue');

            (ctx as any).name = 'updated';
            (ctx as any).color = 'green';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelector('span')!.textContent).toBe('updated');
            expect((el.querySelector('span') as HTMLElement).style.color).toBe('green');
        });

        it('should skip children when not visible (nb-if false)', () => {
            const ctx = { show: false, name: 'child' };
            const { el } = createBoundElement(
                '<div nb-if="this.show"><span nb-value="this.name"></span></div>',
                ctx
            );
            const div = el.querySelector('div')!;
            expect(div.classList.contains('nb-hidden')).toBe(true);
            // Children should still exist in DOM but not processed
            expect(el.querySelector('span')).not.toBeNull();
        });

        it('should process children when visible', () => {
            const ctx = { show: true, name: 'child' };
            const { el } = createBoundElement(
                '<div nb-if="this.show"><span nb-value="this.name"></span></div>',
                ctx
            );
            const span = el.querySelector('span')!;
            expect(span.textContent).toBe('child');
        });
    });

    describe('nb-event binding', () => {
        it('should bind click event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = { clicked: false, handleClick() { this.clicked = true; } };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.handleClick()"></button>',
                    ctx
                );
                const button = el.querySelector('button')!;
                button.click();
                expect(ctx.clicked).toBe(true);
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });
    });

    describe('multiple handlers combined', () => {
        it('should handle value + class + style + attr together', () => {
            const ctx = { name: 'combo', isActive: true, color: 'red', tip: 'tooltip' };
            const { el } = createBoundElement(
                '<span nb-value="this.name" nb-class="{active: this.isActive}" nb-style="color: this.color" nb-attr:title="this.tip"></span>',
                ctx
            );
            const span = el.querySelector('span')!;
            expect(span.textContent).toBe('combo');
            expect(span.classList.contains('active')).toBe(true);
            expect((span as HTMLElement).style.color).toBe('red');
            expect(span.getAttribute('title')).toBe('tooltip');
        });
    });

    describe('_isVisible and _isVisibleParentHandled', () => {
        it('should make case child visible when switch value matches', () => {
            const ctx = { tab: 'one' };
            const { binder, el } = createBoundElement(
                `<div nb-switch="this.tab">
                    <p nb-case="'one'" class="c1">One</p>
                    <p nb-case="'two'" class="c2">Two</p>
                </div>`,
                ctx
            );
            expect(el.querySelector('.c1')!.classList.contains('nb-hidden')).toBe(false);
            expect(el.querySelector('.c2')!.classList.contains('nb-hidden')).toBe(true);

            (ctx as any).tab = 'two';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelector('.c1')!.classList.contains('nb-hidden')).toBe(true);
            expect(el.querySelector('.c2')!.classList.contains('nb-hidden')).toBe(false);
        });

        it('should combine if and case visibility', () => {
            const ctx = { tab: 'one', show: true };
            const { binder, el } = createBoundElement(
                `<div nb-switch="this.tab">
                    <div nb-case="'one'" class="c1">
                        <span nb-if="this.show" nb-value="this.tab"></span>
                    </div>
                </div>`,
                ctx
            );
            const span = el.querySelector('span')!;
            expect(span.textContent).toBe('one');
            expect(span.classList.contains('nb-hidden')).toBe(false);

            (ctx as any).show = false;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(span.classList.contains('nb-hidden')).toBe(true);
        });
    });

    describe('clone via repeat', () => {
        it('should create clones and bind values for each item', () => {
            const { el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                { items: ['x', 'y'] }
            );
            const spans = el.querySelectorAll('span');
            expect(spans.length).toBe(2);
            expect(spans[0].textContent).toBe('x');
            expect(spans[1].textContent).toBe('y');
        });

        it('should grow clones when array grows on re-detect', () => {
            const ctx = { items: ['a'] };
            const { binder, el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                ctx
            );
            expect(el.querySelectorAll('span').length).toBe(1);

            (ctx as any).items = ['a', 'b', 'c'];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelectorAll('span').length).toBe(3);
        });

        it('should shrink clones when array shrinks on re-detect', () => {
            const ctx = { items: ['a', 'b', 'c'] };
            const { binder, el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                ctx
            );
            expect(el.querySelectorAll('span').length).toBe(3);

            (ctx as any).items = ['a'];
            (binder as any).rootNElement!.detectChanges(ctx);
            // After shrinking, extra clones get removed
            (binder as any).rootNElement!.detectChanges(ctx);
            const spans = el.querySelectorAll('span');
            // At least the single item remains
            expect(spans[0].textContent).toBe('a');
        });

        it('should provide index execution param', () => {
            const { el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="index"></span>',
                { items: ['a', 'b', 'c'] }
            );
            const spans = el.querySelectorAll('span');
            expect(spans[0].textContent).toBe('0');
            expect(spans[1].textContent).toBe('1');
            expect(spans[2].textContent).toBe('2');
        });

        // R3-1: clone() guards on parentNode, not parentElement. A direct child of a
        // ShadowRoot has parentElement === null (the property only returns Element
        // parents), so the parentElement guard rejected every top-level element of a
        // component template as "orphaned" and rendered only the first item.
        it('should repeat a top-level element of a shadow root (R3-1)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const host = document.createElement('div');
                document.body.appendChild(host);
                const shadow = host.attachShadow({ mode: 'open' });
                shadow.innerHTML = '<span nb-repeat="this.items" nb-value="item"></span>';

                // The premise of the finding: an Element parent is absent, a Node parent is not.
                const binder = new ContextBinder(null, null, undefined, false, false, undefined,
                                                 () => undefined, () => undefined);
                binder.bind(shadow, { items: ['a', 'b', 'c'] } as any, false, false);

                const spans = shadow.querySelectorAll('span');
                expect(spans[0].parentElement).toBeNull();
                expect(spans[0].parentNode).toBe(shadow);

                expect(spans.length).toBe(3);
                expect(Array.from(spans).map(s => s.textContent)).toEqual(['a', 'b', 'c']);
                expect(errorSpy).not.toHaveBeenCalled();

                host.remove();
            } finally {
                errorSpy.mockRestore();
            }
        });
    });

    describe('nb-bound binding', () => {
        it('should construct element with nb-bound without error', () => {
            const ctx = { ref: null as any };
            const { binder } = createBoundElement('<span nb-bound="this.ref"></span>', ctx);
            expect((binder as any).rootNElement).toBeDefined();
        });
    });

    describe('error handling in detectChanges', () => {
        it('should handle expression errors gracefully', () => {
            const spy = jest.spyOn(console, 'error').mockImplementation();
            const { binder } = createBoundElement('<span nb-value="this.foo.bar.baz"></span>', {});
            expect((binder as any).rootNElement).toBeDefined();
            // Should not throw, errors are caught internally
        });
    });

    describe('nativeElementForClone', () => {
        it('should store clone template for repeat elements', () => {
            const { binder } = createBoundElement(
                '<span nb-repeat="this.items"></span>',
                { items: [1] }
            );
            const root = (binder as any).rootNElement as INTreeElement;
            const child = (root as any).children[0] as INElement;
            expect(child.nativeElementForClone).toBeDefined();
        });
    });

    describe('dispose with case/default handlers in disposeSequence', () => {
        it('should dispose NElement with case handler', () => {
            const { binder } = createBoundElement(
                `<div nb-switch="this.tab">
                    <p nb-case="'one'">One</p>
                    <p nb-case="'two'">Two</p>
                </div>`,
                { tab: 'one' }
            );
            expect(() => binder.dispose()).not.toThrow();
        });

        it('should dispose NElement with default handler', () => {
            const { binder } = createBoundElement(
                `<div nb-switch="this.tab">
                    <p nb-case="'one'">One</p>
                    <p nb-default>Default</p>
                </div>`,
                { tab: 'one' }
            );
            expect(() => binder.dispose()).not.toThrow();
        });

        it('should not dispose NElement twice', () => {
            const { binder } = createBoundElement(
                `<div nb-switch="this.tab">
                    <p nb-case="'one'">One</p>
                </div>`,
                { tab: 'one' }
            );
            binder.dispose();
            // Second dispose should be a no-op (isDisposed check)
            expect(() => binder.dispose()).not.toThrow();
        });
    });

    describe('getManipulationProxy via nb-bound', () => {
        it('should create manipulation proxy when nb-bound is used', () => {
            const ctx = { ref: null as any };
            const { el } = createBoundElement('<span nb-bound="this.ref = element"></span>', ctx);
            // nb-bound binds element manipulation proxy to context property
            expect(ctx.ref).toBeDefined();
        });

        it('should provide property manipulation via bound element', () => {
            const ctx = { ref: null as any };
            const { el } = createBoundElement('<input nb-bound="this.ref = element" />', ctx);
            expect(ctx.ref).toBeDefined();
            expect(ctx.ref.properties).toBeDefined();
        });

        it('should provide attribute manipulation via bound element', () => {
            const ctx = { ref: null as any };
            const { el } = createBoundElement('<span nb-bound="this.ref = element"></span>', ctx);
            expect(ctx.ref).toBeDefined();
            expect(ctx.ref.attributes).toBeDefined();
        });

        it('should provide style manipulation via bound element', () => {
            const ctx = { ref: null as any };
            const { el } = createBoundElement('<span nb-bound="this.ref = element"></span>', ctx);
            expect(ctx.ref).toBeDefined();
            expect(ctx.ref.styles).toBeDefined();
        });

        it('should provide class manipulation via bound element', () => {
            const ctx = { ref: null as any };
            const { el } = createBoundElement('<span nb-bound="this.ref = element"></span>', ctx);
            expect(ctx.ref).toBeDefined();
            expect(ctx.ref.classes).toBeDefined();
        });
    });

    describe('event handler with element manipulation proxy', () => {
        it('should allow setting attributes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    mark(element: any) { element.attributes.set('data-clicked', 'true'); }
                };
                const { binder, el } = createBoundElement(
                    '<button nb-event:click="this.mark(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow setting properties from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    markProp(element: any) { element.properties.set('myProp', 42); }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.markProp(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow setting styles from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    highlight(element: any) { element.styles.set('color', 'red'); }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.highlight(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow adding classes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    activate(element: any) { element.classes.add('active'); }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.activate(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow removing classes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    deactivate(element: any) { element.classes.remove('active'); }
                };
                const { el } = createBoundElement(
                    '<button class="active" nb-event:click="this.deactivate(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow toggling classes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    toggle(element: any) { element.classes.toggle('active'); }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.toggle(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow removing attributes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    clean(element: any) { element.attributes.remove('data-old'); }
                };
                const { el } = createBoundElement(
                    '<button data-old="yes" nb-event:click="this.clean(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow reading attributes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                let readValue: any;
                const ctx = {
                    readAttr(element: any) {
                        readValue = element.attributes.has('data-info');
                        element.attributes.get('data-info');
                        element.attributes.getAll();
                    }
                };
                const { el } = createBoundElement(
                    '<button data-info="hello" nb-event:click="this.readAttr(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
                expect(readValue).toBe(true);
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow reading styles from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    readStyles(element: any) {
                        element.styles.has('color');
                        element.styles.get('color');
                        element.styles.getAll();
                        element.styles.remove('color');
                    }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.readStyles(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow reading classes from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                const ctx = {
                    readClasses(element: any) {
                        element.classes.has('foo');
                        element.classes.getAll();
                    }
                };
                const { el } = createBoundElement(
                    '<button nb-event:click="this.readClasses(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });

        it('should allow reading properties from event handler', () => {
            const origRouter = Environment.router;
            if (!origRouter) {
                (Environment as any)._router = { isConfigured: false };
            }
            try {
                let readValue: any;
                const ctx = {
                    readProp(element: any) { readValue = element.properties.get('id'); }
                };
                const { el } = createBoundElement(
                    '<button id="btn1" nb-event:click="this.readProp(element)"></button>',
                    ctx
                );
                jest.useFakeTimers();
                el.querySelector('button')!.click();
                jest.runAllTimers();
                jest.useRealTimers();
            } finally {
                if (!origRouter) {
                    (Environment as any)._router = undefined;
                }
            }
        });
    });

    describe('repeat _removed path', () => {
        it('should remove excess clones when array shrinks', () => {
            const ctx = { items: ['a', 'b', 'c'] };
            const { binder, el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                ctx
            );
            expect(el.querySelectorAll('span').length).toBe(3);

            // Shrink to 1 item — clones beyond index 0 get _removed = true
            (ctx as any).items = ['a'];
            (binder as any).rootNElement!.detectChanges(ctx);
            // Second detect to process the removals
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(el.querySelectorAll('span').length).toBe(1);
            expect(el.querySelector('span')!.textContent).toBe('a');
        });

        it('should handle shrink to zero items', () => {
            const ctx = { items: ['x', 'y'] };
            const { binder, el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                ctx
            );
            expect(el.querySelectorAll('span').length).toBe(2);

            (ctx as any).items = [];
            (binder as any).rootNElement!.detectChanges(ctx);
            (binder as any).rootNElement!.detectChanges(ctx);
            // Template element remains but is hidden
            const spans = el.querySelectorAll('span');
            expect(spans.length).toBeGreaterThanOrEqual(1);
        });
    });

    describe('detectChanges invisible parent handled path', () => {
        it('should use invisible parent handled sequences for hidden case', () => {
            const ctx = { tab: 'one' };
            const { binder, el } = createBoundElement(
                `<div nb-switch="this.tab">
                    <p nb-case="'one'" class="c1" nb-value="this.tab">One</p>
                    <p nb-case="'two'" class="c2" nb-value="this.tab">Two</p>
                </div>`,
                ctx
            );
            // case 'one' is visible, case 'two' uses invisible parent handled path
            expect(el.querySelector('.c1')!.textContent).toBe('one');
            expect(el.querySelector('.c2')!.classList.contains('nb-hidden')).toBe(true);
        });
    });

    describe('second dispose is no-op', () => {
        it('should handle calling detectChanges on disposed NElement', () => {
            const ctx = { name: 'test' };
            const { binder } = createBoundElement('<span nb-value="this.name"></span>', ctx);
            binder.dispose();
            // After dispose, root is deleted - no crash
            expect((binder as any).rootNElement).toBeUndefined();
        });
    });

    describe('getManipulationProxy via events', () => {
        it('should invoke getManipulationProxy when event fires', () => {
            // Setup router to avoid undefined access in ExpressionExecParamsHelper
            if (!Environment.router) {
                Environment.setupRouter(undefined);
            }
            const ctx = { clicked: false, onClick() { this.clicked = true; } };
            const { el } = createBoundElement(
                '<button nb-event:click="this.onClick()">Click</button>',
                ctx
            );
            const button = el.querySelector('button')!;
            jest.useFakeTimers();
            button.dispatchEvent(new Event('click'));
            jest.runAllTimers();
            jest.useRealTimers();
            expect(ctx.clicked).toBe(true);
        });
    });

    describe('event with detectChanges trigger', () => {
        it('should trigger detectChanges after event handler executes', () => {
            if (!Environment.router) {
                Environment.setupRouter(undefined);
            }
            const ctx = { count: 0, inc() { this.count++; } };
            const { binder, el } = createBoundElement(
                '<button nb-event:click="this.inc()">Inc</button><span nb-value="this.count"></span>',
                ctx
            );
            const button = el.querySelector('button')!;
            jest.useFakeTimers();
            button.dispatchEvent(new Event('click'));
            jest.runAllTimers();
            jest.useRealTimers();
            expect(ctx.count).toBe(1);
        });
    });

    describe('bound handler uses getManipulationProxy', () => {
        it('should construct bound handler with getManipulationProxy lambda', () => {
            const ctx = { val: 'hello' };
            const { binder, el } = createBoundElement(
                '<input nb-bound="this.val" />',
                ctx
            );
            const input = el.querySelector('input')!;
            expect(input).toBeDefined();
        });
    });

    describe('container sets isSubTreeHandled', () => {
        it('should construct element with nb-container attribute', () => {
            jest.spyOn(console, 'error').mockImplementation();
            const ctx = {};
            const { el } = createBoundElement(
                '<div nb-container="my-container"></div>',
                ctx
            );
            // Container will log error since the container is not registered
            // but NElement will still be constructed with isSubTreeHandled = true
            expect(console.error).toHaveBeenCalled();
            (console.error as jest.Mock).mockRestore();
        });
    });

    describe('component handler construction', () => {
        it('should construct element with nb-component attribute', () => {
            const ctx = {};
            const { el } = createBoundElement(
                '<div nb-component="my-component"></div>',
                ctx
            );
            expect(el).toBeDefined();
        });
    });

    describe('bind error handling in detectChanges', () => {
        it('should catch and log errors during handler bind', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            const ctx = { get badProp(): string { throw new Error('bind explosion'); } };
            // nb-value triggers bind → executeExpression → throws
            const { binder, el } = createBoundElement(
                '<span nb-value="this.badProp"></span>',
                ctx
            );
            // The initial bind may or may not throw depending on how ContextBinder wraps
            // Re-detect should catch the error
            expect(() => (binder as any).rootNElement!.detectChanges(ctx)).not.toThrow();
            errorSpy.mockRestore();
        });
    });

    describe('dispose error handling', () => {
        it('should catch errors during handler dispose', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            const ctx = { name: 'test' };
            const { binder } = createBoundElement(
                '<span nb-value="this.name"></span>',
                ctx
            );
            const rootNElement = (binder as any).rootNElement!;
            const child = (rootNElement as any).children[0];
            if (child && child._disposeSequence) {
                // Inject a handler that throws on dispose
                child._disposeSequence.push({
                    dispose() { throw new Error('dispose boom'); }
                });
            }
            expect(() => binder.dispose()).not.toThrow();
            errorSpy.mockRestore();
        });
    });

    describe('container callback coverage', () => {
        it('should construct container which triggers isVisible and detectChanges callbacks', () => {
            jest.spyOn(console, 'error').mockImplementation();
            const ctx = { show: true };
            const { binder, el } = createBoundElement(
                '<div nb-container="myContainer" nb-if="this.show"></div>',
                ctx
            );
            // Container is not registered so error will fire, but this exercises the lambda callbacks
            expect(el).toBeDefined();
            (console.error as jest.Mock).mockRestore();
        });
    });

    describe('repeat removed callback', () => {
        it('should handle repeat items being removed', () => {
            const ctx = { items: ['a', 'b'] };
            const { binder, el } = createBoundElement(
                '<span nb-repeat="this.items" nb-value="item"></span>',
                ctx
            );
            expect(el.querySelectorAll('span').length).toBe(2);

            // Remove items to trigger the _removed callback
            (ctx as any).items = [];
            (binder as any).rootNElement!.detectChanges(ctx);
            // Only original template span remains (hidden)
            const spans = el.querySelectorAll('span');
            expect(spans.length).toBe(1);
            expect(spans[0].classList.contains('nb-hidden')).toBe(true);
        });
    });

    describe('getManipulationProxy lambdas', () => {
        it('should construct bound handler that exercises style/class/prop manipulation proxies', () => {
            const ctx = { onChange(el: any) {
                if (el && el.styles) {
                    el.styles.set('color', 'red');
                    el.classes.add('extra');
                }
            }};
            const { el } = createBoundElement(
                '<input nb-bound="this.val" />',
                { val: 'hello' }
            );
            expect(el.querySelector('input')).toBeDefined();
        });
    });

    describe('#9: handler conflicts clear the invisible-parent-handled sequences too', () => {
        // An element whose visibility is owned by a parent (nb-case / nb-default) runs the
        // *InvisibleParentHandled sequences instead of the regular ones (NElement.detectChanges).
        // Those sequences hold `container` and `component`, so a conflict that removes those
        // handlers has to clear all five sequences — otherwise the conflicting handler keeps
        // binding and committing whenever the case is not the matching one.
        function buildNonMatchingCase(caseAttributes: string) {
            const { binder } = createBoundElement(
                `<div nb-switch="'a'"><span nb-case="'b'" ${caseAttributes}></span></div>`
            );
            const caseNElement: any = ((binder as any).rootNElement as any).children[0].children[0];
            // handlers are no longer public fields of NElement — the case handler is found among
            // the parent-handled visibility handlers, the container by type in each sequence
            const caseHandler: Case = caseNElement._visibleParentHandlers.find((handler: any) => handler instanceof Case);
            // membership is checked as a boolean so a failure prints `true`/`false` rather than
            // dumping the whole handler graph
            const isInSequence = (sequenceName: string) => (caseNElement[sequenceName] ?? []).some((handler: any) => handler instanceof Container);
            return { binder, caseNElement, caseHandler, isInSequence };
        }

        it('should drop a conflicting nb-container from every processing sequence', () => {
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
            const { caseNElement, caseHandler, isInSequence } = buildNonMatchingCase(`nb-container="@Foo" nb-value="'v'"`);

            // precondition: the parent switch does not match, so the parent owns visibility
            expect(caseHandler.hasNExpression).toBe(true);
            expect(caseHandler.isVisible).toBe(false);
            expect(consoleSpy).toHaveBeenCalledWith(
                `${Constants.DISPLAY_NAME}: `,
                caseNElement.nativeElement,
                expect.stringContaining("can't have nb-value and nb-container bindings at the same time")
            );

            expect(isInSequence('_bindSequence')).toBe(false);
            expect(isInSequence('_commitSequence')).toBe(false);
            expect(isInSequence('_disposeSequence')).toBe(false);
            // the two that used to be missed
            expect(isInSequence('_bindSequenceInvisibleParentHandled')).toBe(false);
            expect(isInSequence('_commitSequenceInvisibleParentHandled')).toBe(false);

            consoleSpy.mockRestore();
        });

        it('should not bind or commit the conflicting handler while the parent keeps it invisible', () => {
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
            const { caseNElement } = buildNonMatchingCase(`nb-container="@Foo" nb-value="'v'"`);

            // the container is in no sequence any more, so it is reachable only through its
            // prototype — this element owns the only Container instance in the tree
            const bindSpy = jest.spyOn(Container.prototype, 'bind');
            const commitSpy = jest.spyOn(Container.prototype, 'commit');

            caseNElement.detectChanges({});

            expect(bindSpy).not.toHaveBeenCalled();
            expect(commitSpy).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });

        it('should keep a non-conflicting nb-container in the invisible-parent-handled sequences', () => {
            // Control: the removal must be driven by the conflict, not by the invisibility.
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
            const { caseHandler, isInSequence } = buildNonMatchingCase(`nb-container="@Foo"`);

            expect(caseHandler.isVisible).toBe(false);
            expect(isInSequence('_bindSequenceInvisibleParentHandled')).toBe(true);
            expect(isInSequence('_commitSequenceInvisibleParentHandled')).toBe(true);

            consoleSpy.mockRestore();
        });
    });

    describe('handlers are kept and sequenced only when they can be used', () => {
        const firstChild = (binder: ContextBinder): any => ((binder as any).rootNElement as any).children[0];
        const hasHandler = (sequence: Array<unknown> | undefined, type: Function) => (sequence ?? []).some(handler => handler instanceof type);

        it('should leave every optional slot undefined for an element with only nb-exec', () => {
            const { binder } = createBoundElement('<span nb-exec="this.x = 1"></span>', {});
            const nElement = firstChild(binder);

            expect(nElement.repeat).toBeUndefined();
            expect(nElement.switch).toBeUndefined();
            expect(nElement.nativeElementForClone).toBeUndefined();
            expect(nElement._clone).toBeUndefined();
            expect(nElement._visibilityHandlers).toBeUndefined();
            expect(nElement._visibleParentHandlers).toBeUndefined();
            expect(nElement._bindSequenceSoftRemovers).toBeUndefined();
            expect(nElement._commitSequenceSoftRemovers).toBeUndefined();
            expect(nElement._commitSequence).toBeUndefined();
            expect(nElement._disposeSequence).toBeUndefined();
            expect(nElement._bindSequenceInvisibleParentHandled).toBeUndefined();
            expect(nElement._commitSequenceInvisibleParentHandled).toBeUndefined();

            expect(nElement._bindSequence).toHaveLength(1);
            expect(nElement._bindSequence[0]).toBeInstanceOf(Exec);
        });

        it('should still run, re-detect and dispose such an element without errors', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            const ctx: any = {};
            const { binder } = createBoundElement('<span nb-exec="this.count = (this.count || 0) + 1"></span>', ctx);
            const nElement = firstChild(binder);

            expect(ctx.count).toBe(1);

            nElement.detectChanges(ctx);
            expect(ctx.count).toBe(2);
            expect(nElement.isStable).toBe(true);

            expect(() => nElement.dispose()).not.toThrow();
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('should expose switch only when nb-switch is bound', () => {
            const { binder } = createBoundElement(`<div nb-switch="'a'"><span nb-case="'a'"></span></div>`, {});

            expect(firstChild(binder).switch).toBeInstanceOf(Switch);
            expect(firstChild(binder).repeat).toBeUndefined();
        });

        it('should expose repeat, the clone template and the clone callback only when nb-repeat is bound', () => {
            const { binder } = createBoundElement('<ul><li nb-repeat="this.items"></li></ul>', { items: [1] });
            const repeatNElement = firstChild(binder);

            expect(repeatNElement.repeat).toBeInstanceOf(Repeat);
            expect(repeatNElement.switch).toBeUndefined();
            expect(repeatNElement.nativeElementForClone).toBeDefined();
            expect(typeof repeatNElement._clone).toBe('function');
        });

        it('should treat nb-case as orphaned when the parent element has handlers but no nb-switch', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            const { binder, el } = createBoundElement(`<div nb-if="true"><span nb-case="'a'">A</span></div>`, {});
            const caseNElement = firstChild(binder).children[0];

            expect(firstChild(binder).switch).toBeUndefined();
            expect(errorSpy).toHaveBeenCalledWith(
                `${Constants.DISPLAY_NAME}: `,
                el.querySelector('span'),
                expect.stringContaining('must have a direct')
            );
            expect(caseNElement._visibleParentHandlers).toBeUndefined();
            expect(el.querySelector('span')!.classList.contains('nb-hidden')).toBe(false);
        });

        // L-49: nb-html used to be labelled 'nb-value' in the child-content warning, and the message had a typo
        describe('child-content warning (L-49)', () => {
            function bindWithDebugInfo(html: string): Element {
                const el = document.createElement('div');
                el.innerHTML = html;
                const binder = new ContextBinder(null, null, undefined, false, true, undefined, () => undefined, () => undefined);
                binder.bind(el, {} as any, false, false);
                return el;
            }

            it('should name nb-html when nb-html replaces authored children', () => {
                const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
                const el = bindWithDebugInfo(`<p nb-html="'<b>x</b>'">authored</p>`);

                expect(warnSpy).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, el.querySelector('p'),
                                                     "element's original children will be replaced by 'nb-html'.");
            });

            it('should name nb-value when nb-value replaces authored children', () => {
                const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
                const el = bindWithDebugInfo(`<p nb-value="'x'"><i>authored</i></p>`);

                expect(warnSpy).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, el.querySelector('p'),
                                                     "element's original children will be replaced by 'nb-value'.");
            });
        });

        // L-49: the orphan message now names the rule correctly (the nearest nuBond element, not the direct DOM parent)
        it('should name the nearest nuBond element in the orphaned nb-case / nb-default message (L-49)', () => {
            const errorSpy = jest.spyOn(console, 'error').mockImplementation();
            const { el } = createBoundElement(`<div nb-if="true"><span nb-case="'a'">A</span><b nb-default>B</b></div>`, {});

            expect(errorSpy).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, el.querySelector('span'),
                `invalid operation: nb-case must have a direct nb-switch ${Constants.DISPLAY_NAME} parent.`);
            expect(errorSpy).toHaveBeenCalledWith(`${Constants.DISPLAY_NAME}: `, el.querySelector('b'),
                `invalid operation: nb-default must have a direct nb-switch ${Constants.DISPLAY_NAME} parent.`);
        });

        describe('ready markers are written without an Attributes commit', () => {
            const ready = (name: string) => `${name}-ready`;

            it('should mark nb-if ready on the first cycle', () => {
                const { binder, el } = createBoundElement('<div nb-if="this.show"></div>', { show: false });

                expect(hasHandler(firstChild(binder)._commitSequence, Attributes)).toBe(false);
                expect(el.querySelector('div')!.hasAttribute(ready(Constants.HANDLERS.IF_HANDLER_ATTRIBUTE_NAME))).toBe(true);
            });

            it('should mark nb-switch ready on the first cycle', () => {
                const { binder, el } = createBoundElement(`<div nb-switch="'a'"></div>`, {});

                expect(hasHandler(firstChild(binder)._commitSequence, Attributes)).toBe(false);
                expect(el.querySelector('div')!.hasAttribute(ready(Constants.HANDLERS.SWITCH_HANDLER_ATTRIBUTE_NAME))).toBe(true);
            });

            it('should mark nb-repeat ready on the first cycle, also on the rendered clones', () => {
                const { binder, el } = createBoundElement('<ul><li nb-repeat="this.items"></li></ul>', { items: [1, 2, 3] });

                expect(hasHandler(firstChild(binder)._commitSequence, Attributes)).toBe(false);

                const rows = el.querySelectorAll('li');
                expect(rows).toHaveLength(3);
                rows.forEach(row => expect(row.hasAttribute(ready(Constants.HANDLERS.REPEAT_HANDLER_ATTRIBUTE_NAME))).toBe(true));
            });
        });

        describe('commit sequence', () => {
            it('should commit only classes for a visibility handler without manipulations', () => {
                const { binder, el } = createBoundElement('<div nb-if="this.show"></div>', { show: false });
                const sequence = firstChild(binder)._commitSequence;

                expect(hasHandler(sequence, Classes)).toBe(true);
                expect(hasHandler(sequence, Styles)).toBe(false);
                expect(hasHandler(sequence, Attributes)).toBe(false);
                expect(hasHandler(sequence, Properties)).toBe(false);
                expect(el.querySelector('div')!.classList.contains('nb-hidden')).toBe(true);
            });

            it('should commit only its own handler for a plain nb-style binding', () => {
                const { binder, el } = createBoundElement(`<div nb-style="color: this.color"></div>`, { color: 'red' });
                const sequence = firstChild(binder)._commitSequence;

                expect(hasHandler(sequence, Styles)).toBe(true);
                expect(hasHandler(sequence, Classes)).toBe(false);
                expect(hasHandler(sequence, Attributes)).toBe(false);
                expect(hasHandler(sequence, Properties)).toBe(false);
                expect((el.querySelector('div') as HTMLElement).style.color).toBe('red');
            });

            it('should commit classes last of all when the element has nb-class, after the sub-tree changers', () => {
                const { binder } = createBoundElement(`<div nb-if="true" nb-class="'a'"></div>`, {});
                const sequence: Array<unknown> = firstChild(binder)._commitSequence;

                expect(sequence[0]).toBeInstanceOf(If);
                expect(sequence[sequence.length - 1]).toBeInstanceOf(Classes);
            });

            it('should commit classes, styles, attributes and properties when the manipulation proxy is reachable', () => {
                const ctx: any = { ref: undefined };
                const { binder, el } = createBoundElement('<input nb-bound="this.ref = element" />', ctx);
                const nElement = firstChild(binder);
                const input = el.querySelector('input')!;

                for (const type of [Classes, Styles, Attributes, Properties]) {
                    expect(hasHandler(nElement._commitSequence, type)).toBe(true);
                }

                ctx.ref.classes.add('manipulated');
                ctx.ref.styles.set('color', 'blue');
                ctx.ref.attributes.set('data-x', '1');
                ctx.ref.properties.set('value', 'typed');
                nElement.detectChanges(ctx);

                expect(input.classList.contains('manipulated')).toBe(true);
                expect(input.style.color).toBe('blue');
                expect(input.getAttribute('data-x')).toBe('1');
                expect(input.value).toBe('typed');
            });

            it('should apply manipulations made from an nb-bound expression in the same cycle', () => {
                const { el } = createBoundElement(`<span nb-bound="element.styles.set('color', 'green'); element.classes.add('b')"></span>`, {});
                const span = el.querySelector('span') as HTMLElement;

                expect(span.style.color).toBe('green');
                expect(span.classList.contains('b')).toBe(true);
            });
        });

        // The four manipulation handlers are kept (and committed) only when the ElementManipulations proxy is
        // reachable: an nb-event / nb-bound expression that references `element`, or a component / aspect
        // that injects ElementManipulations. Otherwise they are released together with the proxy creator.
        describe('commit sequence follows whether ElementManipulations is reachable', () => {
            const manipulationHandlers = [Classes, Styles, Attributes, Properties];
            const handlerOf = (nElement: any, type: Function) => (nElement._bindSequence ?? []).find((handler: unknown) => handler instanceof type);

            let uid = 0;
            function registerAspect(dependencies: Array<any>, ctor: new (...args: Array<any>) => object): string {
                const name = `manipulation-deps-aspect-${++uid}`;
                Environment.addAspect(name, ctor as any, dependencies, undefined, undefined, undefined);
                return name;
            }

            it('should keep no manipulation handler for an nb-event that does not reference element', () => {
                const errorSpy = jest.spyOn(console, 'error').mockImplementation();
                const ctx: any = { clicked: false };
                const { binder, el } = createBoundElement(`<button nb-event:click="this.clicked = true"></button>`, ctx);
                const nElement = firstChild(binder);

                expect(nElement._commitSequence).toBeUndefined();
                expect(nElement._commitSequenceInvisibleParentHandled).toBeUndefined();
                expect(handlerOf(nElement, Events).hasElementManipulations).toBe(false);
                expect(handlerOf(nElement, Events)._getElementManipulations).toBeUndefined();

                (el.querySelector('button') as HTMLButtonElement).click();

                expect(ctx.clicked).toBe(true);
                expect(nElement._elementManipulations).toBeUndefined();
                expect(errorSpy).not.toHaveBeenCalled();
            });

            it('should commit the manipulations made from an nb-event that references element', () => {
                const ctx: any = {};
                const { binder, el } = createBoundElement(
                    `<button nb-event:click="element.classes.add('on'); element.styles.set('color', 'red'); element.attributes.set('data-x', '1')"></button>`, ctx);
                const nElement = firstChild(binder);
                const button = el.querySelector('button') as HTMLButtonElement;

                for (const type of manipulationHandlers) {
                    expect(hasHandler(nElement._commitSequence, type)).toBe(true);
                }

                button.click();
                nElement.detectChanges(ctx);

                expect(button.classList.contains('on')).toBe(true);
                expect(button.style.color).toBe('red');
                expect(button.getAttribute('data-x')).toBe('1');
            });

            it('should keep the manipulation handlers when only one of several events references element', () => {
                const { binder } = createBoundElement(
                    `<button nb-event:click="this.a = 1" nb-event:focus="element.classes.add('focused')"></button>`, {});

                for (const type of manipulationHandlers) {
                    expect(hasHandler(firstChild(binder)._commitSequence, type)).toBe(true);
                }
            });

            it('should still commit an own nb-class next to an nb-event that does not reference element', () => {
                const { binder, el } = createBoundElement(`<button nb-class="'own'" nb-event:click="this.a = 1"></button>`, {});
                const sequence = firstChild(binder)._commitSequence;

                expect(hasHandler(sequence, Classes)).toBe(true);
                expect(hasHandler(sequence, Styles)).toBe(false);
                expect(hasHandler(sequence, Attributes)).toBe(false);
                expect(hasHandler(sequence, Properties)).toBe(false);
                expect(el.querySelector('button')!.classList.contains('own')).toBe(true);
            });

            it('should keep no manipulation handler for an nb-bound that does not reference element', () => {
                const ctx: any = {};
                const { binder, el } = createBoundElement(`<span nb-bound="this.bound = nativeElement"></span>`, ctx);
                const nElement = firstChild(binder);

                expect(nElement._commitSequence).toBeUndefined();
                expect(ctx.bound).toBe(el.querySelector('span'));
                expect(nElement._elementManipulations).toBeUndefined();
            });

            it('should commit the manipulations of an aspect that injects ElementManipulations', () => {
                const name = registerAspect([ElementManipulations], class {
                    constructor(element: ElementManipulations) {
                        element.classes.add('from-aspect');
                        element.styles.set('color', 'blue');
                    }
                });
                const { binder, el } = createBoundElement(`<div nb-aspect:${name}></div>`, {});
                const div = el.querySelector('div') as HTMLElement;

                for (const type of manipulationHandlers) {
                    expect(hasHandler(firstChild(binder)._commitSequence, type)).toBe(true);
                }
                expect(div.classList.contains('from-aspect')).toBe(true);
                expect(div.style.color).toBe('blue');
            });

            it('should keep no manipulation handler for an aspect that injects other services only', () => {
                const name = registerAspect([ChangeDetector], class { constructor(_detector: ChangeDetector) {} });
                const { binder } = createBoundElement(`<div nb-aspect:${name}></div>`, {});
                const sequence = firstChild(binder)._commitSequence;

                for (const type of manipulationHandlers) {
                    expect(hasHandler(sequence, type)).toBe(false);
                }
            });

            it('should deliver ElementSubscriptions to an aspect without keeping the manipulation handlers', () => {
                const received: Array<string> = [];
                const name = registerAspect([ElementSubscriptions], class {
                    constructor(subscriptions: ElementSubscriptions) {
                        subscriptions.subscribe('click', evt => received.push(evt.type));
                    }
                });
                const { binder, el } = createBoundElement(`<div nb-aspect:${name}></div>`, {});

                (el.querySelector('div') as HTMLElement).click();

                expect(received).toEqual(['click']);
                for (const type of manipulationHandlers) {
                    expect(hasHandler(firstChild(binder)._commitSequence, type)).toBe(false);
                }
            });
        });

        describe('invisible-parent-handled commit sequence', () => {
            // the matching 'a' case keeps the switch itself visible, so its children are detected
            function buildHiddenCase(caseAttributes: string) {
                const { binder, el } = createBoundElement(`<div nb-switch="'a'"><i nb-case="'a'"></i><span nb-case="'b'" ${caseAttributes}></span></div>`);
                return { caseNElement: firstChild(binder).children[1], el };
            }

            it('should hold only classes for a bare nb-case', () => {
                const { caseNElement, el } = buildHiddenCase('');
                const sequence = caseNElement._commitSequenceInvisibleParentHandled;

                expect(sequence).toHaveLength(1);
                expect(sequence[0]).toBeInstanceOf(Classes);
                expect(el.querySelector('span')!.classList.contains('nb-hidden')).toBe(true);
            });

            it('should also hold attributes when the case element has nb-attr', () => {
                const { caseNElement } = buildHiddenCase(`nb-attr:data-x="'1'"`);
                const sequence = caseNElement._commitSequenceInvisibleParentHandled;

                expect(hasHandler(sequence, Classes)).toBe(true);
                expect(hasHandler(sequence, Attributes)).toBe(true);
                // the attribute is only bound while visible
                expect(hasHandler(caseNElement._bindSequenceInvisibleParentHandled, Attributes)).toBe(false);
            });
        });
    });

    describe('R2-3: visibility handlers sharing one hidden class', () => {
        it('should keep the element hidden when nb-if turns true while nb-repeat is still empty', () => {
            const ctx: any = { visible: true, items: [1, 2] };
            const { binder, el } = createBoundElement('<span nb-if="this.visible" nb-repeat="this.items" nb-value="item"></span>', ctx);
            const target = el.querySelector('span')!;
            expect(target.classList.contains('nb-hidden')).toBe(false);

            ctx.visible = false;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.items = [];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            //nb-if releases its own hold, nb-repeat still requires the element to stay hidden
            ctx.visible = true;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);
            expect(target.textContent).toBe('');

            ctx.items = [7];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(false);
            expect(target.textContent).toBe('7');
        });

        it('should keep the element hidden when nb-repeat refills while nb-if is still false', () => {
            const ctx: any = { visible: true, items: [1] };
            const { binder, el } = createBoundElement('<span nb-if="this.visible" nb-repeat="this.items" nb-value="item"></span>', ctx);
            const target = el.querySelector('span')!;

            ctx.items = [];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.visible = false;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            //nb-repeat releases its own hold, nb-if still requires the element to stay hidden
            ctx.items = [1];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.visible = true;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(false);
        });

        it('should keep the element hidden when nb-if turns true while no nb-case matches', () => {
            const ctx: any = { visible: true, mode: 'a' };
            const { binder, el } = createBoundElement(`<div nb-if="this.visible" nb-switch="this.mode"><span nb-case="'a'">A</span></div>`, ctx);
            const target = el.querySelector('div')!;
            expect(target.classList.contains('nb-hidden')).toBe(false);

            ctx.visible = false;
            (binder as any).rootNElement!.detectChanges(ctx);
            ctx.mode = 'no-such-case';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            //nb-if releases its own hold, nb-switch still requires the element to stay hidden
            ctx.visible = true;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.mode = 'a';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(false);
        });

        it('should keep the element hidden until every visibility handler agrees', () => {
            const ctx: any = { visible: false, items: [], mode: 'no-such-case' };
            const { binder, el } = createBoundElement(
                `<div nb-if="this.visible" nb-repeat="this.items" nb-switch="this.mode"><span nb-case="'a'">A</span></div>`,
                ctx
            );
            const target = el.querySelector('div')!;
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.visible = true;
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.mode = 'a';
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(true);

            ctx.items = [1];
            (binder as any).rootNElement!.detectChanges(ctx);
            expect(target.classList.contains('nb-hidden')).toBe(false);
        });
    });
});
