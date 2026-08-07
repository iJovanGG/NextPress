import type { FormControl, StoredFormControlType, StoredFormControl } from "./controlTypes";
import type { FactoryControl } from "./defineControl";
import { booleanControl } from "./booleanControl";
import { dateControl } from "./dateControl";
import { datetimeControl } from "./datetimeControl";
import { fileuploadControl } from "./fileuploadControl";
import { hiddenControl } from "./hiddenControl";
import { numberControl } from "./numberControl";
import { radioControl } from "./radioControl";
import { selectControl } from "./selectControl";
import { textareaControl } from "./textareaControl";
import { textControl } from "./textControl";
import { timeControl } from "./timeControl";
import { togglesControl } from "./togglesControl";

// The one place that maps a stored `type` to a factory. A form in code names its factories itself.
const STORED_FACTORIES: Record<StoredFormControlType, (control: never) => FactoryControl> = {
  text: textControl,
  textarea: textareaControl,
  number: numberControl,
  boolean: booleanControl,
  select: selectControl,
  radio: radioControl,
  toggles: togglesControl,
  date: dateControl,
  datetime: datetimeControl,
  time: timeControl,
  hidden: hiddenControl,
  fileupload: fileuploadControl,
};

// A stored control as a factory call.
export function storedControl(control: StoredFormControl): FactoryControl {
  const make = STORED_FACTORIES[control.type] as (settings: FormControl) => FactoryControl;
  return make(control);
}
