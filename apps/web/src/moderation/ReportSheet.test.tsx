import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS } from '@sap/shared';
import { REPORT_PICK_ONE, REPORT_SUBMIT, REPORT_TITLE, ReportSheet, noteLeft, reportLead, reportedNote } from './ReportSheet';

function open() {
  const onReport = vi.fn();
  const onCancel = vi.fn();
  const opener = document.createElement('button');
  opener.textContent = 'Report';
  document.body.append(opener);
  opener.focus();
  const utils = render(<ReportSheet title="Dune Dash" onReport={onReport} onCancel={onCancel} />);
  const dialog = screen.getByRole('dialog', { name: REPORT_TITLE });
  const select = screen.getByLabelText('What’s wrong?') as HTMLSelectElement;
  const note = screen.getByLabelText('Anything else? (optional)') as HTMLTextAreaElement;
  const submit = screen.getByRole('button', { name: REPORT_SUBMIT });
  return { ...utils, onReport, onCancel, opener, dialog, select, note, submit };
}

describe('the report sheet (step 32)', () => {
  it('is a modal dialog that says what happens, starts on the reason select and lists the six reasons', () => {
    const { dialog, select, opener } = open();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByText(reportLead('Dune Dash'))).toBeDefined();
    expect(document.activeElement).toBe(select);
    const options = [...select.options];
    expect(options[0]?.value, 'nothing picked at first').toBe('');
    expect(options[0]?.disabled).toBe(true);
    expect(options.slice(1).map((o) => o.value)).toEqual([...REPORT_REASONS]);
    expect(options.slice(1).map((o) => o.textContent)).toEqual(REPORT_REASONS.map((r) => REPORT_REASON_LABELS[r]));
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual([REPORT_SUBMIT, 'Cancel']);
    opener.remove();
  });

  it('asks for a reason before it reports', () => {
    const { submit, onReport, select, opener } = open();
    act(() => submit.click());
    expect(onReport).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(REPORT_PICK_ONE);
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(select);
    fireEvent.change(select, { target: { value: 'broken' } });
    expect(screen.queryByRole('alert')).toBeNull();
    opener.remove();
  });

  it('reports the reason and the note as typed; the note field stops at 200 characters and counts down', () => {
    const { submit, onReport, select, note, opener } = open();
    expect(note.maxLength).toBe(REPORT_NOTE_MAX);
    expect(screen.getByText(noteLeft(''))).toBeDefined();
    fireEvent.change(select, { target: { value: 'scary' } });
    fireEvent.change(note, { target: { value: 'x'.repeat(250) } });
    expect(note.value).toHaveLength(REPORT_NOTE_MAX);
    expect(screen.getByText('0 characters left')).toBeDefined();
    fireEvent.change(note, { target: { value: 'it jumps out' } });
    act(() => submit.click());
    expect(onReport).toHaveBeenCalledWith('scary', 'it jumps out');
    expect(noteLeft('x'.repeat(199))).toBe('1 character left');
    expect(reportedNote('Dune Dash')).toBe('Dune Dash is hidden on this device. Thanks, your report is saved here to send later.');
    opener.remove();
  });

  it('Escape, the scrim and Cancel close it and give focus back to Report; keys stop at the sheet', () => {
    const { onCancel, opener, unmount } = open();
    const outside = vi.fn();
    window.addEventListener('keydown', outside);
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    expect(outside, 'the feed never hears the keys').not.toHaveBeenCalled();
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(onCancel).toHaveBeenCalledTimes(1);
    act(() => screen.getByTestId('report-sheet').click());
    expect(onCancel).toHaveBeenCalledTimes(2);
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    expect(onCancel).toHaveBeenCalledTimes(3);
    unmount();
    expect(document.activeElement).toBe(opener);
    window.removeEventListener('keydown', outside);
    opener.remove();
  });
});
