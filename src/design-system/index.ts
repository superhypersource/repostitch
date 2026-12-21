/**
 * RepoStitch Design System
 * Public API barrel export.
 *
 * Open Design Principle: A single, documented entry point for consumers.
 */

// Badge
export {
  Badge,
  type BadgeProps,
  type BadgeTone,
  type BadgeVariant,
  StatusDot,
  type StatusDotProps,
} from './components/Badge';

// Button
export {
  Button,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
  IconButton,
  type IconButtonProps,
} from './components/Button';

// Card
export {
  Card,
  CardDescription,
  type CardDescriptionProps,
  CardFooter,
  type CardFooterProps,
  CardHeader,
  type CardHeaderProps,
  type CardProps,
  CardSubtitle,
  type CardSubtitleProps,
  CardTitle,
  type CardTitleProps,
  type CardVariant,
  cardFocusRingStyles,
  InteractiveCard,
  type InteractiveCardProps,
} from './components/Card';
// Chip
export { Chip, type ChipProps, type ChipVariant } from './components/Chip';
// Dialog
export {
  Dialog,
  type DialogProps,
  DialogSection,
  type DialogSectionProps,
} from './components/Dialog';

// Input
export {
  BareInput,
  type BareInputProps,
  Input,
  InputBar,
  type InputBarProps,
  type InputProps,
} from './components/Input';
// Layout & typography
export {
  Body,
  Container,
  type ContainerProps,
  Display,
  Headline,
  Mono,
  Section,
  SectionHeader,
  type SectionHeaderProps,
  type SectionProps,
  Title,
  type TypographyProps,
} from './components/Layout';
// Tokens
export {
  type BorderRadiusKey,
  type BreakpointKey,
  borderRadius,
  breakpoints,
  type ColorKey,
  colors,
  container,
  cssVars,
  designTokens,
  type FontFamilyKey,
  type FontSizeKey,
  fontFamily,
  fontSize,
  getTokenValue,
  type MotionKey,
  motion,
  type OpacityKey,
  opacity,
  type ShadowKey,
  type SpacingKey,
  shadows,
  spacing,
  type ZIndexKey,
  zIndex,
} from './tokens';
