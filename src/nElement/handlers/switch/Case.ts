import { IExpressionDetails } from '../../../interfaces/expression/IExpressionDetails';

import { IHandler } from '../../../interfaces/nElement/IHandler';

import { IDisposable } from '../../../interfaces/IDisposable'

import { Base } from '../base/Base';

import { Attributes } from '../Attributes';
import { Classes } from '../Classes';
import { Switch } from './Switch';

import { ExpressionDetails } from '../../../expression/ExpressionDetails';
import { ExecutionParams } from '../../../expression/ExpressionExecParamsHelper';

import { Helpers } from '../../../Helpers';
import { Constants } from '../../../Constants';
import { Console } from '../../../Console';

export class Case extends Base implements IHandler<IExpressionDetails>, IDisposable {
    private readonly _classes: Classes | undefined;
    private readonly _controllingSwitch: Switch | undefined;

    private _removeFromParentSwitch: (() => void) | undefined;

    private _previousIsVisible = true;
    
    private _isVisible = true;
    public get isVisible(): boolean {
        return this._isVisible;
    }
    protected set isVisible(isVisible: boolean) {
        this._isVisible = isVisible;
        this._isDirty = true;
    }

    private _value: any = undefined;
    protected get value(): any {
        return this._value;
    }
    protected set value(value: any) {
        this._value = value;
    }

    public readonly nExpression: IExpressionDetails | undefined;
    public readonly hasNExpression: boolean;

    private _isDirty = false;
    public get isDirty(): boolean {
        return this._isDirty;
    }

    constructor(nativeElement: Element, attributes: Attributes, classes: Classes, controllingSwitch: Switch | undefined) {
        super();
        
        const expression = <string | undefined>attributes.get(Constants.HANDLERS.SWITCH_CASE_HANDLER_ATTRIBUTE_NAME, true);
        if (Helpers.isString(expression)) {
            if (!Helpers.isUndefined(controllingSwitch) && controllingSwitch!.hasNExpression) {
                this._classes = classes;
                this._controllingSwitch = controllingSwitch;

                this.hasNExpression = true;
                this.nExpression = ExpressionDetails.create(expression!);
                
                this._removeFromParentSwitch = controllingSwitch!.addCase(this);
            } else {
                this.hasNExpression = false;

                Console.error(nativeElement, `invalid operation: ${Constants.HANDLERS.SWITCH_CASE_HANDLER_ATTRIBUTE_NAME} must have a direct ${Constants.HANDLERS.SWITCH_HANDLER_ATTRIBUTE_NAME} ${Constants.DISPLAY_NAME} parent.`);
            }
        } else {
            this.hasNExpression = false;
        }
    }

    //TODO: binds in switch context, so it will not see local context like var, fix??
    public bind(executionParams: ExecutionParams | undefined,
                executeExpression: (expression: string | null | undefined, 
                                    executionParams: ExecutionParams | undefined) => any): ExecutionParams | undefined {
        if (this.hasNExpression) {
            this.processExpressionExecution(this.nExpression!, Constants.HANDLERS.SWITCH_CASE_HANDLER_ATTRIBUTE_NAME,
                                            expression => executeExpression(expression, executionParams), 
                                            data => this.value = Helpers.isPrimitive(data) && 
                                                                 (!Helpers.isNumber(data) || Helpers.isNumber(data) && !isNaN(data))
                                                                            ? data 
                                                                            : Helpers.stringify(data));

            this.isVisible = this._controllingSwitch!.value === this.value;
        }

        return executionParams;
    }
    
    public commit(): boolean {
        let wasDirty = false;

        if (this._isDirty) {
            if (this._previousIsVisible !== this._isVisible) {
                if (this._isVisible) {
                    this._classes!.show(Constants.HANDLERS.SWITCH_CASE_HANDLER_ATTRIBUTE_NAME);
                } else {
                    this._classes!.hide(Constants.HANDLERS.SWITCH_CASE_HANDLER_ATTRIBUTE_NAME);
                }

                this._previousIsVisible = this._isVisible;
                wasDirty = true;
            }

            this._isDirty = false;
        }

        return wasDirty;
    }

    public dispose(): void {
        if (this.hasNExpression && !Helpers.isUndefined(this._removeFromParentSwitch)) {
            this._removeFromParentSwitch!();
            this._removeFromParentSwitch = undefined;
        }
    }
}