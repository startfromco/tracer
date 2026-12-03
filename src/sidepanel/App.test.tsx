import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from './App'

test('shows the empty state before anything is captured', () => {
  render(<App />)
  expect(screen.getByText('No requests captured yet.')).toBeDefined()
})
