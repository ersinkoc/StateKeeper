// The README examples, kept compiling (npm run typecheck) and running.
import { useState } from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { createHistory, defineCommand } from '../../src/index'
import { useHistory } from '../../src/adapters/react'
import { keyboardShortcuts } from '../../src/plugins'

describe('README examples', () => {
  it('quick start', () => {
    const history = createHistory({ initialState: { count: 0 }, limit: 100 })
    history.push({ count: 1 })
    history.push({ count: 2 })
    history.push({ count: 3 })
    expect(history.getState()).toEqual({ count: 3 })
    history.undo()
    expect(history.getState()).toEqual({ count: 2 })
    history.redo()
    expect(history.getState()).toEqual({ count: 3 })
  })

  it('react integration', () => {
    function Counter() {
      const [history] = useState(() => createHistory({ initialState: { count: 0 } }))
      const { state, canUndo, canRedo, push, undo, redo } = useHistory(history)

      return (
        <div>
          <h1>{state.count}</h1>
          <button onClick={() => push({ count: state.count + 1 })}>Increment</button>
          <button onClick={undo} disabled={!canUndo}>
            Undo
          </button>
          <button onClick={redo} disabled={!canRedo}>
            Redo
          </button>
        </div>
      )
    }

    const { getByText, getByRole } = render(<Counter />)
    expect(getByText('Undo')).toHaveProperty('disabled', true)
    act(() => {
      fireEvent.click(getByText('Increment'))
    })
    act(() => {
      fireEvent.click(getByText('Increment'))
    })
    expect(getByRole('heading').textContent).toBe('2')
    act(() => {
      fireEvent.click(getByText('Undo'))
    })
    expect(getByRole('heading').textContent).toBe('1')
    expect(getByText('Redo')).toHaveProperty('disabled', false)
  })

  it('command strategy', () => {
    interface CounterState {
      count: number
    }

    const incrementCommand = defineCommand<CounterState, number>({
      name: 'increment',
      execute: (state, amount) => ({ ...state, count: state.count + amount }),
      undo: (state, amount) => ({ ...state, count: state.count - amount }),
    })

    const history = createHistory<CounterState>({ initialState: { count: 0 }, strategy: 'command' })
    const commandStrategy = history.getStrategy()
    commandStrategy.registerCommand(incrementCommand)

    const newState = commandStrategy.execute(incrementCommand, 5, history.getState())
    history.push(newState)
    expect(history.getState()).toEqual({ count: 5 })
    expect(history.getHistory().entries[0]?.command?.name).toBe('increment')
  })

  it('patch strategy and events', () => {
    const history = createHistory({
      initialState: { count: 0, name: 'John', items: [] as number[] },
      strategy: 'patch',
    })
    const sources: string[] = []
    const unsubscribe = history.on('state-change', (event) => {
      sources.push(`${event.source}:${event.state.count}`)
    })
    history.push({ count: 1, name: 'Jane', items: [1, 2] })
    history.undo()
    unsubscribe()
    history.redo()
    expect(sources).toEqual(['push:1', 'undo:0'])
    expect(history.getState()).toEqual({ count: 1, name: 'Jane', items: [1, 2] })
  })

  it('plugins', () => {
    const history = createHistory({
      initialState: { count: 0 },
      plugins: [
        keyboardShortcuts({
          undo: ['ctrl+z', 'meta+z'],
          redo: ['ctrl+y', 'ctrl+shift+z', 'meta+shift+z'],
          ignoreInputs: true,
          preventDefault: true,
        }),
      ],
    })
    history.push({ count: 1 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))
    expect(history.getState()).toEqual({ count: 0 })
    history.destroy()
  })
})
