// A vertical list you reorder by dragging each row's handle (dnd-kit): rows slide out of the way, the dragged row lifts,
// and the keyboard works too (Space to pick up, arrows to move, Space to drop). Used for Buttons and dropdown values.
import type { ReactNode } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { CSS } from '@dnd-kit/utilities'
import { Icon } from '../../icons/Icon'

export function SortableList({ ids, onMove, className, children }: { ids: string[]; onMove: (from: number, to: number) => void; className?: string; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  return (
    <div className={className}>
      <DndContext
        sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={({ active, over }) => { if (over && active.id !== over.id) onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id))) }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
      </DndContext>
    </div>
  )
}

/** One row: the drag handle, then whatever the row holds. */
export function SortableRow({ id, label, className, disabled, children }: { id: string; label: string; className: string; disabled?: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  return (
    <div ref={setNodeRef} data-option={id} className={`${className}${isDragging ? ' is-dragging' : ''}`} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <span ref={setActivatorNodeRef} className="fb-option__handle" {...attributes} {...listeners} aria-label={label} title="Drag to reorder">
        <Icon name="drag" size={16} />
      </span>
      {children}
    </div>
  )
}
