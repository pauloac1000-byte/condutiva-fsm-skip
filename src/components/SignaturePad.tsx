/**
 * Área de assinatura desenhada com o dedo/caneta (canvas). Funciona com
 * toque e mouse, limpa e refaz, e devolve o traço como DataURL (PNG) para
 * o registro do aceite. Acessível: role="img" com rótulo e instruções.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'

interface Point {
  x: number
  y: number
}

export function SignaturePad({
  onChange,
  disabled,
}: {
  onChange: (dataUrl: string | null) => void
  disabled?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const pointsRef = useRef<Point[]>([])
  const strokesRef = useRef<Point[][]>([])
  const [hasInk, setHasInk] = useState(false)
  const [redoStack, setRedoStack] = useState<Point[][]>([])

  const paint = useCallback(
    (strokes: Point[][]) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const context = canvas.getContext('2d')
      if (!context) return
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.strokeStyle = '#111311'
      context.lineWidth = 2.4
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.beginPath()
      for (const stroke of strokes) {
        stroke.forEach((point, index) => {
          if (index === 0) context.moveTo(point.x, point.y)
          else context.lineTo(point.x, point.y)
        })
      }
      context.stroke()
      if (strokes.length === 0) {
        setHasInk(false)
        onChange(null)
        return
      }
      setHasInk(true)
      onChange(canvas.toDataURL('image/png'))
    },
    [onChange],
  )

  /** Redesenha em escala do canvas real (recalcula proporção ao montar). */
  const redrawScaled = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / Math.max(rect.width, 1)
    const scaleY = canvas.height / Math.max(rect.height, 1)
    paint(
      strokesRef.current.map((stroke) =>
        stroke.map((point) => ({ x: point.x * scaleX, y: point.y * scaleY })),
      ),
    )
  }, [paint])

  useEffect(() => {
    redrawScaled()
  }, [redrawScaled])

  function pointFrom(event: React.PointerEvent<HTMLCanvasElement>): Point | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / Math.max(rect.width, 1)
    const scaleY = canvas.height / Math.max(rect.height, 1)
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    }
  }

  function startDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return
    event.preventDefault()
    const point = pointFrom(event)
    if (!point) return
    drawingRef.current = true
    pointsRef.current = [point]
    canvasRef.current?.setPointerCapture(event.pointerId)
  }

  function moveDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || disabled) return
    event.preventDefault()
    const point = pointFrom(event)
    if (!point) return
    pointsRef.current.push(point)
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const stroke = pointsRef.current
    const previous = stroke[stroke.length - 2]
    if (!previous) return
    context.strokeStyle = '#111311'
    context.lineWidth = 2.4
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(previous.x, previous.y)
    context.lineTo(point.x, point.y)
    context.stroke()
  }

  function endDrawing() {
    if (!drawingRef.current) return
    drawingRef.current = false
    const stroke = pointsRef.current
    if (stroke.length > 0) {
      strokesRef.current.push(stroke)
      pointsRef.current = []
      setRedoStack([])
      paint(strokesRef.current)
    }
  }

  function clear() {
    strokesRef.current = []
    pointsRef.current = []
    setRedoStack([])
    paint([])
  }

  function undo() {
    const removed = strokesRef.current.pop()
    if (!removed) return
    setRedoStack((current) => [...current, removed])
    paint(strokesRef.current)
  }

  function redo() {
    setRedoStack((current) => {
      if (current.length === 0) return current
      const last = current[current.length - 1]
      strokesRef.current.push(last)
      paint(strokesRef.current)
      return current.slice(0, -1)
    })
  }

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        width={520}
        height={180}
        role="img"
        aria-label="Área de assinatura desenhada com o dedo ou caneta"
        className={`h-44 w-full touch-none rounded-xl border-2 border-dashed border-border bg-white ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'
        }`}
        onPointerDown={startDrawing}
        onPointerMove={moveDrawing}
        onPointerUp={endDrawing}
        onPointerLeave={endDrawing}
        onPointerCancel={endDrawing}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !hasInk}
          onClick={undo}
        >
          Desfazer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || redoStack.length === 0}
          onClick={redo}
        >
          Refazer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled || !hasInk}
          onClick={clear}
        >
          Limpar
        </Button>
      </div>
    </div>
  )
}
