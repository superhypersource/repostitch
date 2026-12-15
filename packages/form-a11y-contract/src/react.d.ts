import type {
  CSSProperties,
  ForwardRefExoticComponent,
  InputHTMLAttributes,
  ReactNode,
  RefAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

export { getFieldA11yProps, mergeDescribedBy, resolveFieldIds } from './core.js';

export interface FieldErrorProps {
  id?: string;
  message?: string;
  className?: string;
  style?: CSSProperties;
}

export function FieldError(props: FieldErrorProps): ReactNode;

export interface FormFieldProps {
  id: string;
  label?: ReactNode;
  hint?: string;
  error?: string;
  hintId?: string;
  errorId?: string;
  className?: string;
  children: ReactNode;
}

export function FormField(props: FormFieldProps): ReactNode;

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select: ForwardRefExoticComponent<SelectProps & RefAttributes<HTMLSelectElement>>;

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea: ForwardRefExoticComponent<TextareaProps & RefAttributes<HTMLTextAreaElement>>;

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  hint?: string;
  error?: string;
}

export const Checkbox: ForwardRefExoticComponent<CheckboxProps & RefAttributes<HTMLInputElement>>;
