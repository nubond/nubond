import { IExpressionDetails } from '../../interfaces/expression/IExpressionDetails';

import { IHandler } from '../../interfaces/nElement/IHandler';
import { IVisibilityHandler } from '../../interfaces/nElement/IVisibilityHandler'; 

import { Base } from './base/Base';

import { IClassesBindings } from '../../interfaces/nElement/bindings/IClassesBindings';
import { IExpressionPreviousValue } from '../../interfaces/expression/IExpressionDetails';

import { ExpressionDetails } from '../../expression/ExpressionDetails';
import { ExecutionParams } from '../../expression/ExpressionExecParamsHelper';

import { Attributes } from './Attributes';

import { Helpers } from '../../Helpers';
import { Constants } from '../../Constants';
import { Console } from '../../Console';

class ArrayExpressionDetails implements IExpressionDetails, IExpressionPreviousValue<string> {
    
    public readonly expression: string;
    public readonly isSingleBinded: boolean;

    public previousValue: string | undefined;

    constructor(expressionDetails: ExpressionDetails) {
        this.expression = expressionDetails.expression;
        this.isSingleBinded = expressionDetails.isSingleBinded;
    }
}

class ConditionExpressionData implements IClassesBindings<Map<string, IExpressionDetails>> {
    public readonly type = 'condition';

    public readonly rawExpression = new Map<string, IExpressionDetails>();

    constructor(nativeElement: Element, rawExpression: string, staticClassNames: Set<string>) {
        const splittedExpressions = Helpers.split(rawExpression.substring(1, rawExpression.length - 1), ';', '\\');
        if (splittedExpressions.length > 0) {
            for (var el of splittedExpressions) {
                const firstSeparatorIndex = el.indexOf(':');

                if (firstSeparatorIndex > 0) {
                    const rawClassName = el.substring(0, firstSeparatorIndex).trim();
                    const className = rawClassName.trim();

                    if (className.length > 0) {
                        if (!this.rawExpression.has(className)) {
                            if (!staticClassNames.has(className)) {
                                this.rawExpression.set(className, ExpressionDetails.create(el.substring(firstSeparatorIndex + 1)));
                            } else {
                                Console.error(nativeElement, `conditional class expression can't mutate static (${className}) class.`);
                            }
                        } else {
                            Console.error(nativeElement, `duplicate class name (${className}) found.`);
                        }
                    } else {
                        Console.error(nativeElement, `class name can't be empty.`);
                    }
                } else {
                    Console.error(nativeElement, `incorrect conditional class expression, expected: {class-name1: condition1; class-name2: condition2}. To escape ';' character use '\\;'.`);
                }
            }
        } else {
            Console.error(nativeElement, `class condition expression (${rawExpression}) has an empty condition set.`);
        }
    }

    static isThisType(rawExpression: string): boolean {
        return (rawExpression.charAt(0) === '{') && (rawExpression.charAt(rawExpression.length - 1) === '}');
    }
}

class ArrayExpressionData implements IClassesBindings<Array<ArrayExpressionDetails>> {
    public readonly type = 'array';

    public readonly rawExpression: Array<ArrayExpressionDetails>;

    constructor(nativeElement: Element, rawExpression: string) {
        const splittedExpressions = Helpers.split(rawExpression.substring(1, rawExpression.length - 1), ';', '\\');
        if (splittedExpressions.length > 0) {
            this.rawExpression = splittedExpressions.map(el => new ArrayExpressionDetails(ExpressionDetails.create(el)));
        } else {
            this.rawExpression = [];
            Console.error(nativeElement, `class array expression (${rawExpression}) has an empty value.`);
        }
    }

    static isThisType(rawExpression: string): boolean {
        return (rawExpression.charAt(0) === '[') && (rawExpression.charAt(rawExpression.length - 1) === ']');
    }
}

class SimpleExpressionData implements IClassesBindings<IExpressionDetails>, IExpressionPreviousValue<string> {
    public readonly type = 'simple';
    
    public previousValue: string | undefined
    public readonly rawExpression: IExpressionDetails;

    constructor(nativeElement: Element, rawExpression: string) {
        this.rawExpression = ExpressionDetails.create(rawExpression);
    }

    static isThisType(rawExpression: string): boolean {
        return (rawExpression.charAt(0) !== '{') && (rawExpression.charAt(rawExpression.length - 1) !== '}') && 
               (rawExpression.charAt(0) !== '[') && (rawExpression.charAt(rawExpression.length - 1) !== ']');
    }
}

export class Classes extends Base implements IHandler<IClassesBindings<IExpressionDetails> | 
                                                      IClassesBindings<Array<IExpressionDetails>> | 
                                                      IClassesBindings<Map<string, IExpressionDetails>>>,
                                             IVisibilityHandler {
    private readonly _nativeElement: Element;
    private readonly _attributeBasedClassManagement: boolean;

    private __hiddenBy: Set<string> | undefined;
    private get _hiddenBy(): Set<string> {
        if (Helpers.isUndefined(this.__hiddenBy)) {
            this.__hiddenBy = new Set<string>();
        }

        return this.__hiddenBy!;
    }

    private _staticClassNames: Set<string> | undefined;
    private _previousClassNames: Array<string>; //TODO: to Set?
    private _classNames: Array<string>; //TODO: to Set?

    public readonly nExpression: IClassesBindings<IExpressionDetails> | 
                                 IClassesBindings<Array<IExpressionDetails>> | 
                                 IClassesBindings<Map<string, IExpressionDetails>> | 
                                 undefined;
    public readonly hasNExpression: boolean;

    private _isDirty = false;
    public get isDirty(): boolean {
        return this._isDirty;
    }

    constructor(nativeElement: Element, attributes: Attributes) {
        super();

        this._nativeElement = nativeElement;
        this._attributeBasedClassManagement = nativeElement instanceof SVGElement;

        let className = '';

        if (this._attributeBasedClassManagement) {
            //className in SVGElements is not a css class names property as in the rest of html elements
            const rawClassName = nativeElement.getAttribute('class');
            if (rawClassName != null) {
                className = rawClassName;
            }
        } else {
            className = nativeElement.className;
        }

        this._previousClassNames = className.length > 0 ? className.split(/\s+/).filter(el => el.length > 0) : [];
        this._classNames = this._previousClassNames.slice();

        const expression = <string | undefined>attributes.get(Constants.HANDLERS.CLASS_HANDLER_ATTRIBUTE_NAME, true);
        if (Helpers.isString(expression)) {
            this.hasNExpression = true;

            const staticClassNames = new Set(this._classNames);

            if (ConditionExpressionData.isThisType(expression!)) {
                this.nExpression = new ConditionExpressionData(nativeElement, expression!, staticClassNames);
                this._staticClassNames = undefined; //is not used in static class check
            } else if (ArrayExpressionData.isThisType(expression!)) {
                this.nExpression = new ArrayExpressionData(nativeElement, expression!);
                this._staticClassNames = staticClassNames;
            } else {
                this.nExpression = new SimpleExpressionData(nativeElement, expression!);
                this._staticClassNames = staticClassNames;
            }
        } else {
            this.hasNExpression = false;
        }
    }

    public has(className: string): boolean {
        return this._classNames.indexOf(className) >= 0;
    }

    public getAll(): Readonly<Array<string>> {
        return Object.freeze(this._classNames.slice());
    }

    public add(className: string): void {
        if ((className.length > 0) && !this.has(className)) {
            this._classNames.push(className);
            this._isDirty = true;
        }
    }

    public remove(className: string): void {
        const valueIndex = this._classNames.indexOf(className);
        if (valueIndex >= 0) {
            this._classNames.splice(valueIndex, 1);
            this._isDirty = true;
        }
    }

    public toggle(className: string): void {
        if (this.has(className)) {
            this.remove(className);
        } else {
            this.add(className);
        }
    }
    
    public show(requestingHandlerName: string): void {
        this._hiddenBy.delete(requestingHandlerName);
        if (this._hiddenBy.size === 0) {
            this.remove(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME);
        }
    }

    public hide(requestingHandlerName: string): void  {
        this.add(Constants.STYLES.DEFAULT_HIDE_CLASS_NAME);
        this._hiddenBy.add(requestingHandlerName);
    }

    public bind(executionParams: ExecutionParams | undefined,
                executeExpression: (expression: string | null | undefined, 
                                    executionParams: ExecutionParams | undefined) => any): ExecutionParams | undefined {
        if (this.hasNExpression) {
            switch(this.nExpression!.type) {
                case 'simple':
                    const simpleExpressionData = <IClassesBindings<IExpressionDetails> & IExpressionPreviousValue<string>>this.nExpression!;
                    this.processExpressionExecution(simpleExpressionData.rawExpression, Constants.HANDLERS.CLASS_HANDLER_ATTRIBUTE_NAME, 
                                                    expression => executeExpression(expression, executionParams), 
                                                    data => this.toggleInternal(Helpers.stringify(data), simpleExpressionData, 
                                                                                className => !Helpers.isUndefined(this._staticClassNames) &&
                                                                                             !this._staticClassNames!.has(className)));
                break;
                case 'array':
                    const arrayExpressions = <Array<IExpressionDetails>>this.nExpression!.rawExpression;
                    const arrayExpressionsWithValues = new Map<IExpressionDetails & IExpressionPreviousValue<string>, string>();
                    const arrayExpressionsValues = new Set<string>();

                    for (let index = 0; index < arrayExpressions.length; index++) {
                        const currentExpressionDetails = <IExpressionDetails & IExpressionPreviousValue<string>>arrayExpressions[index];
                        this.processExpressionExecution(currentExpressionDetails, `[${Constants.HANDLERS.CLASS_HANDLER_ATTRIBUTE_NAME}]:${index}`, 
                                                        expression => executeExpression(expression, executionParams), 
                                                        data => {
                                                            const value = Helpers.stringify(data);

                                                            arrayExpressionsWithValues.set(currentExpressionDetails, value);
                                                            arrayExpressionsValues.add(value);
                                                        }, 
                                                        () => {
                                                            if (Helpers.isString(currentExpressionDetails.previousValue)) {
                                                                arrayExpressionsValues.add(currentExpressionDetails.previousValue!);   
                                                            }
                                                        });
                    }

                    for (const [key, value] of arrayExpressionsWithValues) {
                        this.toggleInternal(value, key, className => !arrayExpressionsValues.has(className) && 
                                                                     !Helpers.isUndefined(this._staticClassNames) &&
                                                                     !this._staticClassNames!.has(className));
                    }
                break;
                case 'condition':
                    for (const [key, value] of <Map<string, IExpressionDetails>>this.nExpression!.rawExpression) {
                        this.processExpressionExecution(value, `{${Constants.HANDLERS.CLASS_HANDLER_ATTRIBUTE_NAME}}:${key}`, 
                                                        expression => executeExpression(expression, executionParams), 
                                                        data => {
                                                            if (!!data) {
                                                                this.add(key);
                                                            } else {
                                                                this.remove(key);
                                                            }
                                                        });
                    }
                break;
            }
        }
    
        return executionParams;
    }
    
    public commit(): boolean {
        let wasDirty = false;

        if (this._isDirty) {
            if (this._previousClassNames.length !== this._classNames.length) {
                                    // \/ className used due to better performance in comparison with classList | TODO: Optimize
                this.setClassName(this._classNames.join(' '));
                this._previousClassNames = this._classNames.slice();
                wasDirty = true;
            } else {   
                for (let index = 0; index < this._classNames.length; index++) {
                    if (this._classNames[index] != this._previousClassNames[index]) {
                                          // \/ className used due to better performance in comparison with classList | TODO: Optimize
                        this.setClassName(this._classNames.join(' '));
                        this._previousClassNames = this._classNames.slice();
                        wasDirty = true;
                        
                        break;
                    }
                }
            }

            this._isDirty = false;
        }

        return wasDirty;
    }

    protected toggleInternal(className: string, targetExpression: IExpressionPreviousValue<string>, classNameRemovalAllowed: (className: string) => boolean): void {
        if (Helpers.isString(targetExpression.previousValue) && (targetExpression.previousValue !== className) && 
            classNameRemovalAllowed(targetExpression.previousValue!)) {
            this.remove(targetExpression.previousValue!);
        }

        targetExpression.previousValue = className;
        this.add(className);
    }

    private setClassName(className: string): void {
        if (this._attributeBasedClassManagement) {
            this._nativeElement.setAttribute('class', className);
        } else {
            this._nativeElement.className = className;
        }
    }
}