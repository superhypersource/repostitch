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

// Input
export {
  Input,
  InputBar,
  BareInput,
  type InputProps,
  type InputBarProps,
  type BareInputProps,
} from './components/Input';

// Select
export {
  Select,
  type SelectProps,
  type SelectOption,
} from './components/Select';

// Textarea
export {
  Textarea,
  type TextareaProps,
} from './components/Textarea';

// Tabs
export {
  Tabs,
  type TabsProps,
  type TabOption,
  type TabsVariant,
  type TabsSize,
} from './components/Tabs';

// Icon
export {
  Icon,
  ICON_NAMES,
  type IconProps,
  type IconName,
} from './components/Icon';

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