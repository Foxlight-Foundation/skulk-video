import styled, { css } from 'styled-components';
import type { ButtonProps, ButtonSize, ButtonVariant } from './Button.types';

const Root = styled.button<{ $variant: ButtonVariant; $size: ButtonSize }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[4]};
  border-radius: ${({ $size, theme }) => ($size === 'sm' ? theme.radius.md : theme.radius.xl)};
  font-family: ${({ theme }) => theme.font.sans};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  font-size: ${({ $size, theme }) => ($size === 'sm' ? theme.font.size.caption : theme.font.size.body)};
  line-height: ${({ theme }) => theme.font.lineHeight.tight};
  padding: ${({ $size }) => ($size === 'sm' ? '5px 10px' : '10px 16px')};
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.color.text.body};
  cursor: pointer;
  transition:
    transform ${({ theme }) => theme.motion.fast} ${({ theme }) => theme.motion.ease},
    border-color ${({ theme }) => theme.motion.fast},
    background ${({ theme }) => theme.motion.fast};

  ${({ $variant, $size, theme }) => {
    switch ($variant) {
      case 'primary':
        return css`
          background: ${theme.color.gradient.foxlight};
          color: ${theme.color.onFoxlight};
          font-weight: ${theme.font.weight.bold};
          box-shadow: ${theme.shadow.glow};
          padding: ${$size === 'sm' ? '6px 14px' : '11px 20px'};
          font-size: ${$size === 'sm' ? theme.font.size.bodySm : theme.font.size.bodyLg};
        `;
      case 'secondary':
        return css`
          border-color: ${theme.color.line.control};
        `;
      case 'ghost':
        return css`
          color: ${theme.color.starlight};
        `;
      case 'danger':
        return css`
          color: ${theme.color.danger};
          border-color: ${theme.color.line.danger};
        `;
    }
  }}

  &:hover:not(:disabled) {
    border-color: ${({ $variant, theme }) =>
      $variant === 'primary' ? 'transparent' : theme.color.line.strong};
    background: ${({ $variant, theme }) =>
      $variant === 'primary' ? theme.color.gradient.foxlight : theme.color.fill.hover};
  }
  &:active:not(:disabled) {
    transform: scale(0.98);
    background: ${({ $variant, theme }) =>
      $variant === 'primary' ? theme.color.gradient.foxlight : theme.color.fill.press};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
  }
  &:disabled {
    cursor: default;
    background: ${({ theme }) => theme.color.fill.hover};
    color: ${({ theme }) => theme.color.text5};
    box-shadow: none;
    border-color: transparent;
  }
`;

const Shortcut = styled.span`
  font-size: ${({ theme }) => theme.font.monoSize.value};
  opacity: 0.7;
`;

/**
 * Action button. One primary (amber, glowing) per view; secondary is
 * outlined, ghost is starlight text, danger is outlined red and never
 * filled. Verbs only: Render, Plan, Refine with guides, Same seed, Cancel.
 */
export const Button = ({
  variant = 'secondary',
  size = 'md',
  shortcut,
  disabled = false,
  type = 'button',
  onClick,
  children,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: ButtonProps) => (
  <Root
    $variant={variant}
    $size={size}
    type={type}
    disabled={disabled}
    onClick={onClick}
    aria-label={ariaLabel}
    data-testid={testId}
  >
    {children}
    {shortcut !== undefined && <Shortcut aria-hidden>{shortcut}</Shortcut>}
  </Root>
);
