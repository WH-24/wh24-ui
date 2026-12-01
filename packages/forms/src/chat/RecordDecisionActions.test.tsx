import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RecordDecisionActions } from './RecordDecisionActions.js'

describe('RecordDecisionActions', () => {
  it('ошибка «Против» — окно остаётся открытым с причиной', async () => {
    const decide = vi.fn().mockRejectedValue(new Error('409'))
    render(
      <RecordDecisionActions decision={{ stepName: 'КП', choices: ['approved', 'rejected'], returnTargets: [], decide }} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Отклонить/ }))
    fireEvent.change(screen.getByLabelText('Причина'), { target: { value: 'дорого' } })
    const buttons = screen.getAllByRole('button', { name: 'Отклонить' })
    fireEvent.click(buttons[buttons.length - 1])
    await waitFor(() => expect(decide).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect((screen.getByLabelText('Причина') as HTMLTextAreaElement).value).toBe('дорого')
  })
})
