export interface TemplateField {
  id: string;
  label: string;
  kind: 'text' | 'choice' | 'number' | 'photo';
  options?: string[];
  unit?: string;
  /** For a number line: only a whole number from min to max is allowed. */
  whole?: { min: number; max: number };
  /** For a number line: a value below this has no meaning and is refused. */
  min?: number;
  required: boolean;
  /** The line is shown as text and cannot be edited. Its value comes with the record the form starts from. */
  locked?: boolean;
}

/** The giver and receiver name lines are added by every form and fill `parties`, not `fields`. */
export interface Template {
  id: string;
  title: string;
  fields: TemplateField[];
}