import { IContextBinder } from './interfaces/contextBinders/IContextBinder';
import { IBindableContextBinder } from './interfaces/contextBinders/IBindableContextBinder';

import { IContextConfig } from './interfaces/contexts/configs/IContextConfig';
import { INElement, INTreeElement } from './interfaces/nElement/INElement';

import { IContext } from './interfaces/contexts/IContext';
import { IComponentContext } from './interfaces/contexts/IComponentContext';

import { ExpressionExecutor } from './expression/ExpressionExecutor';
import { CallBackEvent } from './CallBackEvent';

import { TreeBuilder } from './TreeBuilder';

import { Helpers } from './Helpers';
import { Console } from './Console';

export class ContextBinder implements IBindableContextBinder {
    private readonly MAX_CHANGE_DETECTION_CYCLES = 10; 

    private readonly _getDetectors: (obj: object) => ReadonlySet<string> | undefined;
    private readonly _getEventers: (obj: object) => ReadonlyMap<string, string> | undefined;

    private readonly _onContainerAttachedCallBackEvent = new CallBackEvent<(context: IContext) => void>();
    private readonly _onContainerDetachedCallBackEvent = new CallBackEvent<(context: IContext) => void>();
    private readonly _onInputsRefreshDoneCallBackEvent = new CallBackEvent<() => void>();
    private readonly _onDetectChangesDoneCallBackEvent = new CallBackEvent<() => void>();
    private readonly _onDisposeCallBackEvent = new CallBackEvent<() => void>();

    private readonly _pessimisticChangeDetectionStrategy: boolean;

    private _detectChangesTimeout: number | undefined;

    private _detectorsSelfTriggeringCounts: Map<string, number> | undefined;
    private _detectorsValueContainer: Map<string, any> | undefined;
    private _eventersValueContainer: Map<string, any> | undefined;

    protected rootNElement: INElement | INTreeElement | undefined;

    private _isDisposed = false;
    public get isDisposed(): boolean {
        return this._isDisposed;
    }

    private _changeDetectionPending = false;
    private _changeDetectionInProgress = false;
    private _changeDetectionCycleId: number = 0;

    private _changeDetectionEnabled = true;
    public get changeDetectionEnabled(): boolean {
        return this._changeDetectionEnabled;
    }

    private _parent: IContextBinder | null;
    public get parent(): IContextBinder | null {
        return this._parent;
    }

    private _parentNElement: INElement | null;
    public get parentNElement(): INElement | null {
        return this._parentNElement;
    }

    private _context: IContext | IComponentContext | undefined;
    public get context(): IContext | IComponentContext | undefined {
        return this._context;
    }

    public readonly showDebugInfo: boolean;
    public readonly htmlSanitizer: ((html: string) => string) | undefined;
    public readonly expressionExecutor: ExpressionExecutor;
    
    constructor(parent: IContextBinder | null, parentNElement: INElement | null,
                contextConfig: IContextConfig | undefined,
                pessimisticChangeDetectionStrategyDefault: boolean,
                showDebugInfo: boolean,
                htmlSanitizer: ((html: string) => string) | undefined,
                getDetectors: (obj: object) => ReadonlySet<string> | undefined,
                getEventers: (obj: object) => ReadonlyMap<string, string> | undefined) {
        this._parent = parent;
        this._parentNElement = parentNElement;
        this.showDebugInfo = showDebugInfo;
        this._getDetectors = getDetectors;
        this._getEventers = getEventers;

        if (!Helpers.isUndefined(contextConfig)) {
            this.htmlSanitizer = Helpers.isFunction(contextConfig!.htmlSanitizer) 
                                        ? html => contextConfig!.htmlSanitizer!(html)
                                        : (Helpers.isFunction(htmlSanitizer)
                                                ? html => htmlSanitizer!(html)
                                                : undefined);

            if (!Helpers.isUndefined(contextConfig!.pessimisticChangeDetectionStrategy)) {
                this._pessimisticChangeDetectionStrategy = contextConfig!.pessimisticChangeDetectionStrategy!;
            } else {
                this._pessimisticChangeDetectionStrategy = pessimisticChangeDetectionStrategyDefault;
            }
        } else {
            this.htmlSanitizer = Helpers.isFunction(htmlSanitizer)
                                    ? html => htmlSanitizer!(html)
                                    : undefined;
            this._pessimisticChangeDetectionStrategy = pessimisticChangeDetectionStrategyDefault;
        }

        this.expressionExecutor = new ExpressionExecutor(this.showDebugInfo);
    }

    public bind(element: Element | ShadowRoot, context: IContext | IComponentContext, elementBindable: boolean, debounced: boolean = true): boolean {
        return this.bindInternal(element, context, elementBindable, debounced);
    }

    public detectChanges(): void {
        this.detectChangesInternal();
    }

    public enableChangeDetection(): void {
        this._changeDetectionEnabled = true;

        if (this._changeDetectionPending) {
            this.detectChangesInternal();
        }
    }

    public disableChangeDetection(): void {
        this._changeDetectionEnabled = false;
    }

    public dispose(): void {
        if (!this._isDisposed) {
            this._isDisposed = true;

            this._changeDetectionPending = false;
            this._changeDetectionInProgress = false;
            
            if (Helpers.isNumber(this._detectChangesTimeout)) {
                clearTimeout(this._detectChangesTimeout!);
                this._detectChangesTimeout = undefined;
            }

            if (!Helpers.isUndefined(this.rootNElement)) {
                this.rootNElement!.dispose();
            }

            this.expressionExecutor.dispose();
            
            try {
                this._onDisposeCallBackEvent.raise();
            } catch(ex) {
                Console.error(this.rootNElement, `onDispose callback execution error: ${ex}.`);
            }

            this._parent = null;
            this._parentNElement = null;

            this.rootNElement = undefined;
            this._context = undefined;
            this._detectorsSelfTriggeringCounts = undefined;
            this._detectorsValueContainer = undefined;
            this._eventersValueContainer = undefined;
        }
    }

    //subscription to callback events
    protected onContainerAttached(callBack: (context: object) => void): () => void {
        return this._onContainerAttachedCallBackEvent.subscribe(callBack);
    }

    protected onContainerDetached(callBack: (context: object) => void): () => void {
        return this._onContainerDetachedCallBackEvent.subscribe(callBack);
    }

    protected onDetectChangesDone(callBack: () => void): () => void {
        return this._onDetectChangesDoneCallBackEvent.subscribe(callBack);
    }

    protected onInputsRefreshDone(callBack: () => void): () => void {
        return this._onInputsRefreshDoneCallBackEvent.subscribe(callBack);
    }

    public onDispose(callBack: () => void): () => void {
        return this._onDisposeCallBackEvent.subscribe(callBack);
    }

    //trigger callback events
    public containerAttached(context: object): void {
        try {
            this._onContainerAttachedCallBackEvent.raise(context);
        } catch(ex) {
             Console.error(this.rootNElement, `onContainerAttached callback execution error: ${ex}.`);
        }
    }

    public containerDetached(context: object): void {
        try {
            this._onContainerDetachedCallBackEvent.raise(context);
        } catch(ex) {
             Console.error(this.rootNElement, `onContainerDetached callback execution error: ${ex}.`);
        }
    }

    public inputsRefreshIsDone(): void {
        try {
            this._onInputsRefreshDoneCallBackEvent.raise();
        } catch(ex) {
            Console.error(this.rootNElement, `onInputsRefreshDone callback execution error: ${ex}.`);
        }
    }

    protected changeDetectionIsDone(): void {
        if (!this.isDisposed) {
            try {
                this._onDetectChangesDoneCallBackEvent.raise();
            } catch(ex) {
                Console.error(this.rootNElement, `onDetectChangesDone callback execution error: ${ex}.`);
            }
        }
    }

    protected bindInternal(element: Element | ShadowRoot, context: IContext | IComponentContext, elementBindable: boolean, debounced: boolean): boolean {
        let result = false;

        if (Helpers.isUndefined(this._context)) {
            if (Helpers.isUndefined(this.rootNElement)) {
                if (!this.isDisposed) {
                    this.rootNElement = TreeBuilder.constructTree(this, element, elementBindable);
                    this._context = context;

                    const detectors = this._getDetectors(context);
                    const rawEventers = this._getEventers(context);

                    let eventers: ReadonlyMap<string, string> | undefined;

                    if (!Helpers.isUndefined(detectors) && (detectors!.size > 0)) {
                        this._detectorsValueContainer = new Map<string, any>();
                        this._detectorsSelfTriggeringCounts = new Map<string, number>();

                        const detectorEventers = new Map<string, string>();
                        let filteredEventers: Map<string, string> | undefined;

                        let getSetifyFromArrayOrSetHandledCallBack: ((propertyName: string, newValue: any) => void) | undefined;
                        const detectorsChangeDetectionCycleUnSubscribes = new Map<string, () => void>();

                        if (!Helpers.isUndefined(rawEventers) && (rawEventers!.size > 0)) {
                            filteredEventers = new Map<string, string>(rawEventers!);

                            getSetifyFromArrayOrSetHandledCallBack = (propertyName: string, initialValue: any) => {
                                const eventName = filteredEventers!.get(propertyName);
                                if (!Helpers.isUndefined(eventName)) {
                                    detectorEventers.set(propertyName, eventName!);
                                    filteredEventers!.delete(propertyName);

                                    if (!Helpers.isUndefined(initialValue)) {
                                        const unSubscribe = this.onDetectChangesDone(() => {
                                            unSubscribe();

                                            if (!this.isDisposed && Helpers.equals(this._detectorsValueContainer!.get(propertyName), initialValue)) {
                                                this.rootNElement!.nativeElement.dispatchEvent(new CustomEvent(eventName!, { detail: initialValue }));
                                            }
                                        });
                                    }
                                }
                            };
                        } else {
                            filteredEventers = undefined;
                        }

                        this.getSetifyFromArrayOrSet(this._context, this._detectorsValueContainer!, detectors!, false, (propertyName: string, newValue: any) => {
                            if (!this.isDisposed) {
                                let count = this._detectorsSelfTriggeringCounts!.get(propertyName);

                                if (Helpers.isUndefined(count)) {
                                    count = 0;
                                }

                                if (count! < this.MAX_CHANGE_DETECTION_CYCLES) {
                                    if (this._changeDetectionInProgress && !detectorsChangeDetectionCycleUnSubscribes.has(propertyName)) {
                                        detectorsChangeDetectionCycleUnSubscribes.set(propertyName, this.onDetectChangesDone(() => {
                                            detectorsChangeDetectionCycleUnSubscribes.get(propertyName)!();
                                            detectorsChangeDetectionCycleUnSubscribes.delete(propertyName);

                                            const changeDetectionCycleId = this._changeDetectionCycleId;

                                            const nextChangeDetectionCycleUnSubscribe = this.onDetectChangesDone(() => {
                                                nextChangeDetectionCycleUnSubscribe();

                                                this._detectorsSelfTriggeringCounts!.set(propertyName, ((changeDetectionCycleId + 1) === this._changeDetectionCycleId) &&
                                                                                                    !Helpers.equals(newValue, this._detectorsValueContainer!.get(propertyName))
                                                                                                                    ? count! + 1
                                                                                                                    : 0);
                                            });
                                        }));
                                    }

                                    this.detectChanges();
                                } else {
                                    if (count! < this.MAX_CHANGE_DETECTION_CYCLES * this.MAX_CHANGE_DETECTION_CYCLES) { //multiply here works for flagging that this detector is disabled and error is placed
                                        this._detectorsSelfTriggeringCounts!.set(propertyName, this.MAX_CHANGE_DETECTION_CYCLES * this.MAX_CHANGE_DETECTION_CYCLES);
                                        Console.error(context, `${propertyName} property value can't stabilize in ${this.MAX_CHANGE_DETECTION_CYCLES} change detection cycles, detector is disabled.`);
                                    }
                                }

                                if (!this.isDisposed) {
                                    const eventName = detectorEventers.get(propertyName);
                                    if (Helpers.isNotEmptyString(eventName)) {
                                        this.rootNElement!.nativeElement.dispatchEvent(new CustomEvent(eventName!, { detail: newValue }));
                                    }
                                }
                            }
                        }, getSetifyFromArrayOrSetHandledCallBack);

                        eventers = filteredEventers;
                    } else {
                        eventers = rawEventers;
                    }

                    if (!Helpers.isUndefined(eventers) && (eventers!.size > 0)) {
                        this._eventersValueContainer = new Map<string, any>();
                        this.getSetifyFromMap(this._context, this._eventersValueContainer!, eventers!, true, (eventName: string, propertyName: string, newValue: any) => {
                            if (!this.isDisposed) {
                                this.rootNElement!.nativeElement.dispatchEvent(new CustomEvent(eventName, { detail: newValue }));
                            }
                        });
                    }

                    //add event subscriptions
                    if (Helpers.isFunction(context.onContainerAttached)) {
                        this.onContainerAttached(context.onContainerAttached!.bind(context));
                    }

                    if (Helpers.isFunction(context.onContainerDetached)) {
                        this.onContainerDetached(context.onContainerDetached!.bind(context));
                    }

                    if (Helpers.isFunction(context.onInputsRefreshDone)) {
                        this.onInputsRefreshDone(context.onInputsRefreshDone!.bind(context));
                    }

                    if (Helpers.isFunction(context.onDetectChangesDone)) {
                        this.onDetectChangesDone(context.onDetectChangesDone!.bind(context));
                    }

                    if (Helpers.isFunction(context.onDispose)) {
                        this.onDispose(context.onDispose!.bind(context));
                    }

                    if (debounced) {
                        this.detectChangesInternal();
                    } else {
                        this.processChangeDetection();
                        this.changeDetectionIsDone();
                    }

                    result = true;
                } else {
                    Console.error(element, 'invalid operation: context is already disposed.');
                }
            } else {
                Console.error(element, 'invalid operation: context is already bound.');
            }
        } else {
            Console.error(context, 'invalid operation: context is already set.');
        }

        return result;
    }

    protected detectChangesInternal(): void {
        if (!this.isDisposed && !Helpers.isUndefined(this._context)) {
            if (this._changeDetectionEnabled) {
                this._changeDetectionPending = false;

                if (Helpers.isNumber(this._detectChangesTimeout)) {
                    clearTimeout(this._detectChangesTimeout!);
                    this._detectChangesTimeout = undefined;
                }

                this._detectChangesTimeout = setTimeout(() => {
                    if (!this.isDisposed) {
                        this.processChangeDetection();
                        this.changeDetectionIsDone();
                    }
                });
            } else {
                this._changeDetectionPending = true;
            }
        }
    }

    protected processChangeDetection(cycle: number = 0) {
        if (!this.isDisposed) {
            this._changeDetectionInProgress = true;

            if (cycle === 0) {
                this._changeDetectionCycleId++;
            }

            this.rootNElement!.detectChanges(this._context!);

            if (!this.isDisposed && this._pessimisticChangeDetectionStrategy) {
                if (!this.rootNElement!.isStable) {
                    if (cycle < this.MAX_CHANGE_DETECTION_CYCLES) {
                        this.processChangeDetection(cycle + 1);
                    } else {
                        Console.error(`tree can't stabilize in ${this.MAX_CHANGE_DETECTION_CYCLES} change detection cycles.`);
                    }
                }
            }

            this._changeDetectionInProgress = false;
        }
    }

    private getSetifyFromArrayOrSet(context: {[key: string]: any}, valueContainer: Map<string, any>, properties: Array<string> | Set<string> | ReadonlySet<string>, 
                                    autoTrigger: boolean, action: (propertyName: string, newValue: any) => void,
                                    handled?: (propertyName: string, newValue: any) => void): void {
        for (const propertyName of properties) {
            try {
                const descriptor = Object.getOwnPropertyDescriptor(context, propertyName);

                if (!Helpers.isUndefined(descriptor)) {
                    if (Helpers.isFunction(descriptor!.get) || Helpers.isFunction(descriptor!.set)) {
                        Console.error(context, `invalid operation: property '${propertyName}' has a getter, a setter or both; such properties cannot be decorated. Only a simple configurable property can be decorated.`);
                        continue;
                    } else if (!descriptor!.configurable) {
                        Console.error(context, `invalid operation: property '${propertyName}' is not configurable and cannot be decorated. Only a simple configurable property can be decorated.`);
                        continue;
                    }
                }

                const propertyValue = context[propertyName];

                valueContainer.set(propertyName, propertyValue);
                delete context[propertyName];

                Object.defineProperty(context, propertyName, {
                    get: function () {
                        return valueContainer.get(propertyName);
                    }, 
                    set: function (newValue: any) {
                        const currentValue = valueContainer.get(propertyName);
                        valueContainer.set(propertyName, newValue);

                        if (!Helpers.equals(currentValue, newValue)) {
                            action(propertyName, newValue);
                        }
                    },
                    enumerable: true
                });

                if (autoTrigger && !Helpers.isUndefined(propertyValue)) {
                    const unSubscribe = this.onDetectChangesDone(() => {
                        unSubscribe();

                        if (Helpers.equals(valueContainer.get(propertyName), propertyValue)) {
                            action(propertyName, propertyValue);
                        }
                    });
                }

                if (!Helpers.isUndefined(handled)) {
                    handled!(propertyName, propertyValue);
                }
            } catch(ex) {
                Console.error(context, `invalid operation: property '${propertyName}' cannot be decorated. Only a simple configurable property can be decorated. Error: ${ex}.`);
            }
        }
    }

    private getSetifyFromMap(context: {[key: string]: any}, valueContainer: Map<string, any>, properties: Map<string, any> | ReadonlyMap<string, any>, 
                             autoTrigger: boolean, action: (metaData: any, propertyName: string, newValue: any) => void,
                             handled?: (metaData: any, propertyName: string, newValue: any) => void): void {
        for (const [propertyName, metaData] of properties) {
            try {
                const descriptor = Object.getOwnPropertyDescriptor(context, propertyName);

                if (!Helpers.isUndefined(descriptor)) {
                    if (Helpers.isFunction(descriptor!.get) || Helpers.isFunction(descriptor!.set)) {
                        Console.error(context, `invalid operation: property '${propertyName}' has a getter, a setter or both; such properties cannot be decorated. Only a simple configurable property can be decorated.`);
                        continue;
                    } else if (!descriptor!.configurable) {
                        Console.error(context, `invalid operation: property '${propertyName}' is not configurable and cannot be decorated. Only a simple configurable property can be decorated.`);
                        continue;
                    }
                }

                const propertyValue = context[propertyName];

                valueContainer.set(propertyName, propertyValue);
                delete context[propertyName];

                Object.defineProperty(context, propertyName, {
                    get: function () {
                        return valueContainer.get(propertyName);
                    }, 
                    set: function (newValue: any) {
                        const currentValue = valueContainer.get(propertyName);
                        valueContainer.set(propertyName, newValue);

                        if (!Helpers.equals(currentValue, newValue)) {
                            action(metaData, propertyName, newValue);
                        }
                    },
                    enumerable: true
                });

                if (autoTrigger && !Helpers.isUndefined(propertyValue)) {
                    const unSubscribe = this.onDetectChangesDone(() => {
                        unSubscribe();

                        if (Helpers.equals(valueContainer.get(propertyName), propertyValue)) {
                            action(metaData, propertyName, propertyValue);
                        }
                    });
                }

                if (!Helpers.isUndefined(handled)) {
                    handled!(metaData, propertyName, propertyValue);
                }
            } catch(ex) {
                Console.error(context, `invalid operation: property '${propertyName}' cannot be decorated. Only a simple configurable property can be decorated. Error: ${ex}.`);
            }
        }
    }
}

export class RootContextBinder extends ContextBinder {
    private _disposableRoot = false;

    constructor(contextConfig: IContextConfig | undefined,
                pessimisticChangeDetectionStrategyDefault: boolean,
                showDebugInfo: boolean,
                htmlSanitizer: ((html: string) => string) | undefined,
                getDetectors: (obj: object) => ReadonlySet<string> | undefined,
                getEventers: (obj: object) => ReadonlyMap<string, string> | undefined) {
        super(null, null, contextConfig, pessimisticChangeDetectionStrategyDefault,
              showDebugInfo,
              htmlSanitizer,
              getDetectors, getEventers);
    }

    public bind(element: Element | ShadowRoot, context: IContext | IComponentContext, elementBindable: boolean = true): boolean {
        this._disposableRoot = element !== document.body;
        return this.bindInternal(element, context, elementBindable, false);
    }

    public detectChanges(): void {
        if (!this.isDisposed) {
            if (this._disposableRoot && !this.rootNElement!.nativeElement.isConnected) {
                this.dispose();
            } else {
                this.detectChangesInternal();
            }
        }
    }
}