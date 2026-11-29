import { useEffect, useRef, type ChangeEvent, type CompositionEvent } from 'react';
import styled from 'styled-components';
import type { PromptSurfaceProps } from './PromptSurface.types';

const Root = styled.div`
  border-radius: ${({ theme }) => theme.radius.hero};
  background: ${({ theme }) => theme.color.surface.card};
  border: 1px solid ${({ theme }) => theme.color.line.card};
  box-shadow: ${({ theme }) => theme.shadow.card};
  overflow: hidden;
  font-family: ${({ theme }) => theme.font.sans};
  color: ${({ theme }) => theme.color.text.heading};
`;

const Head = styled.div`
  padding: 26px 28px 0;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  letter-spacing: ${({ theme }) => theme.font.letterSpacing.label};
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.text.label};
`;

const Count = styled.span<{ $over: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ $over, theme }) => ($over ? theme.color.danger : theme.color.text.label)};
`;

const Meta = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.meta};
  color: ${({ theme }) => theme.color.text.label};
`;

const Area = styled.textarea<{ $structured: boolean; $minHeight: number }>`
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 16px 28px 0;
  min-height: ${({ $minHeight }) => $minHeight}px;
  resize: vertical;
  background: transparent;
  border: 0;
  outline: 0;
  color: ${({ theme }) => theme.color.text.heading};
  font-family: ${({ $structured, theme }) => ($structured ? theme.font.mono : theme.font.sans)};
  font-size: ${({ $structured, theme }) => ($structured ? theme.font.size.bodySm : theme.font.size.prompt)};
  line-height: ${({ theme }) => theme.font.lineHeight.prompt};
  caret-color: ${({ theme }) => theme.color.foxlight};
  &::placeholder {
    color: ${({ theme }) => theme.color.text.label};
  }
`;

/**
 * The compose surface: a large writing area at reading size under a mono
 * label, with the reference chips, slate and actions beneath as children.
 * `structured` switches to mono for model-structured prompts.
 */
export const PromptSurface = ({
  value,
  onChange,
  placeholder = "Describe the shot. Intent, or a prompt in the model's own structure.",
  label = 'Shot 01 · untitled',
  meta,
  maxChars,
  countChars = (text: string) => text.length,
  structured = false,
  minHeight = 150,
  'aria-label': ariaLabel = 'Prompt',
  autoFocus = false,
  onCompositionStart,
  onCompositionEnd,
  children,
  'data-testid': testId,
}: PromptSurfaceProps) => {
  const area = useRef<HTMLTextAreaElement>(null);
  // The surface can take over from another writing area mid-sentence, so
  // the caret lands after the text, not at the start of it.
  useEffect(() => {
    const element = area.current;
    if (!autoFocus || element === null) {
      return;
    }
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, [autoFocus]);
  return (
  <Root data-testid={testId}>
    <Head>
      <Label>{label}</Label>
      {/* Quiet until the bound is close, loud past it: a prompt the child
          would refuse says so here rather than at Render. */}
      {maxChars !== undefined && countChars(value) > maxChars * 0.9 ? (
        <Count $over={countChars(value) > maxChars} aria-label="Prompt length">
          {String(countChars(value))} / {String(maxChars)}
        </Count>
      ) : (
        meta !== undefined && <Meta>{meta}</Meta>
      )}
    </Head>
    <Area
      ref={area}
      value={value}
      onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
        onChange(event.target.value);
      }}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={(event: CompositionEvent<HTMLTextAreaElement>) => {
        onCompositionEnd?.(event.currentTarget.value);
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      $structured={structured}
      $minHeight={minHeight}
      spellCheck={!structured}
    />
    {children}
  </Root>
  );
};
