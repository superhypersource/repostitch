export { mergeDescribedBy } from './core.js';

export function bindFieldDescription(
  element: Element | null | undefined,
  token: string | undefined
): void;

export function unbindFieldDescription(
  element: Element | null | undefined,
  token: string | undefined
): void;

export function setFieldError(
  control: Element | null | undefined,
  errorId: string | undefined,
  message?: string
): void;

export function clearFieldError(
  control: Element | null | undefined,
  errorId: string | undefined
): void;
