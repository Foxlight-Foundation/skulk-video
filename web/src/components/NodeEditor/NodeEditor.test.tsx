import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { renderWithTheme } from '../../test/render';
import { NodeEditor } from './NodeEditor';

describe('NodeEditor', () => {
  it('is a dialog placed where the caller says, closed by Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithTheme(
      <NodeEditor title="MODE" x={700} y={380} onClose={onClose} aside={<button type="button">open in compose</button>}>
        <input aria-label="Value" />
      </NodeEditor>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit MODE' });
    expect(dialog).toHaveStyle({ left: '700px', top: '380px', width: '320px' });
    expect(screen.getByRole('button', { name: 'open in compose' })).toBeInTheDocument();
    await user.click(screen.getByRole('textbox', { name: 'Value' }));
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape while focus is still on the button that opened it', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithTheme(
      <div>
        <button type="button">opener</button>
        <NodeEditor title="SEED" x={0} y={0} onClose={onClose}>
          <span>control</span>
        </NodeEditor>
      </div>,
    );
    screen.getByRole('button', { name: 'opener' }).focus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('takes the focus to the control that is on, and gives it back to the opener on Escape', async () => {
    const user = userEvent.setup();
    const Host = () => {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            opener
          </button>
          {open && (
            <NodeEditor
              title="MODE"
              x={0}
              y={0}
              onClose={() => {
                setOpen(false);
              }}
            >
              <input type="radio" name="m" aria-label="auto" />
              <input type="radio" name="m" aria-label="frames" defaultChecked />
            </NodeEditor>
          )}
        </div>
      );
    };
    renderWithTheme(<Host />);
    await user.click(screen.getByRole('button', { name: 'opener' }));
    expect(screen.getByRole('radio', { name: 'frames' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'opener' })).toHaveFocus();
  });

  it('stops short of the frame edge and scrolls what is beneath the head', () => {
    renderWithTheme(
      <NodeEditor title="REFERENCE" x={10} y={500} onClose={() => undefined}>
        <div>a long picker</div>
      </NodeEditor>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit REFERENCE' });
    expect(dialog).toHaveStyle({ top: '500px' });
    expect(screen.getByText('a long picker').parentElement).toHaveStyle({ overflowY: 'auto' });
  });

  it('is kept inside the frame sideways when the frame width is known', () => {
    renderWithTheme(
      <NodeEditor title="MODE" x={700} y={40} within={800} onClose={() => undefined}>
        <div>a control</div>
      </NodeEditor>,
    );
    expect(screen.getByRole('dialog', { name: 'Edit MODE' })).toHaveStyle({ left: '468px' });
    // A frame narrower than the editor shrinks it to fit.
    renderWithTheme(
      <NodeEditor title="PROMPT" x={0} y={40} width={440} within={300} onClose={() => undefined}>
        <div>a control</div>
      </NodeEditor>,
    );
    expect(screen.getByRole('dialog', { name: 'Edit PROMPT' })).toHaveStyle({ left: '12px', width: '276px' });
  });

  it('hangs above its anchor when placed above', () => {
    renderWithTheme(
      <NodeEditor title="MODE" x={10} y={400} placement="above" onClose={() => undefined}>
        <div>a control</div>
      </NodeEditor>,
    );
    expect(screen.getByRole('dialog', { name: 'Edit MODE' })).toHaveStyle({ top: '400px', transform: 'translateY(-100%)' });
  });

  it('closes on a press outside and stays on a press inside', () => {
    const onClose = vi.fn();
    renderWithTheme(
      <div>
        <span data-testid="outside">canvas</span>
        <NodeEditor title="SEED" x={0} y={0} width={240} onClose={onClose}>
          <span data-testid="inside">control</span>
        </NodeEditor>
      </div>,
    );
    fireEvent.pointerDown(screen.getByTestId('inside'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByTestId('outside'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
