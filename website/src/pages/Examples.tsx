import { Card } from '../components/ui/card'

export function Examples() {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-4xl font-bold mb-4">Examples</h1>
        <p className="text-muted-foreground mb-8">
          Real-world examples of using StateKeeper in different scenarios
        </p>

        <div className="space-y-8">
          {/* Todo List */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold mb-4">Todo List with Undo/Redo</h2>
            <p className="text-muted-foreground mb-4">
              Track todos with full undo/redo support using snapshot strategy
            </p>
            <pre className="bg-muted p-4 rounded-md overflow-x-auto">
              <code>{`import { createHistory } from '@oxog/statekeeper'

interface Todo {
  id: string
  text: string
  completed: boolean
}

interface TodoState {
  todos: Todo[]
}

const history = createHistory<TodoState>({
  initialState: { todos: [] },
  strategy: 'snapshot',
  limit: 50
})

// Add todo
function addTodo(text: string) {
  const newTodo: Todo = {
    id: crypto.randomUUID(),
    text,
    completed: false
  }

  const current = history.getState()
  history.push({
    todos: [...current.todos, newTodo]
  })
}

// Toggle todo
function toggleTodo(id: string) {
  const current = history.getState()
  history.push({
    todos: current.todos.map(todo =>
      todo.id === id ? { ...todo, completed: !todo.completed } : todo
    )
  })
}

// Delete todo
function deleteTodo(id: string) {
  const current = history.getState()
  history.push({
    todos: current.todos.filter(todo => todo.id !== id)
  })
}

// Undo/Redo (both return null when there is nothing to do)
function undo() {
  history.undo()
}

function redo() {
  history.redo()
}`}</code>
            </pre>
          </Card>

          {/* Form with Undo */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold mb-4">Form with Undo/Redo</h2>
            <p className="text-muted-foreground mb-4">
              Track form changes with the patch strategy and the React adapter
            </p>
            <pre className="bg-muted p-4 rounded-md overflow-x-auto">
              <code>{`import { createHistory } from '@oxog/statekeeper'
import { useHistoryState } from '@oxog/statekeeper/react'

interface FormState {
  name: string
  email: string
  age: number
  bio: string
}

const history = createHistory<FormState>({
  initialState: {
    name: '',
    email: '',
    age: 0,
    bio: ''
  },
  strategy: 'patch', // each change is recorded as a JSON Patch diff
  limit: 100
})

// Update one field
function updateField<K extends keyof FormState>(field: K, value: FormState[K]) {
  history.push({
    ...history.getState(),
    [field]: value
  })
}

// React: re-render whenever the history state changes
function FormComponent() {
  const state = useHistoryState(history)

  return (
    <form>
      <input
        value={state.name}
        onChange={(e) => updateField('name', e.target.value)}
      />
      {/* More fields... */}

      <button type="button" onClick={() => history.undo()}>Undo</button>
      <button type="button" onClick={() => history.redo()}>Redo</button>
    </form>
  )
}`}</code>
            </pre>
          </Card>

          {/* Canvas Drawing */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold mb-4">Canvas Drawing App</h2>
            <p className="text-muted-foreground mb-4">
              Drawing application with stroke-level undo/redo: one history entry per finished stroke
            </p>
            <pre className="bg-muted p-4 rounded-md overflow-x-auto">
              <code>{`import { createHistory } from '@oxog/statekeeper'

interface Point {
  x: number
  y: number
  color: string
}

interface DrawingState {
  strokes: Point[][]
}

const canvas = document.querySelector('canvas')!
const ctx = canvas.getContext('2d')!

const history = createHistory<DrawingState>({
  initialState: { strokes: [] },
  strategy: 'snapshot'
})

// Redraw after every push/undo/redo/goTo/clear
history.on('state-change', () => redraw())

let currentStroke: Point[] = []

function onMouseDown(x: number, y: number, color: string) {
  currentStroke = [{ x, y, color }]
}

function onMouseMove(x: number, y: number, color: string) {
  if (currentStroke.length > 0) {
    currentStroke.push({ x, y, color })
    redraw()
  }
}

// One history entry per finished stroke
function onMouseUp() {
  if (currentStroke.length > 0) {
    const current = history.getState()
    const stroke = currentStroke
    currentStroke = []
    history.push({
      strokes: [...current.strokes, stroke]
    })
  }
}

function redraw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height)

  // Draw completed strokes
  history.getState().strokes.forEach(stroke => drawStroke(stroke))

  // Draw current stroke
  if (currentStroke.length > 0) {
    drawStroke(currentStroke)
  }
}

function drawStroke(stroke: Point[]) {
  if (stroke.length === 0) return

  ctx.strokeStyle = stroke[0].color
  ctx.beginPath()
  ctx.moveTo(stroke[0].x, stroke[0].y)

  for (let i = 1; i < stroke.length; i++) {
    ctx.lineTo(stroke[i].x, stroke[i].y)
  }

  ctx.stroke()
}`}</code>
            </pre>
          </Card>

          {/* Command Pattern */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold mb-4">Text Editor with Commands</h2>
            <p className="text-muted-foreground mb-4">
              Text editor using the command strategy: each edit is recorded as a command with its payload
            </p>
            <pre className="bg-muted p-4 rounded-md overflow-x-auto">
              <code>{`import { createHistory, defineCommand, type Command } from '@oxog/statekeeper'

interface EditorState {
  text: string
  selection: { start: number; end: number }
}

const insertText = defineCommand<EditorState, { text: string; position: number }>({
  name: 'insertText',
  execute: (state, { text, position }) => ({
    ...state,
    text: state.text.slice(0, position) + text + state.text.slice(position)
  }),
  undo: (state, { text, position }) => ({
    ...state,
    text: state.text.slice(0, position) + state.text.slice(position + text.length)
  })
})

// The payload carries the removed text, so the command stays deterministic
const deleteText = defineCommand<EditorState, { start: number; deleted: string }>({
  name: 'deleteText',
  execute: (state, { start, deleted }) => ({
    ...state,
    text: state.text.slice(0, start) + state.text.slice(start + deleted.length)
  }),
  undo: (state, { start, deleted }) => ({
    ...state,
    text: state.text.slice(0, start) + deleted + state.text.slice(start)
  })
})

const history = createHistory<EditorState>({
  initialState: { text: '', selection: { start: 0, end: 0 } },
  strategy: 'command'
})

const commands = history.getStrategy() // CommandStrategy<EditorState>
commands.registerCommand(insertText)
commands.registerCommand(deleteText)

// Execute a command and record it as one history entry
function run<P>(command: Command<EditorState, P>, payload: P) {
  history.push(commands.execute(command, payload, history.getState()))
}

// Usage
run(insertText, { text: 'Hello world', position: 0 })
run(deleteText, { start: 5, deleted: ' world' })
history.getState().text // 'Hello'
history.undo()          // text: 'Hello world'
history.redo()          // text: 'Hello'`}</code>
            </pre>
          </Card>

          {/* State Machine */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold mb-4">State Machine with History</h2>
            <p className="text-muted-foreground mb-4">
              Track state machine transitions with full history
            </p>
            <pre className="bg-muted p-4 rounded-md overflow-x-auto">
              <code>{`import { createHistory } from '@oxog/statekeeper'

type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'

interface Order {
  id: string
  status: OrderStatus
  items: string[]
  total: number
}

const history = createHistory<Order>({
  initialState: {
    id: '123',
    status: 'pending',
    items: ['Item 1', 'Item 2'],
    total: 100
  },
  strategy: 'snapshot'
})

const validTransitions: Record<OrderStatus, OrderStatus[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: []
}

function transition(newStatus: OrderStatus) {
  const current = history.getState()

  if (!validTransitions[current.status].includes(newStatus)) {
    throw new Error(\`Invalid transition from \${current.status} to \${newStatus}\`)
  }

  history.push(
    { ...current, status: newStatus },
    { name: \`\${current.status} -> \${newStatus}\` }
  )
}

// Full history of status changes
function getStatusHistory() {
  return history.getHistory().entries.map(entry => ({
    status: entry.state.status,
    label: entry.metadata?.name,
    timestamp: entry.timestamp
  }))
}`}</code>
            </pre>
          </Card>
        </div>
      </div>
    </div>
  )
}
