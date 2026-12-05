import { IComponentContext, IComponentContextConstructor } from '../interfaces/contexts/IComponentContext';

import { ITemplateProvider } from '../interfaces/ITemplateProvider';
import { IInjectableConstructor } from '../interfaces/IInjectable'

import { IShadowRootConfig } from '../interfaces/IShadowRootConfig';

import { Injectables } from './Injectables';
import { AdoptedStyles } from './AdoptedStyles';

import { NElementProjection } from '../nElement/NElementProjection';

import { INElement } from '../interfaces/nElement/INElement';
import { IContextBinder } from '../interfaces/contextBinders/IContextBinder';
import { IBindableContextBinder } from '../interfaces/contextBinders/IBindableContextBinder';

import { TemplateEntity, TemplateEntityMetaData } from './base/TemplateEntity';

import { Helpers } from '../Helpers';
import { Constants } from '../Constants';
import { Console } from '../Console';

class FullEntityWithComponentContextMetaData extends TemplateEntityMetaData {
    private readonly MAX_PREPARE_ATTEMPTS = 3;

    private readonly _getShowDebugInfo: () => boolean;

    private _readyCallBacks: Array<(asyncCallBack: boolean) => void> = [];

    private _fetchInProgress = false;
    private _prepareAttempts = 0;

    protected readonly styleSanitizerCreator: () => ((style: string) => string) | undefined;

    protected isStyleTemplateReady = false;

    public readonly context: IComponentContextConstructor;
    public readonly binderCreator: (parentContextBinder: IContextBinder, parentNElement: INElement) => IBindableContextBinder;

    public readonly name: string;
    
    public get isReady(): boolean {
        return this.isHTMLTemplateReady && this.isStyleTemplateReady;
    }

    private _styleTemplate: Node | undefined;
    public get styleTemplate(): Node | undefined {
        return this._styleTemplate;
    }

    public readonly styleTemplatePath: string | undefined;
    public readonly styleTemplateProvider: ITemplateProvider | undefined;

    constructor(name: string, context: IComponentContextConstructor,
                binderCreator: (parentContextBinder: IContextBinder, parentNElement: INElement) => IBindableContextBinder,
                styleTemplateOrPathOrProvider: string | ITemplateProvider | undefined, htmlTemplateOrPathOrProvider: string | ITemplateProvider,
                htmlSanitizerCreator: () => ((html: string) => string) | undefined, 
                styleSanitizerCreator: () => ((style: string) => string) | undefined,
                getShowDebugInfo: () => boolean) {
        super(htmlTemplateOrPathOrProvider, htmlSanitizerCreator);

        this.name = name;
        this.context = context;
        this.binderCreator = binderCreator;
        this.styleSanitizerCreator = styleSanitizerCreator;
        this._getShowDebugInfo = getShowDebugInfo;

        if (Helpers.isUndefined(styleTemplateOrPathOrProvider) ||
            (Helpers.isString(styleTemplateOrPathOrProvider) && ((<string>styleTemplateOrPathOrProvider).length == 0))) {
            this.isStyleTemplateReady = true;
        } else if (Helpers.isObject(styleTemplateOrPathOrProvider)) {
            this.styleTemplateProvider = <ITemplateProvider>styleTemplateOrPathOrProvider;
        } else {
            const stylesTemplateOrPath = <string>styleTemplateOrPathOrProvider;
            if (this.isUrlLikeAndNotContent(stylesTemplateOrPath)) {
                this.styleTemplatePath = stylesTemplateOrPath;
            } else {
                this.setStyleTemplate(stylesTemplateOrPath, true);
            }
        }
    }

    public setStyleTemplate(styleTemplate: string, skipSanitizer: boolean = false): void {
        if (!this.isStyleTemplateReady) {
            const styleSanitizer = this.styleSanitizerCreator();

            const newNode = document.createElement('style');
            newNode.textContent = Helpers.isFunction(styleSanitizer) && (skipSanitizer !== true) ? styleSanitizer!(styleTemplate) : styleTemplate;
    
            this._styleTemplate = newNode;
            this.isStyleTemplateReady = true;
        }
    }

    public tryPrepare(readyCallBack: (asyncCallBack: boolean) => void): boolean {
        let result = true;

        if (this.isReady) {
            readyCallBack(false);
        } else if (this._prepareAttempts < this.MAX_PREPARE_ATTEMPTS) {
            this._readyCallBacks.push(readyCallBack);

            if (!this._fetchInProgress) {
                this._fetchInProgress = true;
                this._prepareAttempts++;

                const triggerReadyCallBacks = () => {
                    //to unwrap error if any
                    setTimeout(() => {
                        const readyCallBacks = this._readyCallBacks;
                        this._readyCallBacks = [];
                        this._fetchInProgress = false;

                        for (const el of readyCallBacks) {
                            try {
                                el(true);
                            } catch (ex) {
                                Console.error(el, `Component readyCallBack failed with exception: ${ex}.`);
                            }
                        }
                    });
                };

                if (this.isHTMLTemplateReady && this.isStyleTemplateReady) {
                    triggerReadyCallBacks();
                } else {
                    let htmlFetchIsCompleted = this.isHTMLTemplateReady;
                    let stylesFetchIsCompleted = this.isStyleTemplateReady;

                    if (!this.isHTMLTemplateReady) {
                        this.fetchData(this.htmlTemplatePath, this.htmlTemplateProvider, template => {
                            htmlFetchIsCompleted = true;

                            this.setHtmlTemplate(template); 

                            if (stylesFetchIsCompleted) {
                                triggerReadyCallBacks();
                            }
                        }, error => {
                            htmlFetchIsCompleted = true;

                            let errorMessage = `Invalid component '${this.name}': `;

                            if (Helpers.isNotEmptyString(error)) {
                                errorMessage += `HTML response does not indicate success: ${error}.`;
                            } else if (error === null) {
                                errorMessage += 'provided HTML template data is not a string or this string is empty.';
                            } else {
                                errorMessage += 'neither an HTML template, nor an HTML template URL, nor an HTML template provider has been found.';
                            }

                            Console.error(errorMessage);
                            
                            try {
                                if (this._getShowDebugInfo()) {
                                    this.setHtmlTemplate(errorMessage);
                                }
                            } finally {
                                if (stylesFetchIsCompleted) {
                                    triggerReadyCallBacks();
                                }
                            }
                        });
                    }

                    if (!this.isStyleTemplateReady) {
                        this.fetchData(this.styleTemplatePath, this.styleTemplateProvider, template => {
                            stylesFetchIsCompleted = true;

                            this.setStyleTemplate(template!);

                            if (htmlFetchIsCompleted) {
                                triggerReadyCallBacks();
                            }
                        }, error => {
                            stylesFetchIsCompleted = true;

                            let errorMessage = `Invalid component '${this.name}': `;

                            if (Helpers.isNotEmptyString(error)) {
                                errorMessage += `style response does not indicate success: ${error}.`;
                            } else if (error === null) {
                                errorMessage += 'provided style template data is not a string or this string is empty.';
                            } else {
                                errorMessage += 'neither a style template, nor a style template URL, nor a style template provider has been found.';
                            }

                            Console.error(errorMessage);
                            
                            try {
                                if (this._getShowDebugInfo()) {
                                    this.setStyleTemplate(errorMessage);
                                }
                            } finally {
                                if (htmlFetchIsCompleted) {
                                    triggerReadyCallBacks();
                                }
                            }
                        });
                    }
                }
            }
        } else {
            result = false;
            Console.error(`Unable to get component '${this.name}' HTML and/or style template(s) in ${this.MAX_PREPARE_ATTEMPTS} attempts.`);    
        }

        return result;
    }
}

export class Components extends TemplateEntity<FullEntityWithComponentContextMetaData> {
    constructor(private _injectables: Injectables, private _adoptedStyles: AdoptedStyles, private _getShowDebugInfo: () => boolean) {
        super();
    }
    
    public instantiateBinder(name: string, parentContextBinder: IContextBinder, parentNElement: INElement): IBindableContextBinder | undefined {
        const lowerCasedName = name.toLowerCase();
        const containerMetaData = this.data.get(lowerCasedName);

        if (!Helpers.isUndefined(containerMetaData)) {
            return containerMetaData!.binderCreator(parentContextBinder, parentNElement);
        }
    }

    public instantiateContext(name: string, ...contextDependantInjections: Array<object | undefined>): IComponentContext | undefined {
        const lowerCasedName = name.toLowerCase();
        const containerMetaData = this.data.get(lowerCasedName);

        if (!Helpers.isUndefined(containerMetaData)) {
            return <IComponentContext>this._injectables.resolve(containerMetaData!.context, ...(<Array<object>>contextDependantInjections.filter(el => Helpers.isObject(el))));
        }
    }

    public getDependencies(name: string): ReadonlySet<ObjectConstructor | IInjectableConstructor> | undefined {
        const lowerCasedName = name.toLowerCase();
        const containerMetaData = this.data.get(lowerCasedName);

        if (!Helpers.isUndefined(containerMetaData)) {
            return this._injectables.getDependencies(containerMetaData!.context);
        }
    }

    public add(name: string, context: IComponentContextConstructor, dependencies: Array<IInjectableConstructor>,
               elementContext: CustomElementConstructor | undefined,  
               htmlTemplateOrPathOrProvider: string | ITemplateProvider, 
               stylesTemplateOrPathOrProvider: string | ITemplateProvider| undefined,
               adoptedStyleNames: Array<string> | undefined,
               binderCreator: (parentContextBinder: IContextBinder, parentNElement: INElement) => IBindableContextBinder,
               htmlSanitizerCreator: () => ((html: string) => string) | undefined,
               styleSanitizerCreator: () => ((style: string) => string) | undefined,
               shadowRootConfigCreator: () => IShadowRootConfig | undefined): void {
        const lowerCasedName = name.toLowerCase();

        if (!Helpers.isValidCustomElementName(lowerCasedName)) {
            Console.error(`Component name '${lowerCasedName}' is not a valid custom element name.`);
            return;
        }

        if (this.has(lowerCasedName)) {
            Console.error(`Component with '${name}' name already exists, component name should be unique (case-insensitive).`);
            return;
        }

        const adoptedStyles = this._adoptedStyles;
        const componentShadowRootConfig = shadowRootConfigCreator();
        const componentMetaData = new FullEntityWithComponentContextMetaData(lowerCasedName, context,
                                                                             binderCreator,
                                                                             stylesTemplateOrPathOrProvider, htmlTemplateOrPathOrProvider,
                                                                             htmlSanitizerCreator, styleSanitizerCreator,
                                                                             this._getShowDebugInfo);
                                                                             
        try {
            customElements.define(lowerCasedName, class extends (Helpers.isUndefined(elementContext) ? HTMLElement : elementContext!) {
                constructor() {
                    super();

                    Object.defineProperty(this, '$bind', {
                        value: (contextBinder: IBindableContextBinder, context: IComponentContext, hasInputs: boolean) => {
                            delete (<any>this).$bind;
                            
                            //TODO: element will stay visible till $bind call, think if this is something that should be fixed.
                            this.setAttribute(Constants.HANDLERS.COMPONENT_MARKER_ATTRIBUTE_NAME, '');
                            
                            componentMetaData.tryPrepare(() => {
                                const shadowRootConfig: ShadowRootInit = { mode: 'closed' };

                                if (Helpers.isObject(componentShadowRootConfig)) {
                                    if (Helpers.isBoolean(componentShadowRootConfig!.delegatesFocus)) {
                                        shadowRootConfig.delegatesFocus = componentShadowRootConfig!.delegatesFocus;
                                    }

                                    if ((componentShadowRootConfig!.mode === 'open') || (componentShadowRootConfig!.mode === 'closed')) {
                                        shadowRootConfig.mode = componentShadowRootConfig!.mode;
                                    }

                                    if (Helpers.isBoolean(componentShadowRootConfig!.serializable)) {
                                        shadowRootConfig.serializable = componentShadowRootConfig!.serializable;
                                    }
                                }

                                const shadowRoot = this.attachShadow(shadowRootConfig);
                                const nElementProjection = new NElementProjection(this, shadowRoot);

                                //style creation
                                //default
                                shadowRoot.adoptedStyleSheets = [adoptedStyles.processingHideCSSStyleSheet, adoptedStyles.hideCSSStyleSheet];

                                //components
                                if (Helpers.isArray(adoptedStyleNames) && (adoptedStyleNames!.length > 0)) {
                                    const filteredAdoptedStyleNames = adoptedStyleNames!.filter((el, index, self) => self.indexOf(el) === index);
                                    const adoptedStyleSheets = new Map<string, CSSStyleSheet | undefined>();
                                    const tryPushAdoptedStyleSheets = () => {
                                        if (filteredAdoptedStyleNames.length == adoptedStyleSheets.size) {
                                            for (const el of filteredAdoptedStyleNames) { 
                                                const adoptedCssStyleSheet = adoptedStyleSheets.get(el);
                                                if (!Helpers.isUndefined(adoptedCssStyleSheet)) {
                                                    shadowRoot.adoptedStyleSheets.push(adoptedCssStyleSheet!);
                                                }
                                            }
                                        }
                                    };

                                    for (const el of filteredAdoptedStyleNames) {
                                        const prepareRequestResult = adoptedStyles.tryPrepare(el, asyncCallBack => {
                                            adoptedStyleSheets.set(el, adoptedStyles.get(el));
                                            tryPushAdoptedStyleSheets();
                                        });

                                        if (!prepareRequestResult) {
                                            adoptedStyleSheets.set(el, undefined);
                                            tryPushAdoptedStyleSheets();

                                            Console.error(this, `unable to get '${el}' adopted style for component.`);
                                        }
                                    }
                                }

                                if (!Helpers.isUndefined(componentMetaData.styleTemplate)) {
                                    const styles = document.createElement('style');
                                    styles.append(...Array.from(componentMetaData.styleTemplate!.cloneNode(true).childNodes));
                                    shadowRoot.append(styles);
                                }

                                //template creation
                                //check for htmlTemplate existence is needed because it can be empty due to htmlTemplate fetch error 
                                if (!Helpers.isUndefined(componentMetaData.htmlTemplate)) {
                                    shadowRoot.append(...Array.from(componentMetaData.htmlTemplate!.content.cloneNode(true).childNodes));
                                }

                                //project
                                nElementProjection.project();

                                //bind
                                contextBinder.bind(shadowRoot, context, false, hasInputs);
                            });
                        },
                        configurable: true
                    });
                }
            });

            this.data.set(lowerCasedName, componentMetaData);
            this._injectables.register(context, dependencies);
        } catch (ex) {
            Console.error(`Component '${name}' registration error: ${ex}.`);
        }
    }
}