const GENERAL_HEADING = "General";

export interface OptionBox<Field> {
  heading: string;
  fields: Field[];
}

// One box for each category. An option with no category goes into the "General" box,
// which comes first; the other boxes follow in the order of their first option.
export function optionBoxes<Field extends { category?: string }>(fields: Field[]): OptionBox<Field>[] {
  const boxes = new Map<string, OptionBox<Field>>();

  for (const field of fields) {
    const heading = field.category ?? GENERAL_HEADING;
    const box = boxes.get(heading) ?? { heading, fields: [] };
    box.fields.push(field);
    boxes.set(heading, box);
  }

  const general = boxes.get(GENERAL_HEADING);
  const others = [...boxes.values()].filter((box) => box.heading !== GENERAL_HEADING);
  return general ? [general, ...others] : others;
}
