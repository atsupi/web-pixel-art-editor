// src/App.test.tsx
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from '../App';
import { DEFAULT_PALETTE } from '../utils/encoder';

describe('Pixel Art Editor UI & Shortcuts', () => {
  it('renders a 32x32 grid (1024 pixels)', () => {
    render(<App />);
    expect(screen.getByTestId('pixel-0')).toBeInTheDocument();
    expect(screen.getByTestId('pixel-1023')).toBeInTheDocument();
  });

  it('treats a multi-pixel drag stroke as a single Undo/Redo step', () => {
    render(<App />);
    const undoBtn = screen.getByRole('button', { name: /Undo/i });
    const redoBtn = screen.getByRole('button', { name: /Redo/i });

    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    const p0 = screen.getByTestId('pixel-0');
    const p1 = screen.getByTestId('pixel-1');
    const p2 = screen.getByTestId('pixel-2');

    fireEvent.mouseDown(p0);
    fireEvent.mouseEnter(p1);
    fireEvent.mouseEnter(p2);
    fireEvent.mouseUp(window);

    expect(p0).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
    expect(p1).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
    expect(p2).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });

    // 1回の Undo ボタンクリックで3マスとも初期色に戻る
    fireEvent.click(undoBtn);
    expect(p0).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[0] });
    expect(p1).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[0] });
    expect(p2).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[0] });

    // 1回の Redo ボタンクリックで3マスとも復元される
    fireEvent.click(redoBtn);
    expect(p0).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
    expect(p1).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
    expect(p2).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
  });

  it('supports Ctrl+Z, Ctrl+Y, and Ctrl+Shift+Z keyboard shortcuts', () => {
    render(<App />);
    const p3 = screen.getByTestId('pixel-3');

    fireEvent.mouseDown(p3);
    fireEvent.mouseUp(window);
    expect(p3).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });

    // Ctrl+Z で Undo
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(p3).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[0] });

    // Ctrl+Y で Redo
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(p3).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });

    // Ctrl+Z で再度 Undo し、Ctrl+Shift+Z で Redo
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(p3).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[0] });

    fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(p3).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
  });

  it('does not trigger canvas Undo when typing inside Name or Comment inputs', () => {
    render(<App />);
    const p4 = screen.getByTestId('pixel-4');

    fireEvent.mouseDown(p4);
    fireEvent.mouseUp(window);
    expect(p4).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });

    // Name 欄にフォーカスを当てて Ctrl+Z を押してもキャンバスは巻き戻らない
    const nameInput = screen.getByLabelText(/^Name/i);
    nameInput.focus();
    fireEvent.keyDown(nameInput, { key: 'z', ctrlKey: true });
    expect(p4).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });

    // Comment 欄にフォーカスを当てた場合も同様
    const commentTextarea = screen.getByLabelText(/^Comment/i);
    commentTextarea.focus();
    fireEvent.keyDown(commentTextarea, { key: 'z', ctrlKey: true });
    expect(p4).toHaveStyle({ backgroundColor: DEFAULT_PALETTE[8] });
  });
});
