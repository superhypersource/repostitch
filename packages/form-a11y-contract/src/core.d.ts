export function mergeDescribedBy(
  ...values: Array<string | false | null | undefined>
): string | undefined;

export interface FieldIds {
  controlId: string;
  hintId: string;
  errorId: string;
}

export function resolveFieldIds(controlId: string): FieldIds;

export interface FieldA11yOptions {
  describedBy?: string;
  hint?: string;
  error?: string;
  hintId?: string;
  errorId?: string;
  invalid?: boolean;
}

export interface FieldA11yProps {
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

export function getFieldA11yProps(options: FieldA11yOptions): FieldA11yProps;
