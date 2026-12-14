import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '@sap/shared';
import { REPORT_PICK_ONE, REPORT_SUBMIT, REPORT_TEASER_TITLE, REPORT_TITLE, ReportSheet, noteLeft, reportLead, reportedNote } from './ReportSheet';

function open() {
  const onReport = vi.fn();
  const onCancel = vi.fn();
  const opener = document.createElement('button');
  opener.textContent = 'Report';
  document.body.append(opener);
  opener.focus();
  const utils = render(<ReportSheet title="Dune Dash" onReport={onReport} onCancel={onCancel} />);
  const dialog = screen.getByRole('dialog', { name: REPORT_TITLE });
  // Afterglow: the reasons are a radio group of choice tiles (the select before), named by "What’s wrong?".
  const reasons = screen.getByLabelText('What’s wrong?');
  const radio = (reason: ReportReason) => within(reasons).getByRole('radio', { name: REPORT_REASON_LABELS[reason] }) as HTMLInputElement;
  const note = screen.getByLabelText('Anything else? (optional)') as HTMLTextAreaElement;
  const submit = screen.getByRole('button', { name: REPORT_SUBMIT });
  return { ...utils, onReport, onCancel, opener, dialog, reasons, radio, note, submit };
}

describe('the report sheet (step 32)', () => {
  it('is a modal dialog that says what happens, starts on the reasons and lists the six as a radio group', () => {
    const { dialog, reasons, opener } = open();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByText(reportLead('Dune Dash'))).toBeDefined();
    expect(reasons.getAttribute('role')).toBe('radiogroup');
    const radios = within(reasons).getAllByRole('radio') as HTMLInputElement[];
    expect(document.activeElement, 'focus starts on the first reason').toBe(radios[0]);
    expect(radios.some((r) => r.checked), 'nothing picked at first').toBe(false);
    expect(radios.map((r) => r.value)).toEqual([...REPORT_REASONS]);
    expect(radios.map((r) => r.closest('label')?.textContent)).toEqual(REPORT_REASONS.map((r) => REPORT_REASON_LABELS[r]));
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual([REPORT_SUBMIT, 'Cancel']);
    opener.remove();
  });

  it('asks for a reason before it reports', () => {
    const { submit, onReport, reasons, radio, opener } = open();
    act(() => submit.click());
    expect(onReport).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(REPORT_PICK_ONE);
    expect(reasons.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(radio('broken'));
    act(() => radio('broken').click());
    expect(radio('broken').checked).toBe(true);
    expect(reasons.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    opener.remove();
  });

  it('reports the reason and the note as typed; the note field stops at 200 characters and counts down', () => {
    const { submit, onReport, radio, note, opener } = open();
    expect(note.maxLength).toBe(REPORT_NOTE_MAX);
    expect(screen.getByText(noteLeft(''))).toBeDefined();
    act(() => radio('scary').click());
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

  it('Part 2: on a story (a teaser before 2026-12-11) it reads "Report this story"', () => {
    render(<ReportSheet target="teaser" title="@ana’s story" onReport={vi.fn()} onCancel={vi.fn()} />);
    expect(REPORT_TEASER_TITLE).toBe('Report this story');
    const dialog = screen.getByRole('dialog', { name: REPORT_TEASER_TITLE });
    expect(within(dialog).getByText(reportLead('@ana’s story'))).toBeDefined();
  });
});
