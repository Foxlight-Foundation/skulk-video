import styled from 'styled-components';
import type { LegalFooterProps } from './LegalFooter.types';

/**
 * The foot's height. It sits in the page's flow beneath the body, so it never
 * covers a control; a screen that fills the window leaves this much room.
 */
export const LEGAL_FOOTER_HEIGHT = '40px';

const H3 = 'MiniMax H3';

const Root = styled.footer`
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-height: ${LEGAL_FOOTER_HEIGHT};
  padding: 0 28px;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.font.monoSize.label};
  color: ${({ theme }) => theme.color.text5};
`;

const License = styled.button`
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-decoration: underline dotted;
  &:hover {
    color: ${({ theme }) => theme.color.text.muted};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.ring.focus};
    border-radius: ${({ theme }) => theme.radius.xs};
  }
`;

/** One license, a button when it can be opened. */
const license = (name: string, onOpen: (() => void) | undefined) =>
  onOpen !== undefined ? (
    <License type="button" onClick={onOpen}>
      {name} license
    </License>
  ) : (
    `${name} license`
  );

/**
 * The mono line at the page's foot: the license the selected model carries,
 * after MiniMax H3's, which every view shows whichever card is selected, and
 * a note before them when a screen has one to make.
 */
export const LegalFooter = ({ children, onLicense, onNotice, modelName = H3, 'data-testid': testId }: LegalFooterProps) => (
  <Root data-testid={testId}>
    {/* One inline run, so the separators keep their spaces inside the flex row. */}
    <span>
    {children !== undefined && (
      <>
        {children}
        {' · '}
      </>
    )}
    {modelName !== H3 && (
      <>
        {license(H3, onNotice)}
        {' · '}
      </>
    )}
    {license(modelName, modelName === H3 ? (onNotice ?? onLicense) : onLicense)}
    </span>
  </Root>
);
