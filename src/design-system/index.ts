/**
 * RepoStitch Design System
 * Public API barrel export.
 *
 * Open Design Principle: A single, documented entry point for consumers.
 */

// Tokens
export {
  colors,
  borderRadius,
  spacing,
  fontFamily,
  fontSize,
  motion,
  shadows,
  breakpoints,
  container,
  zIndex,
  opacity,
  designTokens,
  cssVars,
  getTokenValue,
  type ColorKey,
  type BorderRadiusKey,
  type SpacingKey,
  type FontFamilyKey,
  type FontSizeKey,
  type MotionKey,
  type ShadowKey,
  type BreakpointKey,
  type ZIndexKey,
  type OpacityKey,
} from './tokens';

// Button
export {
  Button,
  IconButton,
  type ButtonProps,
  type IconButtonProps,
  type ButtonVariant,
  type ButtonSize,
} from './components/Button';

// Card
export {
  Card,
  InteractiveCard,
  cardFocusRingStyles,
  CardHeader,
  CardTitle,
  CardSubtitle,
  CardDescription,
  CardFooter,
  type CardProps,
  type InteractiveCardProps,
  type CardVariant,
  type CardHeaderProps,
  type CardTitleProps,
  type CardSubtitleProps,
  type CardDescriptionProps,
  type CardFooterProps,
} from './components/Card';

// Badge
export {
  Badge,
  StatusDot,
  type BadgeProps,
  type BadgeVariant,
  type BadgeTone,
  type StatusDotProps,
} from './components/Badge';

// Chip
export { Chip, type ChipProps, type ChipVariant } from './components/Chip';

// Form primitives & validation contract
export {
  mergeDescribedBy,
  resolveFieldIds,
  type FieldIds,
} from './formContract';
export { FieldError, type FieldErrorProps } from './components/FieldError';
export { FormField, type FormFieldProps } from './components/FormField';
export {
  Input,
  InputBar,
  BareInput,
  type InputProps,
  type InputBarProps,
  type BareInputProps,
} from './components/Input';
export { Select, type SelectProps } from './components/Select';
export { Textarea, type TextareaProps } from './components/Textarea';
export { Checkbox, type CheckboxProps } from './components/Checkbox';

// Dialog
export {
  Dialog,
  DialogSection,
  type DialogProps,
  type DialogSectionProps,
} from './components/Dialog';

// Layout & typography
export {
  Container,
  Section,
  SectionHeader,
  Display,
  Headline,
  Title,
  Body,
  Mono,
  type ContainerProps,
  type SectionProps,
  type SectionHeaderProps,
  type TypographyProps,
} from './components/Layout';