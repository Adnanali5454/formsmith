"use client"

import { useRef, useEffect, useCallback, useState } from "react"

interface SignaturePadProps {
  value?: string | null
  onChange: (dataUrl: string | null) => void
  /** Ink colour of the stroke. The pad is always drawn on paper, so the default is a near-black ink. */
  inkColor?: string
}

export default function SignaturePad({ value, onChange, inkColor = "#111827" }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasContent, setHasContent] = useState(!!value)

  const getCoords = (e: MouseEvent | TouchEvent): { x: number; y: number } | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if ("touches" in e) {
      const touch = e.touches[0]
      if (!touch) return null
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top }
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const startDrawing = useCallback((e: MouseEvent | TouchEvent) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const coords = getCoords(e)
    if (!coords) return
    setIsDrawing(true)
    ctx.beginPath()
    ctx.moveTo(coords.x, coords.y)
  }, [])

  const draw = useCallback((e: MouseEvent | TouchEvent) => {
    if (!isDrawing) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const coords = getCoords(e)
    if (!coords) return
    ctx.lineWidth = 2
    ctx.lineCap = "round"
    ctx.strokeStyle = inkColor
    ctx.lineTo(coords.x, coords.y)
    ctx.stroke()
  }, [isDrawing, inkColor])

  const stopDrawing = useCallback(() => {
    if (!isDrawing) return
    setIsDrawing(false)
    setHasContent(true)
    const canvas = canvasRef.current
    if (canvas) {
      onChange(canvas.toDataURL("image/png"))
    }
  }, [isDrawing, onChange])

  // Set up canvas
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (rect) {
        canvas.width = rect.width
        canvas.height = 160
      }
    }
    resize()

    // If there's existing value, draw it
    if (value) {
      const img = new window.Image()
      img.onload = () => {
        const ctx = canvas.getContext("2d")
        if (ctx) ctx.drawImage(img, 0, 0)
      }
      img.src = value
    }

    window.addEventListener("resize", resize)
    return () => window.removeEventListener("resize", resize)
  }, [])

  // Mouse/touch event handlers
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const handleMouseDown = (e: MouseEvent) => startDrawing(e)
    const handleMouseMove = (e: MouseEvent) => draw(e)
    const handleMouseUp = () => stopDrawing()
    const handleTouchStart = (e: TouchEvent) => { e.preventDefault(); startDrawing(e) }
    const handleTouchMove = (e: TouchEvent) => { e.preventDefault(); draw(e) }
    const handleTouchEnd = () => stopDrawing()

    canvas.addEventListener("mousedown", handleMouseDown)
    canvas.addEventListener("mousemove", handleMouseMove)
    canvas.addEventListener("mouseup", handleMouseUp)
    canvas.addEventListener("mouseleave", handleMouseUp)
    canvas.addEventListener("touchstart", handleTouchStart, { passive: false })
    canvas.addEventListener("touchmove", handleTouchMove, { passive: false })
    canvas.addEventListener("touchend", handleTouchEnd)

    return () => {
      canvas.removeEventListener("mousedown", handleMouseDown)
      canvas.removeEventListener("mousemove", handleMouseMove)
      canvas.removeEventListener("mouseup", handleMouseUp)
      canvas.removeEventListener("mouseleave", handleMouseUp)
      canvas.removeEventListener("touchstart", handleTouchStart)
      canvas.removeEventListener("touchmove", handleTouchMove)
      canvas.removeEventListener("touchend", handleTouchEnd)
    }
  }, [startDrawing, draw, stopDrawing])

  const clear = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasContent(false)
    onChange(null)
  }

  return (
    <div className="frm-sig">
      <div className="pad">
        <canvas ref={canvasRef} className="w-full cursor-crosshair" style={{ height: 160, touchAction: "none" }} aria-label="Signature pad, draw with a finger or a mouse" />
      </div>
      {hasContent && (
        <button type="button" onClick={clear} className="frm-link">Clear signature</button>
      )}
    </div>
  )
}
